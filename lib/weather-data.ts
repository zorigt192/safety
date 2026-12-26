export type WeatherThemeKey = 'sunny' | 'cloudy' | 'rainy' | 'snowy' | 'stormy' | 'night';

export type NavSection =
  | 'dashboard'
  | 'hourly'
  | 'weekly'
  | 'radar'
  | 'cities'
  | 'products'
  | 'settings';

export type TempUnit = 'C' | 'F';
export type WindUnit = 'kmh' | 'ms';

export interface WeatherThemePreset {
  key: WeatherThemeKey;
  label: string;
  tempC: number;
  feelsLikeC: number;
  highC: number;
  lowC: number;
  cond: string;
  windKmh: number;
  humid: number;
  aqi: number;
  aqiShortStatus: string;
  aqiLevel: string;
  pm25: number;
  pm10: number;
  no2: number;
  o3: number;
  uv: string;
  sunrise: string;
  advice: string;
}

export interface HourlyPoint {
  time: string;
  tempC: number;
  aqi: number;
  pm25: number;
  windKmh: number;
  windDir: string;
  humid: number;
  precipPct: number;
  condition: string;
  theme: WeatherThemeKey;
}

export interface DailyForecastItem {
  day: string;
  dateLabel: string;
  aqi: number;
  lowC: number;
  highC: number;
  condition: string;
  theme: WeatherThemeKey;
  windKmh: number;
  precipPct: number;
  humid: number;
  uv: string;
  sunrise: string;
  sunset: string;
  barWidthClass: string;
  summary: string;
}

export interface CityLocation {
  id: string;
  name: string;
  country: string;
  category: 'district' | 'city';
  districtNote: string;
  defaultTheme: WeatherThemeKey;
  tempC: number;
  feelsLikeC: number;
  highC: number;
  lowC: number;
  cond: string;
  aqi: number;
  pm25: number;
  pm10: number;
  no2: number;
  o3: number;
  windKmh: number;
  windDir: string;
  humid: number;
  uv: string;
  sunrise: string;
  sunset: string;
  pressureHpa: number;
  visibilityKm: number;
  advice: string;
  mapX: number; // 0..100 percentage on UB basin map
  mapY: number; // 0..100 percentage on UB basin map
  lat: number;
  lon: number;
  elevationM: number;
  hourly: HourlyPoint[];
  weekly: DailyForecastItem[];
}

export const UB_TIMEZONE = 'Asia/Ulaanbaatar';

const PM25_US_EPA_2024_BREAKPOINTS: ReadonlyArray<[number, number, number, number]> = [
  [0.0, 9.0, 0, 50],
  [9.1, 35.4, 51, 100],
  [35.5, 55.4, 101, 150],
  [55.5, 125.4, 151, 200],
  [125.5, 225.4, 201, 300],
  [225.5, 325.4, 301, 500],
];

/**
 * Converts 24h-equivalent PM2.5 (µg/m³) to US EPA AQI (2024 standard).
 * Truncates concentration to 0.1 µg/m³ per EPA Technical Assistance Document.
 */
export function pm25ToUsAqi(pm25: number): number {
  if (!Number.isFinite(pm25) || pm25 <= 0) return 0;
  const c = Math.floor(pm25 * 10) / 10;
  for (const [cLow, cHigh, iLow, iHigh] of PM25_US_EPA_2024_BREAKPOINTS) {
    if (c <= cHigh) {
      return Math.round(((iHigh - iLow) / (cHigh - cLow)) * (c - cLow) + iLow);
    }
  }
  return 500;
}

/**
 * Inverse piecewise-linear estimate of PM2.5 (µg/m³) from US EPA AQI (2024 standard).
 */
export function usAqiToPm25(aqi: number): number {
  if (!Number.isFinite(aqi) || aqi <= 0) return 0;
  const clamped = Math.min(500, Math.round(aqi));
  for (const [cLow, cHigh, iLow, iHigh] of PM25_US_EPA_2024_BREAKPOINTS) {
    if (clamped <= iHigh) {
      const pm = ((clamped - iLow) / (iHigh - iLow)) * (cHigh - cLow) + cLow;
      return Number(pm.toFixed(1));
    }
  }
  return 325.4;
}

const MN_WEEKDAYS = [
  'Ням',
  'Даваа',
  'Мягмар',
  'Лхагва',
  'Пүрэв',
  'Баасан',
  'Бямба',
];

export function getUbDayInfo(offsetDays: number, referenceDate = new Date()): {
  day: string;
  dateLabel: string;
} {
  const target = new Date(referenceDate.getTime() + offsetDays * 86_400_000);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: UB_TIMEZONE,
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  }).formatToParts(target);

  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const dayNum = parts.find((p) => p.type === 'day')?.value ?? '01';
  const wdShort = parts.find((p) => p.type === 'weekday')?.value ?? 'Sun';
  const wdIdxMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const wdIdx = wdIdxMap[wdShort] ?? 0;

  return {
    day: offsetDays === 0 ? 'Өнөөдөр' : MN_WEEKDAYS[wdIdx],
    dateLabel: `${month}/${dayNum}`,
  };
}

export function getUbHourLabel(offsetHours: number, referenceDate = new Date()): string {
  if (offsetHours === 0) return 'Одоо';
  const target = new Date(referenceDate.getTime() + offsetHours * 3_600_000);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: UB_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(target);
  const rawHour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const hh = rawHour === '24' ? '00' : rawHour;
  return `${hh}:00`;
}

export function formatUbUpdatedMeta(
  iso: string | null | undefined,
  loading: boolean
): {
  dateTimeLabel: string;
  relativeLabel: string | null;
  isStale: boolean;
} {
  if (!iso) {
    return {
      dateTimeLabel: loading ? 'Ачаалж байна...' : '—',
      relativeLabel: null,
      isStale: false,
    };
  }
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return { dateTimeLabel: '—', relativeLabel: null, isStale: false };
  }
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: UB_TIMEZONE,
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(dt);
  const mm = parts.find((p) => p.type === 'month')?.value ?? '01';
  const dd = parts.find((p) => p.type === 'day')?.value ?? '01';
  const rawH = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const hh = rawH === '24' ? '00' : rawH;
  const min = parts.find((p) => p.type === 'minute')?.value ?? '00';

  const diffMin = Math.max(0, Math.round((Date.now() - dt.getTime()) / 60_000));
  let relativeLabel = 'саяхан';
  if (diffMin >= 1 && diffMin < 60) {
    relativeLabel = `${diffMin} мин өмнө`;
  } else if (diffMin >= 60) {
    const hrs = Math.round(diffMin / 60);
    relativeLabel = `${hrs} цагийн өмнө`;
  }

  return {
    dateTimeLabel: `${mm}/${dd} ${hh}:${min}`,
    relativeLabel,
    isStale: diffMin >= 60,
  };
}

