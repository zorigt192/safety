import { NextResponse } from 'next/server';
import { getAirQualityPayload } from '@/lib/air-service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { status, body } = await getAirQualityPayload();
    return NextResponse.json(body, {
      status,
      headers: {
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Next.js /api/air error:', err instanceof Error ? err.message : 'Unknown error');
    return NextResponse.json(
      {
        ok: false,
        configured: true,
        stations: [],
        avgAqi: 0,
        level: 'Тодорхойгүй',
        cleanest3: [],
        dirtiest3: [],
        stationCount: 0,
        updatedAt: '',
        history24h: [],
        error: 'Агаарын чанарын өгөгдөл татахад алдаа гарлаа.',
      },
      { status: 500 }
    );
  }
}
