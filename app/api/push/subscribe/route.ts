import { NextRequest, NextResponse } from 'next/server';
import {
  PushError,
  getClientIp,
  isValidPushEndpoint,
  isValidPushKey,
  sanitizeAqiThreshold,
  sanitizeText,
} from '@/lib/push/config';
import { checkRateLimit, upsertSubscription } from '@/lib/push/supabase-store';

export const dynamic = 'force-dynamic';

interface SubscribeBody {
  endpoint?: unknown;
  keys?: {
    p256dh?: unknown;
    auth?: unknown;
  };
  preferences?: {
    airQualityEnabled?: unknown;
    weatherEnabled?: unknown;
    dailyEnabled?: unknown;
    aqiThreshold?: unknown;
  };
  airQualityEnabled?: unknown;
  weatherEnabled?: unknown;
  dailyEnabled?: unknown;
  aqiThreshold?: unknown;
  platform?: unknown;
}

function parseBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const allowed = await checkRateLimit(`subscribe:${ip}`, 20, 60);
    if (!allowed) {
      return NextResponse.json(
        { ok: false, error: 'Хэт олон хүсэлт илгээлээ. Түр хүлээгээд дахин оролдоно уу.' },
        { status: 429 }
      );
    }

    let body: SubscribeBody;
    try {
      body = (await req.json()) as SubscribeBody;
    } catch {
      return NextResponse.json(
        { ok: false, error: 'JSON хүсэлтийн бүтэц буруу байна.' },
        { status: 400 }
      );
    }

    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { ok: false, error: 'Бүртгэлийн мэдээлэл хоосон байна.' },
        { status: 400 }
      );
    }

    const endpoint = body.endpoint;
    if (!isValidPushEndpoint(endpoint)) {
      return NextResponse.json(
        { ok: false, error: 'Push endpoint хаяг хүчингүй байна.' },
        { status: 400 }
      );
    }

    const rawP256dh = body.keys?.p256dh;
    const rawAuth = body.keys?.auth;
    if (!isValidPushKey(rawP256dh, 60, 140) || !isValidPushKey(rawAuth, 16, 48)) {
      return NextResponse.json(
        { ok: false, error: 'Push түлхүүрийн мэдээлэл хүчингүй байна.' },
        { status: 400 }
      );
    }

    const prefsSource =
      body.preferences && typeof body.preferences === 'object'
        ? body.preferences
        : body;

    const preferences = {
      airQualityEnabled: parseBool(prefsSource.airQualityEnabled, true),
      weatherEnabled: parseBool(prefsSource.weatherEnabled, true),
      dailyEnabled: parseBool(prefsSource.dailyEnabled, true),
      aqiThreshold: sanitizeAqiThreshold(prefsSource.aqiThreshold),
    };

    const userAgent = sanitizeText(req.headers.get('user-agent') || '', 250);
    const platform = sanitizeText(body.platform, 80);

    const saved = await upsertSubscription({
      endpoint: endpoint.trim(),
      p256dh: rawP256dh.trim(),
      auth: rawAuth.trim(),
      preferences,
      userAgent,
      platform,
    });

    return NextResponse.json(
      {
        ok: true,
        id: saved.id,
        preferences: {
          airQualityEnabled: saved.air_quality_enabled,
          weatherEnabled: saved.weather_enabled,
          dailyEnabled: saved.daily_enabled,
          aqiThreshold: saved.aqi_threshold,
        },
        message: 'Push мэдэгдэл амжилттай хадгалагдлаа.',
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof PushError) {
      return NextResponse.json(
        { ok: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    console.error(
      'Push subscribe error:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    return NextResponse.json(
      { ok: false, error: 'Бүртгэх явцад алдаа гарлаа.' },
      { status: 500 }
    );
  }
}
