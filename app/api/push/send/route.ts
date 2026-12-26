import { NextRequest, NextResponse } from 'next/server';
import {
  DEFAULT_DEDUPE_WINDOWS_MINUTES,
  PushError,
  PushNotificationType,
  PushPayload,
  buildAirQualityPayload,
  buildDailySummaryPayload,
  buildPushPayload,
  buildTestPayload,
  buildWeatherAlertPayload,
  getAqiCategoryMn,
  getClientIp,
  getPushAdminSecret,
  getUlaanbaatarDateKey,
  hashEndpoint,
  isValidPushEndpoint,
  isValidPushKey,
  parseNotificationType,
  sanitizeText,
  timingSafeCompare,
} from '@/lib/push/config';
import { sendPushBatch } from '@/lib/push/sender';
import {
  checkRateLimit,
  getSubscriptionById,
  hasRecentNotification,
  listActiveSubscriptions,
  recordNotificationLog,
} from '@/lib/push/supabase-store';

export const dynamic = 'force-dynamic';

interface SendRequestBody {
  mode?: unknown;
  type?: unknown;
  title?: unknown;
  body?: unknown;
  url?: unknown;
  tag?: unknown;
  aqi?: unknown;
  location?: unknown;
  weatherKind?: unknown;
  temperatureC?: unknown;
  condition?: unknown;
  dedupeKey?: unknown;
  dedupeWindowMinutes?: unknown;
  force?: unknown;
  autoFetch?: unknown;
  endpoint?: unknown;
  keys?: {
    p256dh?: unknown;
    auth?: unknown;
  };
}

function extractAdminToken(req: NextRequest): string {
  const authHeader = (req.headers.get('authorization') || '').trim();
  if (/^Bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^Bearer\s+/i, '').trim();
  }
  return (req.headers.get('x-push-secret') || '').trim();
}

function resolveBaseOrigin(req: NextRequest): string | null {
  const envUrl = process.env.APP_URL;
  if (envUrl && /^https?:\/\//i.test(envUrl.trim())) {
    try {
      return new URL(envUrl.trim()).origin;
    } catch {
      // Fallback to host header
    }
  }
  const rawHost = (
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    ''
  )
    .split(',')[0]
    .trim();

  if (!rawHost || !/^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost)) {
    return null;
  }
  const isLocal =
    rawHost.startsWith('localhost') || rawHost.startsWith('127.0.0.1');
  return `${isLocal ? 'http' : 'https'}://${rawHost}`;
}

async function handleSelfTest(req: NextRequest, body: SendRequestBody) {
  const ip = getClientIp(req);
  const ipAllowed = await checkRateLimit(`selftest-ip:${ip}`, 10, 600);
  if (!ipAllowed) {
    return NextResponse.json(
      { ok: false, error: 'Хэт олон туршилтын хүсэлт. 10 минут хүлээгээд дахин оролдоно уу.' },
      { status: 429 }
    );
  }

  if (!isValidPushEndpoint(body.endpoint)) {
    return NextResponse.json(
      { ok: false, error: 'Push endpoint хаяг хүчингүй байна.' },
      { status: 400 }
    );
  }

  const rawP256dh = body.keys?.p256dh;
  const rawAuth = body.keys?.auth;
  if (!isValidPushKey(rawP256dh, 60, 140) || !isValidPushKey(rawAuth, 16, 48)) {
    return NextResponse.json(
      { ok: false, error: 'Push түлхүүрийн мэдээлэл дутуу эсвэл буруу байна.' },
      { status: 400 }
    );
  }

  const subId = hashEndpoint(body.endpoint.trim());
  const subAllowed = await checkRateLimit(`selftest-sub:${subId}`, 3, 600);
  if (!subAllowed) {
    return NextResponse.json(
      { ok: false, error: 'Энэ төхөөрөмж рүү 10 минутад 3-аас илүү туршилт илгээх боломжгүй.' },
      { status: 429 }
    );
  }

  const stored = await getSubscriptionById(subId);
  if (!stored || !stored.active) {
    return NextResponse.json(
      { ok: false, error: 'Эхлээд энэ төхөөрөмжөө мэдэгдэлд бүртгүүлнэ үү.' },
      { status: 404 }
    );
  }

  // Verify ownership of the stored subscription before delivering a self-test
  const p256dhMatch = timingSafeCompare(stored.p256dh, rawP256dh.trim());
  const authMatch = timingSafeCompare(stored.auth, rawAuth.trim());
  if (!p256dhMatch || !authMatch) {
    return NextResponse.json(
      { ok: false, error: 'Бүртгэлийн баталгаажуулалт амжилтгүй боллоо.' },
      { status: 403 }
    );
  }

  const payload = buildTestPayload();
  const result = await sendPushBatch([stored], payload);

  if (result.removed > 0) {
    return NextResponse.json(
      {
        ok: false,
        sent: 0,
        removed: result.removed,
        error: 'Таны төхөөрөмжийн бүртгэл хугацаа дууссан тул устгалаа. Дахин идэвхжүүлнэ үү.',
      },
      { status: 410 }
    );
  }

  if (result.sent === 0) {
    const code = result.lastStatusCode;
    let errorMessage =
      'Туршилтын мэдэгдэл хүргэж чадсангүй. Хөтчийн зөвшөөрөл болон VAPID түлхүүрээ шалгана уу.';
    if (code === 401 || code === 403) {
      errorMessage =
        'Push сервер VAPID түлхүүрийг зөвшөөрсөнгүй (401/403). VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT хос таарч байгаа эсэхийг шалгаад дахин бүртгүүлнэ үү.';
    } else if (code === 400) {
      errorMessage =
        'Push хүсэлтийн бүтэц буруу байна (400). Мэдэгдлийг унтраагаад дахин идэвхжүүлнэ үү.';
    } else if (code === 429) {
      errorMessage =
        'Push үйлчилгээ түр хязгаарласан байна (429). Түр хүлээгээд дахин оролдоно уу.';
    }
    return NextResponse.json(
      {
        ok: false,
        sent: 0,
        statusCode: code,
        error: errorMessage,
      },
      { status: 502 }
    );
  }

  return NextResponse.json({
    ok: true,
    sent: result.sent,
    removed: result.removed,
    message: 'Туршилтын мэдэгдэл таны төхөөрөмжид илгээгдлээ.',
  });
}