export const WEATHER_THEMES: Record<WeatherThemeKey, WeatherThemePreset> = {
  sunny: {
    key: 'sunny',
    label: 'Нартай',
    tempC: -8,
    feelsLikeC: -13,
    highC: -4,
    lowC: -16,
    cond: 'Цэлмэг, хүйтэн',
    windKmh: 14,
    humid: 42,
    aqi: pm25ToUsAqi(54.2),
    aqiShortStatus: 'Бохирдолтой',
    aqiLevel: 'Мэдрэг бүлэгт муу',
    pm25: 54.2,
    pm10: 82.0,
    no2: 28,
    o3: 19,
    uv: '2 Бага',
    sunrise: '07:42',
    advice: 'Гадаа удаан дасгал хийхээс зайлсхийж, N95 амны хаалт зүүхийг зөвлөж байна.',
  },
  cloudy: {
    key: 'cloudy',
    label: 'Үүлэрхэг',
    tempC: -11,
    feelsLikeC: -15,
    highC: -7,
    lowC: -17,
    cond: 'Үүлэрхэг',
    windKmh: 10,
    humid: 54,
    aqi: 118,
    aqiShortStatus: 'Дунд зэрэг',
    aqiLevel: 'Мэдрэг бүлэгт муу',
    pm25: 42.6,
    pm10: 69.4,
    no2: 24,
    o3: 17,
    uv: '1 Бага',
    sunrise: '07:42',
    advice: 'Хүүхэд, ахмад настнууд гадаа гарах хугацаагаа багасгах нь зүйтэй.',
  },
  rainy: {
    key: 'rainy',
    label: 'Бороотой',
    tempC: 4,
    feelsLikeC: 1,
    highC: 7,
    lowC: 1,
    cond: 'Бага зэргийн бороо',
    windKmh: 18,
    humid: 84,
    aqi: pm25ToUsAqi(8.4),
    aqiShortStatus: 'Цэвэр',
    aqiLevel: 'Сайн',
    pm25: 8.4,
    pm10: 16.2,
    no2: 11,
    o3: 24,
    uv: '2 Бага',
    sunrise: '06:18',
    advice: 'Бороо агаарыг цэвэрлэсэн тул гадаа алхахад таатай байна.',
  },
  snowy: {
    key: 'snowy',
    label: 'Цастай',
    tempC: -14,
    feelsLikeC: -20,
    highC: -10,
    lowC: -22,
    cond: 'Цас орно',
    windKmh: 22,
    humid: 76,
    aqi: pm25ToUsAqi(20.1),
    aqiShortStatus: 'Хэвийн',
    aqiLevel: 'Дунд зэрэг',
    pm25: 20.1,
    pm10: 34.5,
    no2: 16,
    o3: 21,
    uv: '1 Бага',
    sunrise: '07:48',
    advice: 'Цас болон салхины нөлөөгөөр агаарын чанар сайжирч байна.',
  },
  stormy: {
    key: 'stormy',
    label: 'Шуургатай',
    tempC: 2,
    feelsLikeC: -3,
    highC: 5,
    lowC: -1,
    cond: 'Хүчтэй салхи',
    windKmh: 38,
    humid: 89,
    aqi: pm25ToUsAqi(6.8),
    aqiShortStatus: 'Маш цэвэр',
    aqiLevel: 'Сайн',
    pm25: 6.8,
    pm10: 19.0,
    no2: 9,
    o3: 26,
    uv: '1 Бага',
    sunrise: '06:40',
    advice: 'Агаар маш цэвэр боловч хүчтэй салхитай тул анхааралтай явна уу.',
  },
  night: {
    key: 'night',
    label: 'Шөнө',
    tempC: -15,
    feelsLikeC: -19,
    highC: -8,
    lowC: -20,
    cond: 'Цэлмэг шөнө',
    windKmh: 8,
    humid: 48,
    aqi: pm25ToUsAqi(104.5),
    aqiShortStatus: 'Муу',
    aqiLevel: 'Муу',
    pm25: 104.5,
    pm10: 142.0,
    no2: 41,
    o3: 12,
    uv: '0 Байхгүй',
    sunrise: '07:42',
    advice: 'Шөнийн цагаар утаа ихсэж байна. Цонхоо хаалттай байлгана уу.',
  },
};

export interface ConsistentHourlyOptions {
  baseTemp: number;
  lowC: number;
  highC: number;
  baseAqi: number;
  baseWind: number;
  baseHumid: number;
  baseCond: string;
  theme: WeatherThemeKey;
  referenceDate?: Date;
}

export function buildConsistentHourly(opts: ConsistentHourlyOptions): HourlyPoint[] {
  const {
    baseTemp,
    lowC,
    highC,
    baseAqi,
    baseWind,
    baseHumid,
    baseCond,
    theme,
    referenceDate,
  } = opts;

  const offsets = [
    { offsetH: 0, dt: 0, daqi: 0, dw: 0, dh: 0, p: 5, cond: baseCond },
    { offsetH: 2, dt: -2, daqi: 12, dw: -2, dh: 4, p: 5, cond: 'Цэлмэг' },
    { offsetH: 4, dt: -4, daqi: 24, dw: -4, dh: 9, p: 10, cond: 'Хүйтэрнэ' },
    { offsetH: 6, dt: -6, daqi: 26, dw: -5, dh: 13, p: 10, cond: 'Утаа өтгөрнө' },
    { offsetH: 8, dt: -8, daqi: 18, dw: -6, dh: 16, p: 10, cond: 'Жавартай' },
    { offsetH: 10, dt: -7, daqi: 10, dw: -4, dh: 14, p: 15, cond: 'Үүлшинэ' },
    { offsetH: 12, dt: -6, daqi: 4, dw: -2, dh: 10, p: 15, cond: 'Манан сийрэнэ' },
    { offsetH: 14, dt: -5, daqi: -6, dw: 1, dh: 6, p: 10, cond: 'Нар мандана' },
    { offsetH: 16, dt: -1, daqi: -18, dw: 3, dh: 2, p: 5, cond: 'Нартай' },
    { offsetH: 18, dt: 2, daqi: -28, dw: 5, dh: -4, p: 0, cond: 'Цэлмэг' },
    { offsetH: 20, dt: 4, daqi: -32, dw: 6, dh: -7, p: 0, cond: 'Тогтуун нар' },
    { offsetH: 22, dt: 2, daqi: -20, dw: 4, dh: -3, p: 5, cond: 'Бага зэргийн үүл' },
  ];

  // Anchor curve min/max cleanly to [lowC, highC] while preserving point 0 === baseTemp
  const rawMin = Math.min(...offsets.map((o) => baseTemp + o.dt));
  const rawMax = Math.max(...offsets.map((o) => baseTemp + o.dt));
  const safeLow = Math.min(lowC, baseTemp);
  const safeHigh = Math.max(highC, baseTemp);
  const downScale =
    baseTemp - rawMin > 0 ? (baseTemp - safeLow) / (baseTemp - rawMin) : 0;
  const upScale =
    rawMax - baseTemp > 0 ? (safeHigh - baseTemp) / (rawMax - baseTemp) : 0;

  const dirs = ['БХ', 'БХ', 'Б', 'Б', 'ЗХ', 'ЗХ', 'Х', 'БХ', 'Б', 'БХ', 'БХ', 'Б'];

  return offsets.map((o, idx) => {
    const aqi = Math.max(18, Math.round(baseAqi + o.daqi));
    const tempC =
      o.dt === 0
        ? Math.round(baseTemp)
        : o.dt < 0
          ? Math.round(baseTemp + o.dt * downScale)
          : Math.round(baseTemp + o.dt * upScale);
    const time = referenceDate
      ? getUbHourLabel(o.offsetH, referenceDate)
      : idx === 0
        ? 'Одоо'
        : `${String((18 + o.offsetH) % 24).padStart(2, '0')}:00`;

    return {
      time,
      tempC,
      aqi,
      pm25: usAqiToPm25(aqi),
      windKmh: Math.max(4, Math.round(baseWind + o.dw)),
      windDir: dirs[idx],
      humid: Math.min(100, Math.max(10, Math.round(baseHumid + o.dh))),
      precipPct: o.p,
      condition: o.cond,
      theme: idx >= 2 && idx <= 6 ? 'night' : theme,
    };
  });
}

