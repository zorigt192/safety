import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

interface SanitizedSoumPayload {
  shapeID: string;
  name: string;
  province: string;
  centroid: { lat: number; lon: number } | null;
  available: boolean;
  usAqi: number | null;
  pm25: number | null;
  pm10: number | null;
  aqiCategory: string;
  timestamp: string | null;
  source: string;
  dataType: string;
}

function sanitizeSoumPayload(raw: unknown): SanitizedSoumPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 120) : '';
  const province = typeof obj.province === 'string' ? obj.province.trim().slice(0, 120) : '';
  const shapeID = typeof obj.shapeID === 'string' ? obj.shapeID.trim().slice(0, 80) : '';
  if (!name) return null;

  let centroid: { lat: number; lon: number } | null = null;
  if (obj.centroid && typeof obj.centroid === 'object' && !Array.isArray(obj.centroid)) {
    const c = obj.centroid as Record<string, unknown>;
    const lat = Number(c.lat);
    const lon = Number(c.lon);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      centroid = { lat: Math.round(lat * 10000) / 10000, lon: Math.round(lon * 10000) / 10000 };
    }
  }

  const toNumOrNull = (val: unknown): number | null => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  };

  return {
    shapeID,
    name,
    province: province || 'Тодорхойгүй аймаг',
    centroid,
    available: Boolean(obj.available),
    usAqi: toNumOrNull(obj.usAqi),
    pm25: toNumOrNull(obj.pm25),
    pm10: toNumOrNull(obj.pm10),
    aqiCategory:
      typeof obj.aqiCategory === 'string'
        ? obj.aqiCategory.trim().slice(0, 80)
        : 'Мэдээлэлгүй',
    timestamp:
      typeof obj.timestamp === 'string' ? obj.timestamp.trim().slice(0, 64) : null,
    source:
      typeof obj.source === 'string'
        ? obj.source.trim().slice(0, 160)
        : 'Open-Meteo Air Quality API (загварчилсан тооцоолол)',
    dataType: 'modelled/estimated',
  };
}

export async function POST(req: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    return NextResponse.json(
      {
        ok: false,
        error: 'GEMINI_API_KEY тохируулаагүй тул AI шинжилгээ хийх боломжгүй байна.',
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const obj =
    body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  const question = typeof obj.question === 'string' ? obj.question.trim().slice(0, 1000) : '';
  const soumData = sanitizeSoumPayload(obj.soumData);

  if (!question) {
    return NextResponse.json(
      { ok: false, error: 'Асуултаа бичнэ үү.' },
      { status: 400 }
    );
  }

  if (!soumData) {
    return NextResponse.json(
      { ok: false, error: 'Сонгогдсон сум эсвэл дүүргийн мэдээлэл олдсонгүй.' },
      { status: 400 }
    );
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const systemInstruction = [
      'You are ARAAP UB’s environmental air-quality analyst for Mongolia.',
      'Answer in clear, natural Mongolian unless the user asks in English.',
      'CRITICAL DATA INTEGRITY RULES:',
      '1. Rely ONLY on the selected soum/district JSON data supplied in the prompt.',
      '2. NEVER invent, guess, or extrapolate missing AQI, PM2.5, or PM10 readings. If any metric is null or available=false, explicitly state that the value is unavailable ("Мэдээлэл байхгүй").',
      '3. Always note briefly that Open-Meteo readings are atmospheric model estimates (загварчилсан тооцоолол), NOT physical ground monitoring station measurements.',
      '4. Avoid medical diagnoses; provide general practical outdoor/mask guidance matched strictly to the reported US AQI level.',
      '5. Keep answers concise (3-5 sentences).',
    ].join('\n');

    const prompt = `Selected Administrative Area Data (JSON):\n${JSON.stringify(
      soumData,
      null,
      2
    )}\n\nUser Question: ${question}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const answer = response.text?.trim();
    if (!answer) {
      return NextResponse.json(
        { ok: false, error: 'AI-аас хоосон хариу ирлээ.' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      answer,
      soumName: soumData.name,
      province: soumData.province,
      isEstimated: true,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Soum AI error:', err instanceof Error ? err.message : 'Unknown error');
    return NextResponse.json(
      { ok: false, error: 'Gemini AI үйлчилгээтэй холбогдож чадсангүй.' },
      { status: 502 }
    );
  }
}
