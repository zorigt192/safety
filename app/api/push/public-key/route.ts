import { NextResponse } from 'next/server';
import { getPublicVapidKey, getSupabaseConfig } from '@/lib/push/config';

export const dynamic = 'force-dynamic';

export async function GET() {
  const publicKey = getPublicVapidKey();
  const hasVapidPrivate = Boolean((process.env.VAPID_PRIVATE_KEY || '').trim());
  const supabaseConfigured = Boolean(getSupabaseConfig());

  if (!publicKey) {
    return NextResponse.json(
      {
        ok: false,
        configured: false,
        supabaseConfigured,
        publicKey: null,
        error: 'VAPID public key тохируулаагүй байна.',
      },
      { status: 503 }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      configured: hasVapidPrivate && supabaseConfigured,
      supabaseConfigured,
      publicKey,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
