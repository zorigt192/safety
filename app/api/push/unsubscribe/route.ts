import { NextRequest, NextResponse } from 'next/server';
import {
  PushError,
  getClientIp,
  isValidPushEndpoint,
} from '@/lib/push/config';
import {
  checkRateLimit,
  deleteSubscriptionByEndpoint,
} from '@/lib/push/supabase-store';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const allowed = await checkRateLimit(`unsubscribe:${ip}`, 20, 60);
    if (!allowed) {
      return NextResponse.json(
        { ok: false, error: 'Хэт олон хүсэлт илгээлээ. Түр хүлээнэ үү.' },
        { status: 429 }
      );
    }

    let body: { endpoint?: unknown };
    try {
      body = (await req.json()) as { endpoint?: unknown };
    } catch {
      return NextResponse.json(
        { ok: false, error: 'JSON хүсэлтийн бүтэц буруу байна.' },
        { status: 400 }
      );
    }

    if (!body || !isValidPushEndpoint(body.endpoint)) {
      return NextResponse.json(
        { ok: false, error: 'Push endpoint хаяг хүчингүй байна.' },
        { status: 400 }
      );
    }

    const removed = await deleteSubscriptionByEndpoint(body.endpoint.trim());

    return NextResponse.json(
      {
        ok: true,
        removed,
        message: 'Push мэдэгдлийн бүртгэл амжилттай цуцлагдлаа.',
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
      'Push unsubscribe error:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    return NextResponse.json(
      { ok: false, error: 'Бүртгэл цуцлах үед алдаа гарлаа.' },
      { status: 500 }
    );
  }
}
