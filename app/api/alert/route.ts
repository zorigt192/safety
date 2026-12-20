import crypto from 'crypto';
import { sendNotification, setVapidDetails } from 'web-push';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore/lite';
import { NextRequest, NextResponse } from 'next/server';
import { serverDb } from '@/firebase';

export const dynamic = 'force-dynamic';

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
const ADVICE_BY_LEVEL: Record<string, string> = {
  'Муу': 'Гарахдаа заавал KN95 маск зүүгээрэй.',
  'Маш муу': 'N95 маск зүүж, гадаа гарахаа цөөлөөрэй. Цонхоо хаа.',
  'Аюултай': 'Гэртээ байгаарай, хүүхдээ гадаа бүү гарга.',
};

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getUlaanbaatarHourMinute(): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ulaanbaatar',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());

  const hourPart = parts.find((p) => p.type === 'hour');
  const minutePart = parts.find((p) => p.type === 'minute');
  const hour = hourPart ? Number(hourPart.value) : 0;
  const minute = minutePart ? Number(minutePart.value) : 0;
  return { hour: hour === 24 ? 0 : hour, minute };
}

function isWithinAlertWindow(): boolean {
  const { hour, minute } = getUlaanbaatarHourMinute();
  if (hour >= 7 && hour < 22) return true;
  if (hour === 22 && minute === 0) return true;
  return false;
}

function parseTimestampMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? 0 : ms;
  }
  const obj = value as { toMillis?: () => number; seconds?: number };
  if (typeof obj.toMillis === 'function') return obj.toMillis();
  if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  return 0;
}

