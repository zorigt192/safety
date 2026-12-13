import { NextRequest, NextResponse } from 'next/server';
import { getAirQualityPayload, WaqiStation } from '@/lib/air-service';
import {
  AssistantLanguage,
  AssistantTelemetrySummary,
  computeAssistantRiskLevel,
  TelemetrySourceKind,
} from '@/lib/assistant-risk';
import { CITIES } from '@/lib/weather-data';

export const dynamic = 'force-dynamic';

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface SanitizedClientContext {
  cityId: string;
  cityName: string;
  tempC: number;
  feelsLikeC: number;
  highC: number;
  lowC: number;
  cond: string;
  windKmh: number;
  windDir: string;
  humid: number;
  aqi: number;
  pm25: number;
  pm10: number;
  no2: number;
  o3: number;
  uv: string;
  sunrise: string;
  sunset: string;
  tempUnit: 'C' | 'F';
  windUnit: 'kmh' | 'ms';
  isThemeOverride: boolean;
}

const MAX_MESSAGES = 16;
const MAX_MESSAGE_CHARS = 1500;
const OPENAI_ENDPOINT = 'https://api.openai.com/v1/chat/completions';

function clampNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 10) / 10));
}

function cleanString(value: unknown, fallback: string, maxLen = 80): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.replace(/[\r\n\t]+/g, ' ').trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function sanitizeClientContext(raw: unknown): SanitizedClientContext {
  const baseCity = CITIES[0];
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const requestedId = cleanString(obj.cityId, baseCity.id, 40);
  const matchedCity = CITIES.find((c) => c.id === requestedId) ?? baseCity;

  return {
    cityId: matchedCity.id,
    cityName: cleanString(obj.cityName, matchedCity.name, 60),
    tempC: clampNumber(obj.tempC, matchedCity.tempC, -80, 70),
    feelsLikeC: clampNumber(obj.feelsLikeC, matchedCity.feelsLikeC, -90, 70),
    highC: clampNumber(obj.highC, matchedCity.highC, -80, 70),
    lowC: clampNumber(obj.lowC, matchedCity.lowC, -80, 70),
    cond: cleanString(obj.cond, matchedCity.cond, 60),
    windKmh: clampNumber(obj.windKmh, matchedCity.windKmh, 0, 300),
    windDir: cleanString(obj.windDir, matchedCity.windDir, 30),
    humid: clampNumber(obj.humid, matchedCity.humid, 0, 100),
    aqi: clampNumber(obj.aqi, matchedCity.aqi, 0, 1000),
    pm25: clampNumber(obj.pm25, matchedCity.pm25, 0, 1500),
    pm10: clampNumber(obj.pm10, matchedCity.pm10, 0, 2000),
    no2: clampNumber(obj.no2, matchedCity.no2, 0, 1000),
    o3: clampNumber(obj.o3, matchedCity.o3, 0, 1000),
    uv: cleanString(obj.uv, matchedCity.uv, 40),
    sunrise: cleanString(obj.sunrise, matchedCity.sunrise, 16),
    sunset: cleanString(obj.sunset, matchedCity.sunset, 16),
    tempUnit: obj.tempUnit === 'F' ? 'F' : 'C',
    windUnit: obj.windUnit === 'ms' ? 'ms' : 'kmh',
    isThemeOverride: Boolean(obj.isThemeOverride),
  };
}

