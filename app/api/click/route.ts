import { NextRequest, NextResponse } from 'next/server';
import { trackAdClickAndResolveTarget } from '@/lib/ad-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const adId = (searchParams.get('ad') || '').trim();

  try {
    const result = await trackAdClickAndResolveTarget(adId);
    if (result.status === 302 && result.targetUrl) {
      return NextResponse.redirect(result.targetUrl, {
        status: 302,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    return NextResponse.json(
      { ok: false, error: result.error || 'Redirect failed' },
      { status: result.status, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error(
      'Next.js /api/click error:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    return NextResponse.json(
      { ok: false, error: 'Failed to process ad click' },
      { status: 500 }
    );
  }
}
