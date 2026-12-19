import { NextRequest, NextResponse } from 'next/server';
import {
  AqiUpstreamError,
  AqiValidationError,
  fetchBatchAirQuality,
  validateBatchPoints,
  validateCoordinate,
} from '@/lib/mongolia-aqi-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const { lat, lon } = validateCoordinate(
      searchParams.get('lat'),
      searchParams.get('lon')
    );
    const idRaw = searchParams.get('id') || 'point';
    const id = idRaw.replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 80) || 'point';

    const batch = await fetchBatchAirQuality([{ id, lat, lon }]);
    const reading = batch.results[0];

    return NextResponse.json(
      {
        ok: true,
        reading,
        source: batch.source,
        isEstimated: true,
        dataType: 'modelled',
        generatedAt: batch.generatedAt,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, max-age=600, s-maxage=600, stale-while-revalidate=300',
        },
      }
    );
  } catch (err) {
    if (err instanceof AqiValidationError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 400 });
    }
    if (err instanceof AqiUpstreamError) {
      const headers: Record<string, string> = {};
      if (err.retryAfterSeconds) {
        headers['Retry-After'] = String(err.retryAfterSeconds);
      }
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status, headers });
    }
    console.error('AQI GET route error:', err instanceof Error ? err.message : 'Unknown');
    return NextResponse.json(
      { ok: false, error: 'Failed to retrieve air quality estimate.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { ok: false, error: 'Invalid JSON request body.' },
        { status: 400 }
      );
    }

    const rawPoints =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>).points
        : null;

    const points = validateBatchPoints(rawPoints);
    const result = await fetchBatchAirQuality(points);

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof AqiValidationError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 400 });
    }
    if (err instanceof AqiUpstreamError) {
      const headers: Record<string, string> = {};
      if (err.retryAfterSeconds) {
        headers['Retry-After'] = String(err.retryAfterSeconds);
      }
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status, headers });
    }
    console.error('AQI POST route error:', err instanceof Error ? err.message : 'Unknown');
    return NextResponse.json(
      { ok: false, error: 'Failed to retrieve batch air quality estimates.' },
      { status: 500 }
    );
  }
}
