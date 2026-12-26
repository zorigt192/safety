import crypto from 'crypto';
import { sendNotification } from 'web-push';
import { collection, getDocs } from 'firebase/firestore/lite';
import { NextRequest, NextResponse } from 'next/server';
import { serverDb } from '@/lib/firebase-lite';
import { getAirQualityPayload } from '@/lib/air-service';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function resolveVapidSubject(req: NextRequest): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https:\/\//i.test(envUrl)) {
    try {
      return new URL(envUrl).origin;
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

  if (
    rawHost &&
    /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost) &&
    !rawHost.startsWith('localhost') &&
    !rawHost.startsWith('127.0.0.1')
  ) {
    return `https://${rawHost}`;
  }

  return 'https://araap-ub.vercel.app';
}

function buildAlertBody(avgAqi: number): string {
  if (avgAqi > 300) {
    return '«Зүгээр» гэж бүү бодоорой: амьсгал боогдож, зүрхний өвчин сэдэрч болзошгүй. Гадаа бүү гар, цонхоо хаа.';
  }
  if (avgAqi > 200) {
    return 'Нарийн тоос цусанд нэвтэрч, зүрх, уушгинд хортой. Хүүхдээ гадаа бүү гарга. Гарах бол N95 маск заавал.';
  }
  if (avgAqi > 150) {
    return 'Утаа уушгинд гүн орж, ханиалгуулж, толгой өвтгөнө. N95 маск зүүж, цонхоо хаагаарай.';
  }
  return 'Агаар аюултай түвшинд хүрээгүй байна. Муудвал танд шууд мэдэгдэнэ.';
}

export async function GET(req: NextRequest) {
  const alertSecret = process.env.ALERT_SECRET?.trim() || '';
  const suppliedKey = req.nextUrl.searchParams.get('key') || '';

  if (!alertSecret || !timingSafeEqualString(suppliedKey, alertSecret)) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || '';
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || '';
  if (!publicKey || !privateKey) {
    return NextResponse.json(
      {
        sent: 0,
        failed: 0,
        skipped: 'VAPID_PUBLIC_KEY эсвэл VAPID_PRIVATE_KEY тохируулаагүй байна.',
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const isTest = req.nextUrl.searchParams.get('test') === '1';

  try {
    const airResult = await getAirQualityPayload();
    const airBody = airResult.body;

    if (airResult.status !== 200 || !airBody || !airBody.ok) {
      return NextResponse.json(
        {
          sent: 0,
          failed: 0,
          skipped: 'Агаарын чанарын өгөгдөл авч чадсангүй.',
        },
        { status: 502, headers: NO_STORE_HEADERS }
      );
    }

    const avgAqi = Number(airBody.avgAqi);
    const level =
      typeof airBody.level === 'string' && airBody.level.trim()
        ? airBody.level.trim()
        : 'Тодорхойгүй';

    if (!Number.isFinite(avgAqi)) {
      return NextResponse.json(
        {
          sent: 0,
          failed: 0,
          skipped: 'avgAqi өгөгдөл хүчингүй байна.',
        },
        { status: 502, headers: NO_STORE_HEADERS }
      );
    }

    if (!isTest && avgAqi < 151) {
      return NextResponse.json(
        { sent: 0, failed: 0, skipped: 'AQI бага' },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const title = `${isTest ? 'Туршилт · ' : ''}УБ-ын агаар ${avgAqi} · ${level}`;
    const body = buildAlertBody(avgAqi);
    const payload = JSON.stringify({ title, body, url: '/' });
    const subject = resolveVapidSubject(req);

    const subsSnap = await getDocs(collection(serverDb, 'pushSubs'));
    const vapidDetails = { subject, publicKey, privateKey };

    let invalidCount = 0;
    const sendTasks: Promise<unknown>[] = [];

    for (const subDoc of subsSnap.docs) {
      const data = subDoc.data() || {};
      const endpoint = typeof data.endpoint === 'string' ? data.endpoint : '';
      const p256dh = typeof data.p256dh === 'string' ? data.p256dh : '';
      const auth = typeof data.auth === 'string' ? data.auth : '';

      if (!endpoint || !p256dh || !auth) {
        invalidCount += 1;
        continue;
      }

      sendTasks.push(
        sendNotification(
          {
            endpoint,
            keys: { p256dh, auth },
          },
          payload,
          { vapidDetails }
        )
      );
    }

    const results = await Promise.allSettled(sendTasks);
    let sent = 0;
    let failed = invalidCount;

    for (const result of results) {
      if (result.status === 'fulfilled') {
        sent += 1;
      } else {
        failed += 1;
      }
    }

    return NextResponse.json(
      { sent, failed, skipped: null },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error(
      'Alert route error:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    return NextResponse.json(
      {
        sent: 0,
        failed: 0,
        skipped: 'Мэдэгдэл илгээх явцад алдаа гарлаа.',
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