function resolveBaseOrigin(req: NextRequest): string | null {
  const envUrl = process.env.APP_URL;
  if (envUrl && /^https?:\/\//i.test(envUrl.trim())) {
    try {
      return new URL(envUrl.trim()).origin;
    } catch {
      // Fall through to host header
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

async function handleAlert(req: NextRequest) {
  const alertSecret = process.env.ALERT_SECRET;
  const suppliedKey = req.nextUrl.searchParams.get('key') || '';

  if (
    !alertSecret ||
    !alertSecret.trim() ||
    !timingSafeEqualString(suppliedKey, alertSecret)
  ) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const vapidPublic = process.env.VAPID_PUBLIC_KEY;
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY;
  if (!vapidPublic || !vapidPrivate) {
    return NextResponse.json(
      {
        sent: 0,
        removed: 0,
        skipped: 'VAPID_PUBLIC_KEY эсвэл VAPID_PRIVATE_KEY тохируулаагүй байна.',
      },
      { status: 503 }
    );
  }

  const baseOrigin = resolveBaseOrigin(req);
  if (!baseOrigin) {
    return NextResponse.json(
      {
        sent: 0,
        removed: 0,
        skipped: 'Хүсэлтийн host хаяг тодорхойгүй байна.',
      },
      { status: 400 }
    );
  }

  const testParam = req.nextUrl.searchParams.get('test');
  const isTest = testParam === '1' || testParam === 'true';

  try {
    const airRes = await fetch(`${baseOrigin}/api/air`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });

    if (!airRes.ok) {
      return NextResponse.json(
        {
          sent: 0,
          removed: 0,
          skipped: `/api/air хүсэлт алдаатай (${airRes.status}).`,
        },
        { status: 502 }
      );
    }

    const airJson = (await airRes.json()) as {
      avgAqi?: unknown;
      level?: unknown;
    };
    const avgAqi = Number(airJson.avgAqi);
    const level =
      typeof airJson.level === 'string' && airJson.level.trim()
        ? airJson.level.trim()
        : 'Тодорхойгүй';

    if (!Number.isFinite(avgAqi)) {
      return NextResponse.json(
        {
          sent: 0,
          removed: 0,
          skipped: 'avgAqi өгөгдөл хүчингүй байна.',
        },
        { status: 502 }
      );
    }

    const stateRef = doc(serverDb, 'alerts', 'state');

    if (!isTest) {
      if (avgAqi < 151) {
        return NextResponse.json({
          sent: 0,
          removed: 0,
          skipped: `AQI 151-ээс бага байна (${avgAqi}).`,
        });
      }

      if (!isWithinAlertWindow()) {
        return NextResponse.json({
          sent: 0,
          removed: 0,
          skipped: 'Улаанбаатарын цагаар 07:00–22:00 хооронд биш байна.',
        });
      }

      const stateSnap = await getDoc(stateRef);
      if (stateSnap.exists()) {
        const stateData = stateSnap.data() || {};
        const lastLevel =
          typeof stateData.lastLevel === 'string' ? stateData.lastLevel : '';
        const lastSentMs = parseTimestampMs(stateData.lastSentAt);
        const sixHoursAgo = Date.now() - SIX_HOURS_MS;

        if (lastLevel === level && lastSentMs > sixHoursAgo) {
          return NextResponse.json({
            sent: 0,
            removed: 0,
            skipped: `Сүүлийн 6 цагт "${level}" түвшний мэдэгдэл илгээгдсэн байна.`,
          });
        }
      }
    }

    const subject =
      process.env.VAPID_SUBJECT && process.env.VAPID_SUBJECT.trim()
        ? process.env.VAPID_SUBJECT.trim()
        : 'mailto:alerts@araap-ub.vercel.app';

    setVapidDetails(subject, vapidPublic.trim(), vapidPrivate.trim());

    const advice =
      ADVICE_BY_LEVEL[level] ||
      'Гадаа удаан бүү бай, шүүлтүүртэй амны хаалт зүүгээрэй.';
    const notificationPayload = isTest
      ? {
          title: `Туршилт: AQI ${avgAqi} — ${level}`,
          body: `Туршилт: AQI ${avgAqi} — ${level}`,
          url: '/',
        }
      : {
          title: `Агаар: ${level}`,
          body: `Хотын дундаж AQI ${avgAqi}. ${advice}`,
          url: '/',
        };

    const payloadJson = JSON.stringify(notificationPayload);
    const subsSnap = await getDocs(collection(serverDb, 'pushSubs'));

    let sent = 0;
    let removed = 0;

    await Promise.all(
      subsSnap.docs.map(async (subDoc) => {
        const subData = subDoc.data() || {};
        const endpoint =
          typeof subData.endpoint === 'string' ? subData.endpoint : '';
        const keys =
          subData.keys && typeof subData.keys === 'object'
            ? (subData.keys as { p256dh?: unknown; auth?: unknown })
            : null;

        if (!endpoint || !keys || !keys.p256dh || !keys.auth) {
          await deleteDoc(doc(serverDb, 'pushSubs', subDoc.id)).catch(() => {});
          removed += 1;
          return;
        }

        try {
          await sendNotification(
            {
              endpoint,
              keys: {
                p256dh: String(keys.p256dh),
                auth: String(keys.auth),
              },
            },
            payloadJson
          );
          sent += 1;
        } catch (err) {
          const statusCode =
            err && typeof (err as { statusCode?: unknown }).statusCode === 'number'
              ? (err as { statusCode: number }).statusCode
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            await deleteDoc(doc(serverDb, 'pushSubs', subDoc.id)).catch(() => {});
            removed += 1;
          }
        }
      })
    );

    if (!isTest) {
      await setDoc(stateRef, {
        lastLevel: level.slice(0, 64),
        lastSentAt: serverTimestamp(),
        sent,
      });
    }

    return NextResponse.json({ sent, removed, skipped: null });
  } catch (err) {
    console.error(
      'Alert route error:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    return NextResponse.json(
      {
        sent: 0,
        removed: 0,
        skipped: 'Мэдэгдэл илгээх явцад алдаа гарлаа.',
      },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleAlert(req);
}

export async function POST(req: NextRequest) {
  return handleAlert(req);
}