function buildHourly(
  baseTemp: number,
  lowC: number,
  highC: number,
  baseAqi: number,
  baseWind: number,
  baseHumid: number,
  baseCond: string,
  theme: WeatherThemeKey
): HourlyPoint[] {
  return buildConsistentHourly({
    baseTemp,
    lowC,
    highC,
    baseAqi,
    baseWind,
    baseHumid,
    baseCond,
    theme,
  });
}

const WIDTH_CLASSES = ['w-2/5', 'w-1/2', 'w-3/5', 'w-2/3', 'w-3/4', 'w-4/5', 'w-11/12'];

function computeTempBarClass(lowC: number, highC: number, minAll: number, maxAll: number): string {
  const fullSpan = Math.max(1, maxAll - minAll);
  const ratio = Math.min(1, Math.max(0.25, (highC - lowC) / fullSpan));
  const idx = Math.min(
    WIDTH_CLASSES.length - 1,
    Math.max(0, Math.round(ratio * (WIDTH_CLASSES.length - 1)))
  );
  return WIDTH_CLASSES[idx];
}

export interface ConsistentWeeklyOptions {
  baseLow: number;
  baseHigh: number;
  baseAqi: number;
  baseCond: string;
  baseTheme: WeatherThemeKey;
  baseWind: number;
  baseHumid: number;
  baseUv: string;
  sunrise: string;
  sunset: string;
  referenceDate?: Date;
}

export function buildConsistentWeekly(opts: ConsistentWeeklyOptions): DailyForecastItem[] {
  const {
    baseLow,
    baseHigh,
    baseAqi,
    baseCond,
    baseTheme,
    baseWind,
    baseHumid,
    baseUv,
    sunrise,
    sunset,
    referenceDate,
  } = opts;

  const fallbackLabels = [
    { day: 'Өнөөдөр', dateLabel: '—' },
    { day: 'Маргааш', dateLabel: '—' },
    { day: '+2 өдөр', dateLabel: '—' },
    { day: '+3 өдөр', dateLabel: '—' },
    { day: '+4 өдөр', dateLabel: '—' },
    { day: '+5 өдөр', dateLabel: '—' },
    { day: '+6 өдөр', dateLabel: '—' },
  ];

  const getLabel = (idx: number) =>
    referenceDate ? getUbDayInfo(idx, referenceDate) : fallbackLabels[idx];

  const rawItems = [
    {
      ...getLabel(0),
      aqi: Math.round(baseAqi),
      lowC: Math.round(baseLow),
      highC: Math.round(baseHigh),
      condition: baseCond,
      theme: baseTheme,
      windKmh: Math.round(baseWind),
      precipPct: 5,
      humid: Math.round(baseHumid),
      uv: baseUv,
      sunrise,
      sunset,
      summary: 'Өглөө оройдоо утаа тогтож, үдээс хойш баруун хойд салхиар сийрнэ.',
    },
    {
      ...getLabel(1),
      aqi: Math.max(25, Math.round(baseAqi * 0.67)),
      lowC: Math.round(baseLow - 2),
      highC: Math.round(baseHigh - 2),
      condition: 'Үүлэрхэг, салхитай',
      theme: 'cloudy' as WeatherThemeKey,
      windKmh: Math.round(baseWind + 5),
      precipPct: 15,
      humid: Math.min(95, Math.round(baseHumid + 7)),
      uv: '1 Бага',
      sunrise,
      sunset,
      summary: 'Салхины хурд нэмэгдэж агаарын бохирдол мэдэгдэхүйц буурна.',
    },
    {
      ...getLabel(2),
      aqi: Math.max(22, Math.round(baseAqi * 0.34)),
      lowC: Math.round(baseLow - 3),
      highC: Math.round(baseHigh - 5),
      condition: 'Ялимгүй цас орно',
      theme: 'snowy' as WeatherThemeKey,
      windKmh: Math.round(baseWind + 10),
      precipPct: 65,
      humid: Math.min(95, Math.round(baseHumid + 26)),
      uv: '1 Бага',
      sunrise,
      sunset,
      summary: 'Хөнгөн цас болон цэвэр агаарын урсгал орж ирснээр агаар маш цэвэр болно.',
    },
    {
      ...getLabel(3),
      aqi: Math.max(35, Math.round(baseAqi * 0.9)),
      lowC: Math.round(baseLow + 1),
      highC: Math.round(baseHigh + 1),
      condition: 'Цэлмэг, нартай',
      theme: 'sunny' as WeatherThemeKey,
      windKmh: Math.max(5, Math.round(baseWind - 3)),
      precipPct: 5,
      humid: Math.min(95, Math.round(baseHumid + 2)),
      uv: '2 Бага',
      sunrise,
      sunset,
      summary: 'Тогтуун нартай өдөр. Өглөөдөө хөндийгөөр утаа хуримтлагдана.',
    },
    {
      ...getLabel(4),
      aqi: Math.max(28, Math.round(baseAqi * 0.59)),
      lowC: Math.round(baseLow + 2),
      highC: Math.round(baseHigh + 2),
      condition: 'Солигдмол үүлтэй',
      theme: 'cloudy' as WeatherThemeKey,
      windKmh: Math.round(baseWind + 2),
      precipPct: 10,
      humid: Math.min(95, Math.round(baseHumid + 4)),
      uv: '2 Бага',
      sunrise,
      sunset,
      summary: 'Дулаарч, салхи тогтвортой үлээх тул агаар дунд зэрэг байна.',
    },
    {
      ...getLabel(5),
      aqi: Math.max(30, Math.round(baseAqi * 0.82)),
      lowC: Math.round(baseLow),
      highC: Math.round(baseHigh),
      condition: 'Цэлмэг',
      theme: 'sunny' as WeatherThemeKey,
      windKmh: Math.max(5, Math.round(baseWind - 2)),
      precipPct: 0,
      humid: Math.max(15, Math.round(baseHumid - 2)),
      uv: '2 Бага',
      sunrise,
      sunset,
      summary: 'Шөнөдөө хүйтэрч, өдөртөө цэлмэг тогтуун байна.',
    },
    {
      ...getLabel(6),
      aqi: Math.max(20, Math.round(baseAqi * 0.45)),
      lowC: Math.round(baseLow - 1),
      highC: Math.round(baseHigh - 2),
      condition: 'Цас, жихүүн салхи',
      theme: 'snowy' as WeatherThemeKey,
      windKmh: Math.round(baseWind + 12),
      precipPct: 50,
      humid: Math.min(95, Math.round(baseHumid + 22)),
      uv: '1 Бага',
      sunrise,
      sunset,
      summary: 'Үдээс хойш цас орж агаар цэвэршинэ.',
    },
  ];

  const minAll = Math.min(...rawItems.map((i) => i.lowC));
  const maxAll = Math.max(...rawItems.map((i) => i.highC));

  return rawItems.map((item) => ({
    ...item,
    barWidthClass: computeTempBarClass(item.lowC, item.highC, minAll, maxAll),
  }));
}