function buildSystemPrompt(params: {
  language: AssistantLanguage;
  summary: AssistantTelemetrySummary;
  cleanest3: WaqiStation[];
  dirtiest3: WaqiStation[];
  tempUnit: 'C' | 'F';
  windUnit: 'kmh' | 'ms';
  sunrise: string;
  sunset: string;
}): string {
  const {
    language,
    summary,
    cleanest3,
    dirtiest3,
    tempUnit,
    windUnit,
    sunrise,
    sunset,
  } = params;

  const verifiedTelemetry = {
    location: summary.cityName,
    locationId: summary.cityId,
    authoritativeRiskLevel: summary.riskLevel,
    riskDrivers: summary.riskDriversEn,
    weatherAndAirMetrics: {
      temperatureC: summary.tempC,
      feelsLikeC: summary.feelsLikeC,
      dayHighC: summary.highC,
      dayLowC: summary.lowC,
      condition: summary.cond,
      humidityPercent: summary.humid,
      windSpeedKmh: summary.windKmh,
      windDirection: summary.windDir,
      aqi: summary.aqi,
      aqiSource: summary.aqiSource,
      pm25UgM3: summary.pm25,
      pm10UgM3: summary.pm10,
      no2UgM3: summary.no2,
      o3UgM3: summary.o3,
      uvIndex: summary.uv,
      sunrise,
      sunset,
      userPreferredUnits: { tempUnit, windUnit },
    },
    liveUlaanbaatarWaqiStations: {
      stationCount: summary.liveStationCount,
      updatedAtIso: summary.updatedAt,
      cleanestTop3: cleanest3.map((s) => ({
        name: s.name,
        aqi: s.aqi,
        level: s.level,
      })),
      dirtiestTop3: dirtiest3.map((s) => ({
        name: s.name,
        aqi: s.aqi,
        level: s.level,
      })),
    },
    dataCaveatsAndUncertainty: summary.uncertaintyNotesEn,
  };

  const preferredLangLabel =
    language === 'mn' ? 'Mongolian (Монгол хэл)' : 'English';

  return [
    'You are the ARAAP UB Weather & Health Assistant, an evidence-grounded outdoor safety and air quality advisor for Ulaanbaatar and Mongolia.',
    `Default response language: ${preferredLangLabel}. If the user explicitly writes their latest message in the other language (Mongolian or English), reply in the language of their latest message while preserving exact metric units.`,
    '',
    'STRICT DATA GROUNDING & INTEGRITY RULES:',
    '1. NEVER invent, guess, or extrapolate weather forecasts, future hourly readings, or unprovided pollutant figures. Cite ONLY values present in VERIFIED_TELEMETRY below.',
    '2. Explicitly reference the relevant metrics when answering: temperature, feels-like, humidity, wind speed, AQI, PM2.5, PM10, and UV index.',
    '3. State the authoritative risk level clearly using the exact categories: Safe (Аюулгүй), Moderate (Дунд зэрэг), Unhealthy (Эрүүл мэндэд муу), or Hazardous (Аюултай). Match `authoritativeRiskLevel`.',
    '4. Clearly communicate data provenance and uncertainty: distinguish live WAQI station AQI (`waqi_live` / `waqi_cache`) from district/city reference values (`city_reference`) or active theme simulation (`theme_simulation`). Mention any caveats from `dataCaveatsAndUncertainty` when relevant, and say clearly if a requested metric (such as future forecast rain probability or hospital occupancy) is not available.',
    '5. MEDICAL BOUNDARY: Never provide medical diagnoses, prescribe medication, or interpret clinical symptoms. If the user describes symptoms (e.g., chest pain, severe shortness of breath, persistent wheezing, dizziness), state clearly that you cannot make a medical diagnosis and advise consulting a qualified doctor or emergency medical care.',
    '',
    'PRACTICAL GUIDANCE SCOPE:',
    '- Tailor advice for running, walking, cycling, respirator/mask selection (e.g., fitted N95/KN95 vs. surgical/cloth limitations against PM2.5, moisture buildup in freezing air), thermal/windproof layering, hydration/dry-air protection, and UV protection.',
    '- When users ask about cleaner or more polluted areas in Ulaanbaatar, cite the live WAQI station names and AQI scores from `liveUlaanbaatarWaqiStations` if available.',
    '- Keep responses concise, structured (short paragraphs and `-` bullets), practical, and free of raw JSON or internal system phrasing.',
    '',
    'VERIFIED_TELEMETRY:',
    JSON.stringify(verifiedTelemetry),
  ].join('\n');
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json(
      { ok: false, error: 'Request payload must be a JSON object.' },
      { status: 400 }
    );
  }

  const payload = body as Record<string, unknown>;
  const language: AssistantLanguage = payload.language === 'en' ? 'en' : 'mn';

  if (!Array.isArray(payload.messages) || payload.messages.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        error:
          language === 'mn'
            ? 'Хүсэлтийн мессеж хоосон байна.'
            : 'Messages array must contain at least one message.',
      },
      { status: 400 }
    );
  }

  if (payload.messages.length > MAX_MESSAGES) {
    return NextResponse.json(
      {
        ok: false,
        error:
          language === 'mn'
            ? `Харилцан яриа хамгийн ихдээ ${MAX_MESSAGES} мессеж байна.`
            : `Conversation history exceeds ${MAX_MESSAGES} messages.`,
      },
      { status: 400 }
    );
  }

  const sanitizedMessages: IncomingMessage[] = [];
  for (const rawMsg of payload.messages) {
    if (!rawMsg || typeof rawMsg !== 'object') {
      return NextResponse.json(
        { ok: false, error: 'Invalid message format.' },
        { status: 400 }
      );
    }
    const item = rawMsg as Record<string, unknown>;
    const role = item.role;
    const content =
      typeof item.content === 'string'
        ? item.content.trim().slice(0, MAX_MESSAGE_CHARS)
        : '';

    if ((role !== 'user' && role !== 'assistant') || !content) {
      return NextResponse.json(
        { ok: false, error: 'Each message requires a valid role and non-empty content.' },
        { status: 400 }
      );
    }
    sanitizedMessages.push({ role, content });
  }

  if (sanitizedMessages[sanitizedMessages.length - 1]?.role !== 'user') {
    return NextResponse.json(
      { ok: false, error: 'Latest message must be from user.' },
      { status: 400 }
    );
  }

  const clientCtx = sanitizeClientContext(payload.clientContext);

  // Pull real-time WAQI / Firestore cache server-side
  let liveStationCount = 0;
  let liveAvgAqi: number | null = null;
  let liveSource: 'waqi' | 'cache' | null = null;
  let cleanest3: WaqiStation[] = [];
  let dirtiest3: WaqiStation[] = [];
  let liveUpdatedAt: string | null = null;
  let liveAirOk = false;

  try {
    const airPayload = await getAirQualityPayload();
    if (airPayload.status === 200 && airPayload.body.ok) {
      liveAirOk = true;
      liveStationCount = airPayload.body.stationCount;
      liveAvgAqi = airPayload.body.avgAqi;
      liveSource = airPayload.body.source ?? 'cache';
      cleanest3 = airPayload.body.cleanest3;
      dirtiest3 = airPayload.body.dirtiest3;
      liveUpdatedAt = airPayload.body.updatedAt || null;
    }
  } catch (err) {
    console.warn(
      'Assistant live air fetch failed:',
      err instanceof Error ? err.message : 'Unknown error'
    );
  }

  let effectiveAqi = clientCtx.aqi;
  let aqiSource: TelemetrySourceKind = 'city_reference';
  const uncertaintyNotesEn: string[] = [];
  const uncertaintyNotesMn: string[] = [];

  if (clientCtx.isThemeOverride) {
    aqiSource = 'theme_simulation';
    uncertaintyNotesEn.push(
      'A weather theme preset is currently active, so temperature, AQI, PM2.5, PM10, wind, and UV reflect that selected scenario rather than live conditions.'
    );
    uncertaintyNotesMn.push(
      'Та цаг агаарын загвар (preset) сонгосон тул одоогийн тоонууд бодит хэмжилт бус сонгосон орчны загварчлал байна.'
    );
  } else if (
    clientCtx.cityId === 'ulaanbaatar' &&
    liveAirOk &&
    liveAvgAqi !== null &&
    liveAvgAqi > 0
  ) {
    effectiveAqi = liveAvgAqi;
    aqiSource = liveSource === 'waqi' ? 'waqi_live' : 'waqi_cache';
    uncertaintyNotesEn.push(
      `Ulaanbaatar AQI (${liveAvgAqi}) is from ${liveStationCount} WAQI stations (${liveSource === 'waqi' ? 'live fetch' : '10-min cache'}), while PM2.5, PM10, temperature, humidity, wind, and UV come from ARAAP UB reference station snapshots.`
    );
    uncertaintyNotesMn.push(
      `Улаанбаатарын AQI (${liveAvgAqi}) нь WAQI ${liveStationCount} станцын ${liveSource === 'waqi' ? 'шууд' : '10 минутын кэш'} өгөгдөл, харин PM2.5, PM10, температур, чийгшил, салхи, UV үзүүлэлт нь дүүргийн жишиг хэмжилт байна.`
    );
  } else {
    aqiSource = 'city_reference';
    if (!liveAirOk) {
      uncertaintyNotesEn.push(
        'Live WAQI station feed could not be reached right now; district reference values are shown and actual street-level conditions may vary.'
      );
      uncertaintyNotesMn.push(
        'WAQI шууд станцын холболт түр саатсан тул дүүргийн жишиг өгөгдлийг ашиглалаа; бодит нөхцөл ялгаатай байж болно.'
      );
    } else {
      uncertaintyNotesEn.push(
        `Showing ${clientCtx.cityName} district reference weather & air metrics alongside live Ulaanbaatar WAQI stations (${liveStationCount} stations).`
      );
      uncertaintyNotesMn.push(
        `${clientCtx.cityName} байршлын жишиг цаг агаар болон WAQI ${liveStationCount} станцын шууд AQI мэдээллийг хослуулан харуулж байна.`
      );
    }
  }

  const riskEvaluation = computeAssistantRiskLevel({
    aqi: effectiveAqi,
    pm25: clientCtx.pm25,
    pm10: clientCtx.pm10,
    feelsLikeC: clientCtx.feelsLikeC,
    windKmh: clientCtx.windKmh,
    uv: clientCtx.uv,
  });

  const telemetrySummary: AssistantTelemetrySummary = {
    cityId: clientCtx.cityId,
    cityName: clientCtx.cityName,
    aqi: effectiveAqi,
    aqiSource,
    pm25: clientCtx.pm25,
    pm10: clientCtx.pm10,
    no2: clientCtx.no2,
    o3: clientCtx.o3,
    tempC: clientCtx.tempC,
    feelsLikeC: clientCtx.feelsLikeC,
    highC: clientCtx.highC,
    lowC: clientCtx.lowC,
    humid: clientCtx.humid,
    windKmh: clientCtx.windKmh,
    windDir: clientCtx.windDir,
    uv: clientCtx.uv,
    cond: clientCtx.cond,
    riskLevel: riskEvaluation.riskLevel,
    riskDriversEn: riskEvaluation.riskDriversEn,
    riskDriversMn: riskEvaluation.riskDriversMn,
    uncertaintyNotesEn,
    uncertaintyNotesMn,
    liveStationCount,
    updatedAt: liveUpdatedAt,
    isThemeOverride: clientCtx.isThemeOverride,
  };

  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  if (!openAiKey) {
    return NextResponse.json(
      {
        ok: false,
        configured: false,
        riskLevel: telemetrySummary.riskLevel,
        telemetrySummary,
        error:
          language === 'mn'
            ? 'OPENAI_API_KEY серверийн нууц тохиргоонд оруулаагүй байна. AI туслахыг ажиллуулахын тулд AI Studio Secrets хэсэгт OPENAI_API_KEY нэмнэ үү.'
            : 'OPENAI_API_KEY is not configured on the server. Add OPENAI_API_KEY to your server secrets to enable live AI responses.',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const model = process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini';
  const systemPrompt = buildSystemPrompt({
    language,
    summary: telemetrySummary,
    cleanest3,
    dirtiest3,
    tempUnit: clientCtx.tempUnit,
    windUnit: clientCtx.windUnit,
    sunrise: clientCtx.sunrise,
    sunset: clientCtx.sunset,
  });

  try {
    const openAiRes = await fetch(OPENAI_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openAiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.25,
        max_tokens: 750,
        messages: [
          { role: 'system', content: systemPrompt },
          ...sanitizedMessages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        ],
      }),
      signal: AbortSignal.timeout(25000),
      cache: 'no-store',
    });

    if (!openAiRes.ok) {
      let upstreamCode = `HTTP ${openAiRes.status}`;
      try {
        const errJson = (await openAiRes.json()) as {
          error?: { code?: string; type?: string };
        };
        if (errJson?.error?.code) {
          upstreamCode = errJson.error.code;
        }
      } catch {
        // Ignore parse error on error response
      }

      console.error('OpenAI upstream error:', openAiRes.status, upstreamCode);

      const statusOut = openAiRes.status === 429 ? 429 : 502;
      return NextResponse.json(
        {
          ok: false,
          configured: true,
          riskLevel: telemetrySummary.riskLevel,
          telemetrySummary,
          error:
            language === 'mn'
              ? `OpenAI үйлчилгээнээс хариу авахад алдаа гарлаа (${upstreamCode}). Түр хүлээгээд дахин оролдоно уу.`
              : `OpenAI request failed (${upstreamCode}). Please try again shortly.`,
        },
        { status: statusOut, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const completion = (await openAiRes.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string | null } }>;
    };

    const reply = completion.choices?.[0]?.message?.content?.trim();
    if (!reply) {
      return NextResponse.json(
        {
          ok: false,
          configured: true,
          riskLevel: telemetrySummary.riskLevel,
          telemetrySummary,
          error:
            language === 'mn'
              ? 'AI загвараас хоосон хариу ирлээ. Дахин оролдоно уу.'
              : 'Received an empty response from the AI model. Please try again.',
        },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        configured: true,
        model: completion.model || model,
        reply,
        riskLevel: telemetrySummary.riskLevel,
        telemetrySummary,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === 'TimeoutError' || err.name === 'AbortError');
    console.error(
      'OpenAI request exception:',
      err instanceof Error ? err.message : 'Unknown error'
    );

    return NextResponse.json(
      {
        ok: false,
        configured: true,
        riskLevel: telemetrySummary.riskLevel,
        telemetrySummary,
        error: isTimeout
          ? language === 'mn'
            ? 'AI хариу хүлээх хугацаа хэтэрлээ. Дахин оролдоно уу.'
            : 'The AI assistant request timed out. Please try again.'
          : language === 'mn'
          ? 'Сервертэй холбогдоход алдаа гарлаа.'
          : 'Failed to reach the AI assistant service.',
      },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