async function fetchLiveAirData(baseOrigin: string): Promise<{
  avgAqi: number;
  level: string;
} | null> {
  const res = await fetch(`${baseOrigin}/api/air`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { avgAqi?: unknown; level?: unknown };
  const avgAqi = Number(json.avgAqi);
  if (!Number.isFinite(avgAqi)) return null;
  const level =
    typeof json.level === 'string' && json.level.trim()
      ? json.level.trim()
      : getAqiCategoryMn(avgAqi).category;
  return { avgAqi, level };
}

async function fetchLiveUbWeather(baseOrigin: string): Promise<{
  temperatureC: number;
  condition: string;
} | null> {
  try {
    const res = await fetch(`${baseOrigin}/api/mongolia-weather`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      locations?: Array<{
        province?: string;
        city?: string;
        current?: { temp?: number; condition?: string } | null;
      }>;
    };
    const ub = (json.locations || []).find(
      (loc) =>
        (loc.province || '').includes('Улаанбаатар') ||
        (loc.city || '').includes('Улаанбаатар')
    );
    if (!ub?.current || typeof ub.current.temp !== 'number') return null;
    return {
      temperatureC: ub.current.temp,
      condition: sanitizeText(ub.current.condition || 'Тодорхойгүй', 60),
    };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    let body: SendRequestBody;
    try {
      body = (await req.json()) as SendRequestBody;
    } catch {
      return NextResponse.json(
        { ok: false, error: 'JSON хүсэлтийн бүтэц буруу байна.' },
        { status: 400 }
      );
    }

    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { ok: false, error: 'Хүсэлтийн өгөгдөл буруу байна.' },
        { status: 400 }
      );
    }

    // Mode 1: Safe subscription-scoped self-test (only sends to caller's own verified device)
    if (body.mode === 'self-test') {
      return await handleSelfTest(req, body);
    }

    // Mode 2: Admin/Cron broadcast (requires PUSH_ADMIN_SECRET or ALERT_SECRET)
    const configuredSecret = getPushAdminSecret();
    const suppliedToken = extractAdminToken(req);

    if (!configuredSecret) {
      return NextResponse.json(
        {
          ok: false,
          error: 'PUSH_ADMIN_SECRET орчны хувьсагч тохируулаагүй байна.',
        },
        { status: 503 }
      );
    }

    if (!suppliedToken || !timingSafeCompare(suppliedToken, configuredSecret)) {
      return NextResponse.json(
        { ok: false, error: 'Эрх хүрэлцэхгүй байна.' },
        { status: 401 }
      );
    }

    const ip = getClientIp(req);
    const adminAllowed = await checkRateLimit(`send-admin:${ip}`, 30, 60);
    if (!adminAllowed) {
      return NextResponse.json(
        { ok: false, error: 'Хэт олон мэдэгдэл илгээх хүсэлт.' },
        { status: 429 }
      );
    }

    const type: PushNotificationType | null = parseNotificationType(body.type);
    if (!type) {
      return NextResponse.json(
        {
          ok: false,
          error: 'type талбар нь air_quality, weather, daily эсвэл test байх ёстой.',
        },
        { status: 400 }
      );
    }

    let payload: PushPayload;
    let aqiValue: number | undefined;
    let dedupeKey = sanitizeText(body.dedupeKey, 120);
    const forceSend = body.force === true;
    const autoFetch = body.autoFetch === true;
    const dateKey = getUlaanbaatarDateKey();

    if (autoFetch && (type === 'air_quality' || type === 'daily')) {
      const baseOrigin = resolveBaseOrigin(req);
      if (!baseOrigin) {
        return NextResponse.json(
          { ok: false, error: 'Серверийн хаяг тодорхойлогдсонгүй.' },
          { status: 400 }
        );
      }

      const air = await fetchLiveAirData(baseOrigin);
      if (type === 'air_quality') {
        if (!air) {
          return NextResponse.json(
            { ok: false, error: 'Агаарын чанарын мэдээлэл татаж чадсангүй.' },
            { status: 502 }
          );
        }
        aqiValue = air.avgAqi;
        if (!forceSend && aqiValue < 101) {
          return NextResponse.json({
            ok: true,
            skipped: true,
            sent: 0,
            removed: 0,
            reason: `AQI хэвийн түвшинд байна (${aqiValue}).`,
          });
        }
        payload = buildAirQualityPayload(aqiValue, 'Улаанбаатар');
        if (!dedupeKey) {
          dedupeKey = `aqi:${getAqiCategoryMn(aqiValue).category}:${dateKey}`;
        }
      } else {
        const weather = await fetchLiveUbWeather(baseOrigin);
        if (!weather) {
          return NextResponse.json(
            { ok: false, error: 'Цаг агаарын мэдээлэл татаж чадсангүй.' },
            { status: 502 }
          );
        }
        payload = buildDailySummaryPayload({
          temperatureC: weather.temperatureC,
          condition: weather.condition,
          aqi: air?.avgAqi ?? null,
          location: 'Улаанбаатар',
        });
        if (!dedupeKey) {
          dedupeKey = `daily:${dateKey}`;
        }
      }
    } else if (type === 'air_quality') {
      const parsedAqi = Number(body.aqi);
      if (Number.isFinite(parsedAqi) && parsedAqi >= 0) {
        aqiValue = Math.round(parsedAqi);
        if (!forceSend && aqiValue < 101) {
          return NextResponse.json({
            ok: true,
            skipped: true,
            sent: 0,
            removed: 0,
            reason: `AQI анхааруулах түвшнээс доогуур байна (${aqiValue}).`,
          });
        }
        payload =
          typeof body.title === 'string' && typeof body.body === 'string'
            ? buildPushPayload({
                type,
                title: body.title,
                body: body.body,
                url: typeof body.url === 'string' ? body.url : '/',
                tag: typeof body.tag === 'string' ? body.tag : `araap-aqi-${getAqiCategoryMn(aqiValue).category}`,
              })
            : buildAirQualityPayload(
                aqiValue,
                sanitizeText(body.location || 'Улаанбаатар', 40)
              );
        if (!dedupeKey) {
          dedupeKey = `aqi:${getAqiCategoryMn(aqiValue).category}:${dateKey}`;
        }
      } else {
        const title = sanitizeText(body.title, 100);
        const msg = sanitizeText(body.body, 280);
        if (!title || !msg) {
          return NextResponse.json(
            { ok: false, error: 'air_quality мэдэгдэлд aqi эсвэл title/body шаардлагатай.' },
            { status: 400 }
          );
        }
        payload = buildPushPayload({
          type,
          title,
          body: msg,
          url: typeof body.url === 'string' ? body.url : '/',
          tag: typeof body.tag === 'string' ? body.tag : undefined,
        });
        if (!dedupeKey) {
          dedupeKey = `aqi:custom:${dateKey}`;
        }
      }
    } else if (type === 'weather') {
      const validKind =
        body.weatherKind === 'rain' ||
        body.weatherKind === 'snow' ||
        body.weatherKind === 'wind' ||
        body.weatherKind === 'temp_change'
          ? body.weatherKind
          : null;

      if (validKind && typeof body.body === 'string' && body.body.trim()) {
        payload = buildWeatherAlertPayload({
          kind: validKind,
          summary: body.body,
          location: sanitizeText(body.location || 'Улаанбаатар', 40),
        });
        if (!dedupeKey) {
          dedupeKey = `weather:${validKind}:${dateKey}`;
        }
      } else {
        const title = sanitizeText(body.title, 100);
        const msg = sanitizeText(body.body, 280);
        if (!title || !msg) {
          return NextResponse.json(
            { ok: false, error: 'weather мэдэгдэлд title болон body шаардлагатай.' },
            { status: 400 }
          );
        }
        payload = buildPushPayload({
          type,
          title,
          body: msg,
          url: typeof body.url === 'string' ? body.url : '/',
          tag: typeof body.tag === 'string' ? body.tag : undefined,
        });
        if (!dedupeKey) {
          dedupeKey = `weather:${title.slice(0, 32)}:${dateKey}`;
        }
      }
    } else if (type === 'daily') {
      const parsedTemp = Number(body.temperatureC);
      if (Number.isFinite(parsedTemp) && typeof body.condition === 'string') {
        const parsedAqi = Number(body.aqi);
        payload = buildDailySummaryPayload({
          temperatureC: parsedTemp,
          condition: body.condition,
          aqi: Number.isFinite(parsedAqi) ? parsedAqi : null,
          location: sanitizeText(body.location || 'Улаанбаатар', 40),
        });
      } else {
        const title = sanitizeText(body.title, 100);
        const msg = sanitizeText(body.body, 280);
        if (!title || !msg) {
          return NextResponse.json(
            { ok: false, error: 'daily мэдэгдэлд temperatureC/condition эсвэл title/body шаардлагатай.' },
            { status: 400 }
          );
        }
        payload = buildPushPayload({
          type,
          title,
          body: msg,
          url: typeof body.url === 'string' ? body.url : '/',
          tag: typeof body.tag === 'string' ? body.tag : undefined,
        });
      }
      if (!dedupeKey) {
        dedupeKey = `daily:${dateKey}`;
      }
    } else {
      // Admin test broadcast
      payload =
        typeof body.title === 'string' && typeof body.body === 'string'
          ? buildPushPayload({
              type: 'test',
              title: body.title,
              body: body.body,
              url: typeof body.url === 'string' ? body.url : '/',
            })
          : buildTestPayload();
      dedupeKey = `test:${Date.now()}`;
    }

    const customWindow = Number(body.dedupeWindowMinutes);
    const dedupeWindow =
      Number.isFinite(customWindow) && customWindow >= 0 && customWindow <= 10080
        ? Math.round(customWindow)
        : DEFAULT_DEDUPE_WINDOWS_MINUTES[type];

    if (!forceSend && type !== 'test' && dedupeKey && dedupeWindow > 0) {
      const duplicate = await hasRecentNotification(dedupeKey, dedupeWindow);
      if (duplicate) {
        return NextResponse.json({
          ok: true,
          skipped: true,
          sent: 0,
          removed: 0,
          reason: 'Давхардсан мэдэгдэл илгээхээс сэргийллээ.',
        });
      }
    }

    const subscribers = await listActiveSubscriptions({
      type: type === 'test' ? undefined : type,
      aqiValue: type === 'air_quality' ? aqiValue : undefined,
    });

    const result = await sendPushBatch(subscribers, payload);

    await recordNotificationLog({
      notificationType: type,
      dedupeKey: dedupeKey || `${type}:${Date.now()}`,
      title: payload.title,
      body: payload.body,
      sentCount: result.sent,
      removedCount: result.removed,
      failedCount: result.failed,
    });

    return NextResponse.json({
      ok: true,
      skipped: false,
      targeted: subscribers.length,
      sent: result.sent,
      removed: result.removed,
      failed: result.failed,
    });
  } catch (err) {
    if (err instanceof PushError) {
      return NextResponse.json(
        { ok: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    console.error(
      'Push send error:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    return NextResponse.json(
      { ok: false, error: 'Мэдэгдэл илгээх явцад алдаа гарлаа.' },
      { status: 500 }
    );
  }
}