function buildWeekly(baseLow: number, baseHigh: number, baseAqi: number): DailyForecastItem[] {
  return buildConsistentWeekly({
    baseLow,
    baseHigh,
    baseAqi,
    baseCond: 'Цэлмэг, хүйтэн',
    baseTheme: 'sunny',
    baseWind: 14,
    baseHumid: 42,
    baseUv: '2 Бага',
    sunrise: '07:42',
    sunset: '17:04',
  });
}

export const CITIES: CityLocation[] = [
  {
    id: 'ulaanbaatar',
    name: 'Улаанбаатар',
    country: 'Монгол',
    category: 'city',
    districtNote: 'Хотын төв · Сүхбаатарын талбай',
    defaultTheme: 'sunny',
    tempC: -8,
    feelsLikeC: -13,
    highC: -4,
    lowC: -16,
    cond: 'Цэлмэг, хүйтэн',
    aqi: pm25ToUsAqi(54.2),
    pm25: 54.2,
    pm10: 82.0,
    no2: 28,
    o3: 19,
    windKmh: 14,
    windDir: 'Баруун хойд',
    humid: 42,
    uv: '2 Бага',
    sunrise: '07:42',
    sunset: '17:04',
    pressureHpa: 1028,
    visibilityKm: 6.4,
    advice: 'Гадаа удаан бүү гар · N95 маск зүү',
    mapX: 49,
    mapY: 46,
    lat: 47.9188,
    lon: 106.9176,
    elevationM: 1350,
    hourly: buildHourly(-8, -16, -4, pm25ToUsAqi(54.2), 14, 42, 'Цэлмэг, хүйтэн', 'sunny'),
    weekly: buildWeekly(-16, -4, pm25ToUsAqi(54.2)),
  },
  {
    id: 'bayankhoshuu',
    name: 'Баянхошуу',
    country: 'Монгол',
    category: 'district',
    districtNote: 'Сонгинохайрхан дүүрэг · Хойд станц',
    defaultTheme: 'night',
    tempC: -10,
    feelsLikeC: -15,
    highC: -6,
    lowC: -19,
    cond: 'Утаа ихтэй',
    aqi: pm25ToUsAqi(136.4),
    pm25: 136.4,
    pm10: 178.0,
    no2: 46,
    o3: 14,
    windKmh: 7,
    windDir: 'Тогтуун',
    humid: 51,
    uv: '1 Бага',
    sunrise: '07:43',
    sunset: '17:04',
    pressureHpa: 1029,
    visibilityKm: 2.1,
    advice: 'Гадаа биеийн хүчний ажил хийхгүй байх · HEPA шүүлтүүр ажиллуул',
    mapX: 28,
    mapY: 28,
    lat: 47.958,
    lon: 106.824,
    elevationM: 1410,
    hourly: buildHourly(-10, -19, -6, pm25ToUsAqi(136.4), 7, 51, 'Утаа ихтэй', 'cloudy'),
    weekly: buildWeekly(-19, -6, pm25ToUsAqi(136.4)),
  },
  {
    id: 'zaisan',
    name: 'Зайсан',
    country: 'Монгол',
    category: 'district',
    districtNote: 'Хан-Уул дүүрэг · Богд уулын бэл',
    defaultTheme: 'sunny',
    tempC: -9,
    feelsLikeC: -14,
    highC: -5,
    lowC: -17,
    cond: 'Цэвэр агаар',
    aqi: pm25ToUsAqi(18.2),
    pm25: 18.2,
    pm10: 31.4,
    no2: 14,
    o3: 26,
    windKmh: 16,
    windDir: 'Урд баруун',
    humid: 38,
    uv: '2 Бага',
    sunrise: '07:42',
    sunset: '17:05',
    pressureHpa: 1026,
    visibilityKm: 14.0,
    advice: 'Агаарын чанар хэвийн. Гадаа алхах болон дасгал хийхэд тохиромжтой.',
    mapX: 53,
    mapY: 79,
    lat: 47.882,
    lon: 106.914,
    elevationM: 1445,
    hourly: buildHourly(-9, -17, -5, pm25ToUsAqi(18.2), 16, 38, 'Цэвэр агаар', 'sunny'),
    weekly: buildWeekly(-17, -5, pm25ToUsAqi(18.2)),
  },
  {
    id: 'tolgoit',
    name: 'Толгойт',
    country: 'Монгол',
    category: 'district',
    districtNote: 'Сонгинохайрхан дүүрэг · Баруун бүс',
    defaultTheme: 'cloudy',
    tempC: -11,
    feelsLikeC: -16,
    highC: -6,
    lowC: -20,
    cond: 'Бүрхэг, хүйтэн',
    aqi: pm25ToUsAqi(98.6),
    pm25: 98.6,
    pm10: 141.2,
    no2: 39,
    o3: 15,
    windKmh: 9,
    windDir: 'Баруун',
    humid: 48,
    uv: '1 Бага',
    sunrise: '07:43',
    sunset: '17:05',
    pressureHpa: 1028,
    visibilityKm: 3.4,
    advice: 'Амны хаалт зүүж, цонхыг богино хугацаанд онгойлгоно уу.',
    mapX: 16,
    mapY: 46,
    lat: 47.926,
    lon: 106.798,
    elevationM: 1320,
    hourly: buildHourly(-11, -20, -6, pm25ToUsAqi(98.6), 9, 48, 'Бүрхэг, хүйтэн', 'cloudy'),
    weekly: buildWeekly(-20, -6, pm25ToUsAqi(98.6)),
  },
  {
    id: 'amgalan',
    name: 'Амгалан',
    country: 'Монгол',
    category: 'district',
    districtNote: 'Баянзүрх дүүрэг · Зүүн станц',
    defaultTheme: 'cloudy',
    tempC: -10,
    feelsLikeC: -15,
    highC: -5,
    lowC: -18,
    cond: 'Сийрэг манан',
    aqi: pm25ToUsAqi(68.4),
    pm25: 68.4,
    pm10: 102.0,
    no2: 33,
    o3: 18,
    windKmh: 11,
    windDir: 'Зүүн хойд',
    humid: 46,
    uv: '2 Бага',
    sunrise: '07:41',
    sunset: '17:03',
    pressureHpa: 1027,
    visibilityKm: 4.5,
    advice: 'Мэдрэг бүлгийн хүмүүс гадуур удаан явахаас зайлсхийнэ үү.',
    mapX: 82,
    mapY: 49,
    lat: 47.91,
    lon: 106.985,
    elevationM: 1335,
    hourly: buildHourly(-10, -18, -5, pm25ToUsAqi(68.4), 11, 46, 'Сийрэг манан', 'cloudy'),
    weekly: buildWeekly(-18, -5, pm25ToUsAqi(68.4)),
  },
  {
    id: 'yarmag',
    name: 'Яармаг',
    country: 'Монгол',
    category: 'district',
    districtNote: 'Хан-Уул дүүрэг · Туулын хөндий',
    defaultTheme: 'sunny',
    tempC: -9,
    feelsLikeC: -15,
    highC: -4,
    lowC: -17,
    cond: 'Салхитай, цэлмэг',
    aqi: pm25ToUsAqi(26.8),
    pm25: 26.8,
    pm10: 44.0,
    no2: 18,
    o3: 23,
    windKmh: 20,
    windDir: 'Баруун',
    humid: 39,
    uv: '2 Бага',
    sunrise: '07:42',
    sunset: '17:05',
    pressureHpa: 1026,
    visibilityKm: 11.2,
    advice: 'Хөндийн салхины урсгал сайтай тул агаарын чанар харьцангуй цэвэр байна.',
    mapX: 29,
    mapY: 73,
    lat: 47.885,
    lon: 106.825,
    elevationM: 1305,
    hourly: buildHourly(-9, -17, -4, pm25ToUsAqi(26.8), 20, 39, 'Салхитай, цэлмэг', 'sunny'),
    weekly: buildWeekly(-17, -4, pm25ToUsAqi(26.8)),
  },
  {
    id: 'sharkhad',
    name: 'Шархад',
    country: 'Монгол',
    category: 'district',
    districtNote: 'Баянзүрх дүүрэг · Зүүн хойд',
    defaultTheme: 'cloudy',
    tempC: -11,
    feelsLikeC: -17,
    highC: -6,
    lowC: -19,
    cond: 'Утаатай, хүйтэн',
    aqi: pm25ToUsAqi(112.0),
    pm25: 112.0,
    pm10: 152.5,
    no2: 42,
    o3: 15,
    windKmh: 8,
    windDir: 'Зүүн',
    humid: 50,
    uv: '1 Бага',
    sunrise: '07:41',
    sunset: '17:02',
    pressureHpa: 1029,
    visibilityKm: 2.8,
    advice: 'Гадаа гарахдаа N95 шүүлтүүртэй маск заавал зүүгээрэй.',
    mapX: 74,
    mapY: 29,
    lat: 47.922,
    lon: 107.012,
    elevationM: 1380,
    hourly: buildHourly(-11, -19, -6, pm25ToUsAqi(112.0), 8, 50, 'Утаатай, хүйтэн', 'cloudy'),
    weekly: buildWeekly(-19, -6, pm25ToUsAqi(112.0)),
  },
  {
    id: 'darkhan',
    name: 'Дархан',
    country: 'Монгол',
    category: 'city',
    districtNote: 'Дархан-Уул аймаг · Төв станц',
    defaultTheme: 'snowy',
    tempC: -13,
    feelsLikeC: -19,
    highC: -8,
    lowC: -21,
    cond: 'Бага зэргийн цас',
    aqi: pm25ToUsAqi(12.6),
    pm25: 12.6,
    pm10: 25.0,
    no2: 12,
    o3: 24,
    windKmh: 18,
    windDir: 'Хойд',
    humid: 64,
    uv: '2 Бага',
    sunrise: '07:49',
    sunset: '17:00',
    pressureHpa: 1031,
    visibilityKm: 12.5,
    advice: 'Агаарын чанар хэвийн бөгөөд гадаа ажиллахад тохиромжтой.',
    mapX: 40,
    mapY: 16,
    lat: 49.4867,
    lon: 105.9228,
    elevationM: 707,
    hourly: buildHourly(-13, -21, -8, pm25ToUsAqi(12.6), 18, 64, 'Бага зэргийн цас', 'snowy'),
    weekly: buildWeekly(-21, -8, pm25ToUsAqi(12.6)),
  },
  {
    id: 'erdenet',
    name: 'Эрдэнэт',
    country: 'Монгол',
    category: 'city',
    districtNote: 'Орхон аймаг · Уурхайчин',
    defaultTheme: 'sunny',
    tempC: -12,
    feelsLikeC: -18,
    highC: -7,
    lowC: -19,
    cond: 'Цэлмэг, сэрүүн',
    aqi: pm25ToUsAqi(10.4),
    pm25: 10.4,
    pm10: 21.8,
    no2: 11,
    o3: 27,
    windKmh: 15,
    windDir: 'Баруун хойд',
    humid: 45,
    uv: '2 Бага',
    sunrise: '07:53',
    sunset: '17:06',
    pressureHpa: 1030,
    visibilityKm: 16.0,
    advice: 'Агаар цэвэр байна. Гадаа спортоор хичээллэхэд таатай.',
    mapX: 18,
    mapY: 18,
    lat: 49.0275,
    lon: 104.0447,
    elevationM: 1280,
    hourly: buildHourly(-12, -19, -7, pm25ToUsAqi(10.4), 15, 45, 'Цэлмэг, сэрүүн', 'sunny'),
    weekly: buildWeekly(-19, -7, pm25ToUsAqi(10.4)),
  },
  {
    id: 'hailast',
    name: 'Хайлааст',
    country: 'Монгол',
    category: 'district',
    districtNote: 'Чингэлтэй дүүрэг · Хойд гэр хороолол',
    defaultTheme: 'cloudy',
    tempC: -12,
    feelsLikeC: -18,
    highC: -7,
    lowC: -20,
    cond: 'Утаатай, хүйтэн',
    aqi: pm25ToUsAqi(128.0),
    pm25: 128.0,
    pm10: 174.0,
    no2: 46,
    o3: 13,
    windKmh: 6,
    windDir: 'Хойд',
    humid: 53,
    uv: '1 Бага',
    sunrise: '07:42',
    sunset: '17:02',
    pressureHpa: 1030,
    visibilityKm: 2.2,
    advice: 'Өглөө, оройн цагаар бохирдол ихтэй тул гадаа удаан байхаас зайлсхийж N95 маск зүүнэ үү.',
    mapX: 48,
    mapY: 22,
    lat: 47.9585,
    lon: 106.9065,
    elevationM: 1420,
    hourly: buildHourly(-12, -20, -7, pm25ToUsAqi(128.0), 6, 53, 'Утаатай, хүйтэн', 'cloudy'),
    weekly: buildWeekly(-20, -7, pm25ToUsAqi(128.0)),
  },
  {
    id: 'dambadarjaa',
    name: 'Дамбадаржаа',
    country: 'Монгол',
    category: 'district',
    districtNote: 'Сүхбаатар дүүрэг · Хойд зуслан',
    defaultTheme: 'cloudy',
    tempC: -13,
    feelsLikeC: -19,
    highC: -7,
    lowC: -21,
    cond: 'Хүйтэн, сийрэг манан',
    aqi: pm25ToUsAqi(88.5),
    pm25: 88.5,
    pm10: 122.0,
    no2: 34,
    o3: 16,
    windKmh: 9,
    windDir: 'Хойд',
    humid: 51,
    uv: '1 Бага',
    sunrise: '07:42',
    sunset: '17:01',
    pressureHpa: 1030,
    visibilityKm: 4.0,
    advice: 'Өвлийн өглөө, оройн цагт агаар бохирдох хандлагатай тул хүүхэд, өндөр настныг хамгаална уу.',
    mapX: 55,
    mapY: 16,
    lat: 47.9718,
    lon: 106.9355,
    elevationM: 1405,
    hourly: buildHourly(-13, -21, -7, pm25ToUsAqi(88.5), 9, 51, 'Хүйтэн, сийрэг манан', 'cloudy'),
    weekly: buildWeekly(-21, -7, pm25ToUsAqi(88.5)),
  },
  {
    id: 'nisekh',
    name: 'Нисэх',
    country: 'Монгол',
    category: 'district',
    districtNote: 'Хан-Уул дүүрэг · Баруун өмнөд',
    defaultTheme: 'sunny',
    tempC: -10,
    feelsLikeC: -16,
    highC: -4,
    lowC: -18,
    cond: 'Салхитай, цэлмэг',
    aqi: pm25ToUsAqi(32.0),
    pm25: 32.0,
    pm10: 54.0,
    no2: 20,
    o3: 24,
    windKmh: 19,
    windDir: 'Баруун',
    humid: 38,
    uv: '2 Бага',
    sunrise: '07:42',
    sunset: '17:05',
    pressureHpa: 1027,
    visibilityKm: 10.5,
    advice: 'Баруун салхины нөлөөгөөр агаарын чанар хотын төвөөс илүү цэвэр байна.',
    mapX: 21,
    mapY: 79,
    lat: 47.8639,
    lon: 106.7791,
    elevationM: 1315,
    hourly: buildHourly(-10, -18, -4, pm25ToUsAqi(32.0), 19, 38, 'Салхитай, цэлмэг', 'sunny'),
    weekly: buildWeekly(-18, -4, pm25ToUsAqi(32.0)),
  },
  {
    id: 'bayanburd',
    name: 'Баянбүрд',
    country: 'Монгол',
    category: 'district',
    districtNote: 'Чингэлтэй дүүрэг · Төвийн хойд',
    defaultTheme: 'cloudy',
    tempC: -11,
    feelsLikeC: -16,
    highC: -6,
    lowC: -18,
    cond: 'Бага зэргийн үүлтэй',
    aqi: pm25ToUsAqi(96.0),
    pm25: 96.0,
    pm10: 135.0,
    no2: 40,
    o3: 15,
    windKmh: 8,
    windDir: 'Баруун хойд',
    humid: 48,
    uv: '1 Бага',
    sunrise: '07:42',
    sunset: '17:03',
    pressureHpa: 1028,
    visibilityKm: 3.6,
    advice: 'Замын хөдөлгөөн, утааны нөлөөнөөс сэргийлэн амны хаалт хэрэглэнэ үү.',
    mapX: 47,
    mapY: 38,
    lat: 47.9348,
    lon: 106.9035,
    elevationM: 1345,
    hourly: buildHourly(-11, -18, -6, pm25ToUsAqi(96.0), 8, 48, 'Бага зэргийн үүлтэй', 'cloudy'),
    weekly: buildWeekly(-18, -6, pm25ToUsAqi(96.0)),
  },
  {
    id: 'zuun-ail',
    name: 'Зуун айл',
    country: 'Монгол',
    category: 'district',
    districtNote: 'Сүхбаатар дүүрэг · Барилгын төв',
    defaultTheme: 'cloudy',
    tempC: -11,
    feelsLikeC: -17,
    highC: -6,
    lowC: -18,
    cond: 'Сийрэг манан',
    aqi: pm25ToUsAqi(104.5),
    pm25: 104.5,
    pm10: 146.0,
    no2: 43,
    o3: 14,
    windKmh: 7,
    windDir: 'Баруун хойд',
    humid: 49,
    uv: '1 Бага',
    sunrise: '07:42',
    sunset: '17:02',
    pressureHpa: 1028,
    visibilityKm: 3.1,
    advice: 'Мэдрэг бүлгийн хүмүүс гадаа удаан алхахгүй байхыг зөвлөж байна.',
    mapX: 52,
    mapY: 39,
    lat: 47.9329,
    lon: 106.9214,
    elevationM: 1340,
    hourly: buildHourly(-11, -18, -6, pm25ToUsAqi(104.5), 7, 49, 'Сийрэг манан', 'cloudy'),
    weekly: buildWeekly(-18, -6, pm25ToUsAqi(104.5)),
  },
  {
    id: 'nalaikh',
    name: 'Налайх',
    country: 'Монгол',
    category: 'district',
    districtNote: 'Налайх дүүрэг · Зүүн өмнөд',
    defaultTheme: 'sunny',
    tempC: -13,
    feelsLikeC: -20,
    highC: -7,
    lowC: -21,
    cond: 'Хүйтэн, цэлмэг',
    aqi: pm25ToUsAqi(54.0),
    pm25: 54.0,
    pm10: 82.0,
    no2: 24,
    o3: 21,
    windKmh: 16,
    windDir: 'Баруун',
    humid: 42,
    uv: '2 Бага',
    sunrise: '07:40',
    sunset: '17:02',
    pressureHpa: 1031,
    visibilityKm: 8.5,
    advice: 'Өндөрлөг, салхитай бүс тул дулаан хувцаслахыг зөвлөж байна.',
    mapX: 90,
    mapY: 85,
    lat: 47.7445,
    lon: 107.2652,
    elevationM: 1430,
    hourly: buildHourly(-13, -21, -7, pm25ToUsAqi(54.0), 16, 42, 'Хүйтэн, цэлмэг', 'sunny'),
    weekly: buildWeekly(-21, -7, pm25ToUsAqi(54.0)),
  },
  {
    id: 'gachuurt',
    name: 'Гачуурт',
    country: 'Монгол',
    category: 'district',
    districtNote: 'Баянзүрх дүүрэг · Зүүн зах',
    defaultTheme: 'sunny',
    tempC: -13,
    feelsLikeC: -19,
    highC: -6,
    lowC: -22,
    cond: 'Цэлмэг, хүйтэн',
    aqi: pm25ToUsAqi(28.5),
    pm25: 28.5,
    pm10: 46.0,
    no2: 14,
    o3: 25,
    windKmh: 11,
    windDir: 'Зүүн хойд',
    humid: 44,
    uv: '2 Бага',
    sunrise: '07:40',
    sunset: '17:01',
    pressureHpa: 1030,
    visibilityKm: 13.0,
    advice: 'Туулын эхний агаар цэвэр тул алхаж, агаарлахад тохиромжтой.',
    mapX: 88,
    mapY: 42,
    lat: 47.9165,
    lon: 107.1755,
    elevationM: 1390,
    hourly: buildHourly(-13, -22, -6, pm25ToUsAqi(28.5), 11, 44, 'Цэлмэг, хүйтэн', 'sunny'),
    weekly: buildWeekly(-22, -6, pm25ToUsAqi(28.5)),
  },
  {
    id: 'takhilt',
    name: 'Тахилт',
    country: 'Монгол',
    category: 'district',
    districtNote: 'Сонгинохайрхан дүүрэг · Баруун зах',
    defaultTheme: 'cloudy',
    tempC: -11,
    feelsLikeC: -17,
    highC: -5,
    lowC: -19,
    cond: 'Салхитай, сийрэг утаа',
    aqi: pm25ToUsAqi(72.0),
    pm25: 72.0,
    pm10: 105.0,
    no2: 28,
    o3: 18,
    windKmh: 14,
    windDir: 'Баруун',
    humid: 44,
    uv: '1 Бага',
    sunrise: '07:43',
    sunset: '17:04',
    pressureHpa: 1028,
    visibilityKm: 5.2,
    advice: 'Тоосонцор болон утаа мэдрэгдэх үед маск зүүх нь зүйтэй.',
    mapX: 12,
    mapY: 36,
    lat: 47.9435,
    lon: 106.742,
    elevationM: 1365,
    hourly: buildHourly(-11, -19, -5, pm25ToUsAqi(72.0), 14, 44, 'Салхитай, сийрэг утаа', 'cloudy'),
    weekly: buildWeekly(-19, -5, pm25ToUsAqi(72.0)),
  },
  {
    id: 'choibalsan',
    name: 'Чойбалсан',
    country: 'Монгол',
    category: 'city',
    districtNote: 'Дорнод аймаг · Зүүн бүс',
    defaultTheme: 'sunny',
    tempC: -14,
    feelsLikeC: -22,
    highC: -9,
    lowC: -23,
    cond: 'Цэлмэг, салхитай',
    aqi: pm25ToUsAqi(11.2),
    pm25: 11.2,
    pm10: 26.0,
    no2: 10,
    o3: 28,
    windKmh: 22,
    windDir: 'Баруун хойд',
    humid: 46,
    uv: '2 Бага',
    sunrise: '07:13',
    sunset: '16:33',
    pressureHpa: 1033,
    visibilityKm: 15.0,
    advice: 'Агаарын чанар сайн. Салхи хүчтэй тул дулаан хувцаслана уу.',
    mapX: 86,
    mapY: 42,
    lat: 48.0726,
    lon: 114.5326,
    elevationM: 747,
    hourly: buildHourly(-14, -23, -9, pm25ToUsAqi(11.2), 22, 46, 'Цэлмэг, салхитай', 'sunny'),
    weekly: buildWeekly(-23, -9, pm25ToUsAqi(11.2)),
  },
  {
    id: 'dalanzadgad',
    name: 'Даланзадгад',
    country: 'Монгол',
    category: 'city',
    districtNote: 'Өмнөговь аймаг · Говийн бүс',
    defaultTheme: 'sunny',
    tempC: -6,
    feelsLikeC: -12,
    highC: 1,
    lowC: -13,
    cond: 'Нарлаг, хуурай',
    aqi: pm25ToUsAqi(14.8),
    pm25: 14.8,
    pm10: 42.0,
    no2: 9,
    o3: 30,
    windKmh: 20,
    windDir: 'Баруун',
    humid: 28,
    uv: '3 Дунд',
    sunrise: '07:45',
    sunset: '17:22',
    pressureHpa: 1025,
    visibilityKm: 14.0,
    advice: 'Агаар цэвэр боловч хуурай салхитай тул чийгшүүлэгч хэрэглэхийг зөвлөж байна.',
    mapX: 46,
    mapY: 82,
    lat: 43.5708,
    lon: 104.425,
    elevationM: 1470,
    hourly: buildHourly(-6, -13, 1, pm25ToUsAqi(14.8), 20, 28, 'Нарлаг, хуурай', 'sunny'),
    weekly: buildWeekly(-13, 1, pm25ToUsAqi(14.8)),
  },
  {
    id: 'muren',
    name: 'Мөрөн',
    country: 'Монгол',
    category: 'city',
    districtNote: 'Хөвсгөл аймаг · Хойд бүс',
    defaultTheme: 'snowy',
    tempC: -17,
    feelsLikeC: -23,
    highC: -11,
    lowC: -25,
    cond: 'Хүйтэн, бага зэргийн цас',
    aqi: pm25ToUsAqi(16.5),
    pm25: 16.5,
    pm10: 29.0,
    no2: 11,
    o3: 24,
    windKmh: 10,
    windDir: 'Хойд',
    humid: 62,
    uv: '1 Бага',
    sunrise: '08:11',
    sunset: '17:19',
    pressureHpa: 1034,
    visibilityKm: 11.5,
    advice: 'Хүйтэн цаг агаартай тул дулаан хувцаслаж явна уу. Агаар цэвэр байна.',
    mapX: 30,
    mapY: 22,
    lat: 49.6342,
    lon: 100.1625,
    elevationM: 1283,
    hourly: buildHourly(-17, -25, -11, pm25ToUsAqi(16.5), 10, 62, 'Хүйтэн, бага зэргийн цас', 'snowy'),
    weekly: buildWeekly(-25, -11, pm25ToUsAqi(16.5)),
  },
];

