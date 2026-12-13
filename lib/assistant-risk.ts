export type AssistantLanguage = 'mn' | 'en';

export type AssistantRiskLevel = 'Safe' | 'Moderate' | 'Unhealthy' | 'Hazardous';

export type AssistantMessageRole = 'user' | 'assistant';

export interface AssistantChatMessage {
  id: string;
  role: AssistantMessageRole;
  content: string;
  createdAt: string;
  riskLevel?: AssistantRiskLevel;
}

export interface AssistantClientWeatherContext {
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

export type TelemetrySourceKind =
  | 'waqi_live'
  | 'waqi_cache'
  | 'city_reference'
  | 'theme_simulation';

export interface AssistantTelemetrySummary {
  cityId: string;
  cityName: string;
  aqi: number;
  aqiSource: TelemetrySourceKind;
  pm25: number;
  pm10: number;
  no2: number;
  o3: number;
  tempC: number;
  feelsLikeC: number;
  highC: number;
  lowC: number;
  humid: number;
  windKmh: number;
  windDir: string;
  uv: string;
  cond: string;
  riskLevel: AssistantRiskLevel;
  riskDriversEn: string[];
  riskDriversMn: string[];
  uncertaintyNotesEn: string[];
  uncertaintyNotesMn: string[];
  liveStationCount: number;
  updatedAt: string | null;
  isThemeOverride: boolean;
}

export interface RiskLevelMeta {
  level: AssistantRiskLevel;
  labelEn: string;
  labelMn: string;
  badgeClass: string;
  dotClass: string;
  textClass: string;
  summaryEn: string;
  summaryMn: string;
}

const RISK_RANK: Record<AssistantRiskLevel, number> = {
  Safe: 0,
  Moderate: 1,
  Unhealthy: 2,
  Hazardous: 3,
};

function escalateRisk(
  current: AssistantRiskLevel,
  candidate: AssistantRiskLevel
): AssistantRiskLevel {
  return RISK_RANK[candidate] > RISK_RANK[current] ? candidate : current;
}

export function parseUvNumeric(uvRaw: string): number | null {
  const match = String(uvRaw || '').match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

export function computeAssistantRiskLevel(metrics: {
  aqi: number;
  pm25: number;
  pm10: number;
  feelsLikeC: number;
  windKmh: number;
  uv: string;
}): {
  riskLevel: AssistantRiskLevel;
  riskDriversEn: string[];
  riskDriversMn: string[];
} {
  let riskLevel: AssistantRiskLevel = 'Safe';
  const riskDriversEn: string[] = [];
  const riskDriversMn: string[] = [];

  // 1. AQI thresholds (EPA-aligned, mapped to 4 requested levels)
  if (metrics.aqi > 200) {
    riskLevel = escalateRisk(riskLevel, 'Hazardous');
    riskDriversEn.push(`Very high AQI (${metrics.aqi})`);
    riskDriversMn.push(`Маш өндөр AQI (${metrics.aqi})`);
  } else if (metrics.aqi > 100) {
    riskLevel = escalateRisk(riskLevel, 'Unhealthy');
    riskDriversEn.push(`Elevated AQI (${metrics.aqi})`);
    riskDriversMn.push(`Өндөр AQI (${metrics.aqi})`);
  } else if (metrics.aqi > 50) {
    riskLevel = escalateRisk(riskLevel, 'Moderate');
    riskDriversEn.push(`Moderate AQI (${metrics.aqi})`);
    riskDriversMn.push(`Дунд зэргийн AQI (${metrics.aqi})`);
  }

  // 2. PM2.5 thresholds (ug/m3)
  if (metrics.pm25 > 150) {
    riskLevel = escalateRisk(riskLevel, 'Hazardous');
    riskDriversEn.push(`Severe PM2.5 (${metrics.pm25} µg/m³)`);
    riskDriversMn.push(`Хэт өндөр PM2.5 (${metrics.pm25} мкг/м³)`);
  } else if (metrics.pm25 > 35.4) {
    riskLevel = escalateRisk(riskLevel, 'Unhealthy');
    riskDriversEn.push(`High PM2.5 (${metrics.pm25} µg/m³)`);
    riskDriversMn.push(`Өндөр PM2.5 (${metrics.pm25} мкг/м³)`);
  } else if (metrics.pm25 > 12) {
    riskLevel = escalateRisk(riskLevel, 'Moderate');
    riskDriversEn.push(`Moderate PM2.5 (${metrics.pm25} µg/m³)`);
    riskDriversMn.push(`Дунд зэргийн PM2.5 (${metrics.pm25} мкг/м³)`);
  }

  // 3. PM10 thresholds (ug/m3)
  if (metrics.pm10 > 354) {
    riskLevel = escalateRisk(riskLevel, 'Hazardous');
    riskDriversEn.push(`Severe PM10 (${metrics.pm10} µg/m³)`);
    riskDriversMn.push(`Хэт өндөр PM10 (${metrics.pm10} мкг/m³)`);
  } else if (metrics.pm10 > 154) {
    riskLevel = escalateRisk(riskLevel, 'Unhealthy');
    riskDriversEn.push(`High PM10 (${metrics.pm10} µg/m³)`);
    riskDriversMn.push(`Өндөр PM10 (${metrics.pm10} мкг/m³)`);
  } else if (metrics.pm10 > 54) {
    riskLevel = escalateRisk(riskLevel, 'Moderate');
    riskDriversEn.push(`Moderate PM10 (${metrics.pm10} µg/m³)`);
    riskDriversMn.push(`Дунд зэргийн PM10 (${metrics.pm10} мкг/м³)`);
  }

  // 4. Cold / Heat stress via feelsLikeC
  if (metrics.feelsLikeC <= -32 || metrics.feelsLikeC >= 40) {
    riskLevel = escalateRisk(riskLevel, 'Hazardous');
    riskDriversEn.push(`Extreme thermal stress (feels like ${metrics.feelsLikeC}°C)`);
    riskDriversMn.push(`Хэт хүйтэн/халуун мэдрэмж (${metrics.feelsLikeC}°C)`);
  } else if (metrics.feelsLikeC <= -22 || metrics.feelsLikeC >= 34) {
    riskLevel = escalateRisk(riskLevel, 'Unhealthy');
    riskDriversEn.push(`Strong cold/heat stress (feels like ${metrics.feelsLikeC}°C)`);
    riskDriversMn.push(`Хүйтэн жиндүү мэдрэмж (${metrics.feelsLikeC}°C)`);
  } else if (metrics.feelsLikeC <= -12) {
    riskLevel = escalateRisk(riskLevel, 'Moderate');
    riskDriversEn.push(`Chilly wind chill (feels like ${metrics.feelsLikeC}°C)`);
    riskDriversMn.push(`Сэрүүн мэдрэмж (${metrics.feelsLikeC}°C)`);
  }

  // 5. Wind speed
  if (metrics.windKmh >= 55) {
    riskLevel = escalateRisk(riskLevel, 'Hazardous');
    riskDriversEn.push(`Dangerous wind (${metrics.windKmh} km/h)`);
    riskDriversMn.push(`Аюултай хүчтэй салхи (${metrics.windKmh} км/ц)`);
  } else if (metrics.windKmh >= 38) {
    riskLevel = escalateRisk(riskLevel, 'Unhealthy');
    riskDriversEn.push(`Strong wind (${metrics.windKmh} km/h)`);
    riskDriversMn.push(`Хүчтэй салхи (${metrics.windKmh} км/ц)`);
  } else if (metrics.windKmh >= 25) {
    riskLevel = escalateRisk(riskLevel, 'Moderate');
    riskDriversEn.push(`Breezy wind (${metrics.windKmh} km/h)`);
    riskDriversMn.push(`Ширүүвтэр салхи (${metrics.windKmh} км/ц)`);
  }

  // 6. UV index
  const uvNum = parseUvNumeric(metrics.uv);
  if (uvNum !== null) {
    if (uvNum >= 11) {
      riskLevel = escalateRisk(riskLevel, 'Hazardous');
      riskDriversEn.push(`Extreme UV (${uvNum})`);
      riskDriversMn.push(`Хэт өндөр UV (${uvNum})`);
    } else if (uvNum >= 8) {
      riskLevel = escalateRisk(riskLevel, 'Unhealthy');
      riskDriversEn.push(`Very high UV (${uvNum})`);
      riskDriversMn.push(`Маш өндөр UV (${uvNum})`);
    } else if (uvNum >= 6) {
      riskLevel = escalateRisk(riskLevel, 'Moderate');
      riskDriversEn.push(`High UV (${uvNum})`);
      riskDriversMn.push(`Өндөр UV (${uvNum})`);
    }
  }

  if (riskDriversEn.length === 0) {
    riskDriversEn.push('Air quality and weather metrics are within comfortable bounds');
    riskDriversMn.push('Агаарын чанар болон цаг агаарын үзүүлэлтүүд хэвийн түвшинд байна');
  }

  return { riskLevel, riskDriversEn, riskDriversMn };
}

export function getRiskLevelMeta(level: AssistantRiskLevel): RiskLevelMeta {
  switch (level) {
    case 'Safe':
      return {
        level: 'Safe',
        labelEn: 'Safe',
        labelMn: 'Аюулгүй',
        badgeClass:
          'bg-emerald-500/15 text-emerald-300 border-emerald-400/35',
        dotClass: 'bg-emerald-400',
        textClass: 'text-emerald-300',
        summaryEn: 'Favorable conditions for outdoor exercise with standard layers.',
        summaryMn: 'Гадаа дасгал хөдөлгөөн хийхэд таатай, ердийн хувцаслалт хангалттай.',
      };
    case 'Moderate':
      return {
        level: 'Moderate',
        labelEn: 'Moderate',
        labelMn: 'Дунд зэрэг',
        badgeClass:
          'bg-amber-500/15 text-amber-300 border-amber-400/35',
        dotClass: 'bg-amber-400',
        textClass: 'text-amber-300',
        summaryEn: 'Generally acceptable; sensitive individuals should pace intense effort.',
        summaryMn: 'Ерөнхийдөө боломжийн ч мэдрэг бүлгийнхэн ачааллаа зохицуулах нь зүйтэй.',
      };
    case 'Unhealthy':
      return {
        level: 'Unhealthy',
        labelEn: 'Unhealthy',
        labelMn: 'Эрүүл мэндэд муу',
        badgeClass:
          'bg-orange-500/15 text-orange-300 border-orange-400/35',
        dotClass: 'bg-orange-400',
        textClass: 'text-orange-300',
        summaryEn: 'Limit prolonged outdoor exertion; wear N95/KN95 or windproof gear as needed.',
        summaryMn: 'Удаан хугацааны гадаа ачааллыг хязгаарлаж, KN95/N95 маск эсвэл салхинаас хамгаалах хувцас хэрэглэнэ үү.',
      };
    case 'Hazardous':
    default:
      return {
        level: 'Hazardous',
        labelEn: 'Hazardous',
        labelMn: 'Аюултай',
        badgeClass:
          'bg-rose-500/15 text-rose-300 border-rose-400/40',
        dotClass: 'bg-rose-400',
        textClass: 'text-rose-300',
        summaryEn: 'Avoid outdoor workouts; stay indoors with filtered air and protective gear.',
        summaryMn: 'Гадаа дасгал хөдөлгөөн хийхээс зайлсхийж, шүүлтүүртэй дотор орчинд байна уу.',
      };
  }
}

export const SUGGESTED_QUESTIONS: Record<
  AssistantLanguage,
  Array<{ id: string; label: string; prompt: string }>
> = {
  mn: [
    {
      id: 'run',
      label: 'Одоо гүйж болох уу?',
      prompt:
        'Одоогийн температур, салхи, AQI, PM2.5-д үндэслээд гадаа гүйх эсвэл алхахад хэр аюулгүй вэ?',
    },
    {
      id: 'mask',
      label: 'Ямар маск зүүх вэ?',
      prompt:
        'Өнөөдрийн PM2.5 ба PM10 түвшинд N95/KN95 эсвэл энгийн маск шаардлагатай юу?',
    },
    {
      id: 'clothing',
      label: 'Юу өмсөх вэ?',
      prompt:
        'Одоогийн температур, салхины хурд, чийгшил, UV индекст тохирсон хувцаслалт ба дугуй унах зөвлөгөө өгнө үү.',
    },
    {
      id: 'districts',
      label: 'Аль дүүрэг хамгийн цэвэр вэ?',
      prompt:
        'Шууд станцуудын AQI мэдээллээр Улаанбаатарын аль хэсэг хамгийн цэвэр, аль хэсэг бохирдол өндөр байна вэ?',
    },
  ],
  en: [
    {
      id: 'run',
      label: 'Safe to run right now?',
      prompt:
        'Based on the current temperature, wind, AQI, and PM2.5, is it safe to go running or walking outdoors right now?',
    },
    {
      id: 'mask',
      label: 'Mask recommendation?',
      prompt:
        'Given current PM2.5 and PM10 levels, should I wear an N95/KN95 mask outdoors or while cycling?',
    },
    {
      id: 'clothing',
      label: 'What should I wear?',
      prompt:
        'Recommend clothing layers, cycling safety, and sun/UV precautions for the current temperature, humidity, and wind speed.',
    },
    {
      id: 'districts',
      label: 'Cleanest UB areas live?',
      prompt:
        'According to the live WAQI station readings, which Ulaanbaatar stations currently have the cleanest and worst air quality?',
    },
  ],
};
