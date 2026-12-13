import { NextRequest, NextResponse } from 'next/server';
import { trackAdView } from '@/lib/ad-service';

export const dynamic = 'force-dynamic';

async function handleTrack(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const adId = (searchParams.get('ad') || '').trim();
  const type = (searchParams.get('type') || '').trim();

  if (type !== 'view') {
    return NextResponse.json(
      { ok: false, error: 'Invalid type parameter' },
      { status: 400 }
    );
  }

  try {
    const result = await trackAdView(adId);
    return NextResponse.json(result.body, {
      status: result.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    console.error(
      'Next.js /api/track error:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    return NextResponse.json(
      { ok: false, error: 'Failed to track ad view' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleTrack(req);
}

export async function POST(req: NextRequest) {
  return handleTrack(req);
}
