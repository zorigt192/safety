import { NextRequest, NextResponse } from 'next/server';
import {
  getMongoliaWeatherForecasts,
  WeatherGovError,
} from '@/lib/mongolia-weather-service';

export const dynamic = 'force-dynamic';

function sanitizeParam(raw: string | null, maxLen = 64): string {
  if (!raw) return '';
  return raw
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const province = sanitizeParam(searchParams.get('province'));
    const query = sanitizeParam(searchParams.get('q'));

    const payload = await getMongoliaWeatherForecasts({ province, query });

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        'Cache-Control': 'public, max-age=600, s-maxage=600, stale-while-revalidate=300',
        'X-Weather-Cache': payload.source,
      },
    });
  } catch (err) {
    if (err instanceof WeatherGovError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.status }
      );
    }
    console.error(
      'Mongolia weather GET route error:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    return NextResponse.json(
      { ok: false, error: 'ЦУОШГ-ийн цаг агаарын мэдээлэл татахад алдаа гарлаа.' },
      { status: 502 }
    );
  }
}