export interface GearProduct {
  id: string;
  name: string;
  subtitle: string;
  category: 'purifier' | 'mask' | 'monitor' | 'humidifier';
  categoryLabel: string;
  priceMnt: number;
  rating: string;
  recommendedAqiMin: number;
  specs: string[];
  description: string;
  imageKey: 'purifier' | 'mask' | 'monitor' | 'humidifier' | 'filter' | 'scarf';
}

export const GEAR_PRODUCTS: GearProduct[] = [
  {
    id: 'hepa-pro-h13',
    name: 'Aetheris H13 HEPA Цэвэршүүлэгч',
    subtitle: '65 м² хүртэлх өрөөний PM2.5 шүүлтүүр',
    category: 'purifier',
    categoryLabel: 'Агаар цэвэршүүлэгч',
    priceMnt: 689000,
    rating: '4.9',
    recommendedAqiMin: 100,
    specs: ['CADR 480 м³/ц', '99.97% PM0.3 шүүлт', '24 дБ шөнийн горим'],
    description: 'Улаанбаатарын өвлийн өтгөн утаа, нарийн ширхэгт PM2.5 тоосонцор болон эвгүй үнэрийг 3 давхар идэвхжүүлсэн нүүрсэн шүүлтүүрээр цэвэрлэнэ.',
    imageKey: 'purifier',
  },
  {
    id: 'kn95-urban-pack',
    name: 'AeroShield KN95 Хавхлагатай Маск (10 ш)',
    subtitle: 'Хүйтэнд цантдаггүй эргономик амны хаалт',
    category: 'mask',
    categoryLabel: 'Амны хаалт',
    priceMnt: 38000,
    rating: '4.8',
    recommendedAqiMin: 120,
    specs: ['95% шүүлт', 'Хүйтний эсрэг хавхлага', '5 давхар электростатик'],
    description: '-25°C хүртэлх хүйтэнд дотор тал нь чийгтэж хөлдөхгүй, нүүрний хэлбэрт нягт таарах зөөлөн хамар баригчтай.',
    imageKey: 'mask',
  },
  {
    id: 'laser-pm-pocket',
    name: 'Aeroply PM2.5 Лазер Мэдрэгч',
    subtitle: 'Гэрийн болон гадаах агаарын чанар хэмжигч',
    category: 'monitor',
    categoryLabel: 'Хэмжигч',
    priceMnt: 245000,
    rating: '4.9',
    recommendedAqiMin: 50,
    specs: ['PM2.5 / PM10 / CO₂', 'OLED дэлгэц', '18 цаг батерей'],
    description: 'Тасалгааны болон ажлын орчны агаарын бохирдлыг бодит хугацаанд лазераар хэмжиж, агаар шүүгчээ зөв цагт ажиллуулахад тусална.',
    imageKey: 'monitor',
  },
  {
    id: 'aether-mist-4l',
    name: 'Aether Mist 4L Хэт Авиан Чийгшүүлэгч',
    subtitle: 'Өвлийн хуурай агаарыг 45-55% чийгшүүлнэ',
    category: 'humidifier',
    categoryLabel: 'Чийгшүүлэгч',
    priceMnt: 295000,
    rating: '4.7',
    recommendedAqiMin: 0,
    specs: ['4 литр сав', 'Ухаалаг гигрометр', '32 цаг тасралтгүй'],
    description: 'Төвлөрсөн халаалтын улиралд гэрийн чийгшлийг тогтворжуулж амьсгалын замыг хуурайшилтаас хамгаална.',
    imageKey: 'humidifier',
  },
  {
    id: 'hepa-carbon-refill',
    name: 'H13 + Идэвхжүүлсэн Нүүрсэн Запас Шүүлтүүр',
    subtitle: '6 сарын нөөц цэвэрлэгээний картридж',
    category: 'purifier',
    categoryLabel: 'Агаар цэвэршүүлэгч',
    priceMnt: 125000,
    rating: '4.8',
    recommendedAqiMin: 100,
    specs: ['360° цилиндр шүүлт', 'VOC ба SO₂ шингээгч', '6–8 сар ашиглана'],
    description: 'Нүүрсний утааны хийн нэгдэл (SO₂, NO₂) болон PM2.5 тоосонцрыг давхар барих зориулалттай оригинал шүүлтүүр.',
    imageKey: 'filter',
  },
  {
    id: 'thermal-filter-gaiter',
    name: 'Өвлийн Дулаан Шүүлтүүрт Хүзүүвч',
    subtitle: 'Салхи нэвтэрдэггүй флис + сольдог PM2.5 шүүлтүүр',
    category: 'mask',
    categoryLabel: 'Амны хаалт',
    priceMnt: 54000,
    rating: '4.6',
    recommendedAqiMin: 80,
    specs: ['Мерино доторлогоо', '3 ш PM2.5 шүүлтүүр дагалдана', 'Угааж болно'],
    description: 'Хүйтэн жавартай өдрүүдэд нүүр, хоолойг дулаан байлгаж тоос утаанаас давхар хамгаалах өдөр тутмын хэрэгсэл.',
    imageKey: 'scarf',
  },
];

