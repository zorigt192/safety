import { NextResponse } from 'next/server';
import {
  getPublicVapidKey,
  getSupabaseConfig,
  getVapidDiagnostics,
} from '@/lib/push/config';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

export async function GET() {
  const publicKey = getPublicVapidKey();
  const diag = getVapidDiagnostics();
  const supabaseConfigured = Boolean(getSupabaseConfig());

  const missingEnv = [...diag.missingEnv];
  if (!process.env.SUPABASE_URL?.trim()) missingEnv.push('SUPABASE_URL');
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    missingEnv.push('SUPABASE_SERVICE_ROLE_KEY');
  }

  if (!diag.hasPublicKey) {
    return NextResponse.json(
      {
        ok: false,
        configured: false,
        vapidConfigured: false,
        vapidPublicValid: false,
        vapidPrivateConfigured: diag.hasPrivateKey,
        vapidSubjectConfigured: diag.hasValidSubject,
        supabaseConfigured,
        missingEnv,
        publicKey: null,
        error: 'VAPID_PUBLIC_KEY тохируулаагүй байна.',
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  if (!diag.publicKeyValid) {
    return NextResponse.json(
      {
        ok: false,
        configured: false,
        vapidConfigured: false,
        vapidPublicValid: false,
        vapidPrivateConfigured: diag.hasPrivateKey,
        vapidSubjectConfigured: diag.hasValidSubject,
        supabaseConfigured,
        missingEnv,
        publicKey: null,
        error:
          'VAPID_PUBLIC_KEY-ийн формат буруу байна (65 байт P-256 base64url байх ёстой).',
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      configured: diag.vapidConfigured && supabaseConfigured,
      vapidConfigured: diag.vapidConfigured,
      vapidPublicValid: true,
      vapidPrivateConfigured: diag.hasPrivateKey,
      vapidSubjectConfigured: diag.hasValidSubject,
      supabaseConfigured,
      missingEnv,
      publicKey,
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