export function formatTemp(tempC: number, unit: TempUnit): string {
  const val = unit === 'C' ? Math.round(tempC) : Math.round((tempC * 9) / 5 + 32);
  return `${val}°`;
}

export function formatWind(windKmh: number, unit: WindUnit): string {
  if (unit === 'ms') {
    return `${(windKmh / 3.6).toFixed(1)} м/с`;
  }
  return `${Math.round(windKmh)} км/ц`;
}

export function formatPriceMnt(amount: number): string {
  return `${amount.toLocaleString('en-US').replace(/,/g, "'")} ₮`;
}

export function getAqiMeta(aqi: number): {
  level: string;
  shortStatus: string;
  rangeLabel: string;
  simpleSummary: string;
  textClass: string;
  badgeBgClass: string;
  badgeTextClass: string;
  dotClass: string;
  markerPercent: number;
} {
  const markerPercent = Math.min(96, Math.max(4, Math.round((aqi / 300) * 100)));
  if (aqi <= 50) {
    return {
      level: 'Сайн',
      shortStatus: 'Цэвэр',
      rangeLabel: '0–50',
      simpleSummary: 'Цэвэр агаар — гадаа чөлөөтэй, цонхоо нээж болно.',
      textClass: 'text-success',
      badgeBgClass: 'bg-success',
      badgeTextClass: 'text-on-success',
      dotClass: 'bg-success',
      markerPercent,
    };
  }
  if (aqi <= 100) {
    return {
      level: 'Дунд зэрэг',
      shortStatus: 'Хэвийн',
      rangeLabel: '51–100',
      simpleSummary: 'Хэвийн — ихэнх хүнд аюулгүй.',
      textClass: 'text-rainy-accent',
      badgeBgClass: 'bg-rainy-accent',
      badgeTextClass: 'text-on-success',
      dotClass: 'bg-rainy-accent',
      markerPercent,
    };
  }
  if (aqi <= 150) {
    return {
      level: 'Мэдрэг бүлэгт муу',
      shortStatus: 'Бохирдолтой',
      rangeLabel: '101–150',
      simpleSummary: 'Хүүхэд, ахмад хүн гадаа бүү удаа.',
      textClass: 'text-warning',
      badgeBgClass: 'bg-warning',
      badgeTextClass: 'text-on-warning',
      dotClass: 'bg-warning',
      markerPercent,
    };
  }
  if (aqi <= 200) {
    return {
      level: 'Муу',
      shortStatus: 'Муу',
      rangeLabel: '151–200',
      simpleSummary: 'Гарахдаа KN95 маск зүү.',
      textClass: 'text-danger',
      badgeBgClass: 'bg-danger',
      badgeTextClass: 'text-on-danger',
      dotClass: 'bg-danger',
      markerPercent,
    };
  }
  if (aqi <= 300) {
    return {
      level: 'Маш муу',
      shortStatus: 'Маш муу',
      rangeLabel: '201–300',
      simpleSummary: 'N95 маск зүү, цонхоо хаа.',
      textClass: 'text-purple-400',
      badgeBgClass: 'bg-purple-600',
      badgeTextClass: 'text-white',
      dotClass: 'bg-purple-500',
      markerPercent,
    };
  }
  return {
    level: 'Аюултай',
    shortStatus: 'Аюултай',
    rangeLabel: '301+',
    simpleSummary: 'Гэртээ бай, гадаа бүү гар.',
    textClass: 'text-rose-400',
    badgeBgClass: 'bg-rose-900',
    badgeTextClass: 'text-white',
    dotClass: 'bg-rose-700',
    markerPercent,
  };
}

export function getAqiAdLevel(aqi: number): string {
  if (aqi <= 50) return 'Сайн';
  if (aqi <= 100) return 'Дунд зэрэг';
  if (aqi <= 150) return 'Мэдрэг бүлэгт муу';
  if (aqi <= 200) return 'Муу';
  if (aqi <= 300) return 'Маш муу';
  return 'Аюултай';
}

