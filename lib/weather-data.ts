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
  elevationM: number;
  hourly: HourlyPoint[];
  weekly: DailyForecastItem[];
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
    aqi: 142,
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
    aqi: 34,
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
    aqi: 68,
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
    aqi: 28,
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
    aqi: 176,
    aqiShortStatus: 'Муу',
    aqiLevel: 'Эрүүл мэндэд муу',
    pm25: 104.5,
    pm10: 142.0,
    no2: 41,
    o3: 12,
    uv: '0 Байхгүй',
    sunrise: '07:42',
    advice: 'Шөнийн цагаар утаа ихсэж байна. Цонхоо хаалттай байлгана уу.',
  },
};

function buildHourly(baseTemp: number, baseAqi: number, baseWind: number, theme: WeatherThemeKey): HourlyPoint[] {
  const offsets = [
    { time: 'Одоо', dt: 0, daqi: 0, dw: 0, h: 42, p: 5, cond: 'Цэлмэг' },
    { time: '20:00', dt: -2, daqi: 12, dw: -2, h: 46, p: 5, cond: 'Цэлмэг' },
    { time: '22:00', dt: -4, daqi: 24, dw: -4, h: 51, p: 10, cond: 'Хүйтэрнэ' },
    { time: '00:00', dt: -6, daqi: 26, dw: -5, h: 55, p: 10, cond: 'Утаа өтгөрнө' },
    { time: '02:00', dt: -8, daqi: 18, dw: -6, h: 58, p: 10, cond: 'Жавартай' },
    { time: '04:00', dt: -7, daqi: 10, dw: -4, h: 56, p: 15, cond: 'Үүлшинэ' },
    { time: '06:00', dt: -6, daqi: 4, dw: -2, h: 52, p: 15, cond: 'Манан сийрэнэ' },
    { time: '08:00', dt: -5, daqi: -6, dw: 1, h: 48, p: 10, cond: 'Нар мандана' },
    { time: '10:00', dt: -1, daqi: -18, dw: 3, h: 44, p: 5, cond: 'Нартай' },
    { time: '12:00', dt: 2, daqi: -28, dw: 5, h: 38, p: 0, cond: 'Цэлмэг' },
    { time: '14:00', dt: 4, daqi: -32, dw: 6, h: 35, p: 0, cond: 'Тогтуун нар' },
    { time: '16:00', dt: 2, daqi: -20, dw: 4, h: 39, p: 5, cond: 'Бага зэргийн үүл' },
  ];

  const dirs = ['БХ', 'БХ', 'Б', 'Б', 'ЗХ', 'ЗХ', 'Х', 'БХ', 'Б', 'БХ', 'БХ', 'Б'];

  return offsets.map((o, idx) => {
    const aqi = Math.max(18, Math.round(baseAqi + o.daqi));
    return {
      time: o.time,
      tempC: baseTemp + o.dt,
      aqi,
      pm25: Number((aqi * 0.38).toFixed(1)),
      windKmh: Math.max(4, baseWind + o.dw),
      windDir: dirs[idx],
      humid: o.h,
      precipPct: o.p,
      condition: o.cond,
      theme: idx >= 2 && idx <= 6 ? 'night' : theme,
    };
  });
}

function buildWeekly(baseLow: number, baseHigh: number, baseAqi: number): DailyForecastItem[] {
  return [
    {
      day: 'Өнөөдөр',
      dateLabel: '12/05',
      aqi: baseAqi,
      lowC: baseLow,
      highC: baseHigh,
      condition: 'Цэлмэг, хүйтэн',
      theme: 'sunny',
      windKmh: 14,
      precipPct: 5,
      humid: 42,
      uv: '2 Бага',
      sunrise: '07:42',
      sunset: '17:04',
      barWidthClass: 'w-4/5',
      summary: 'Өглөө оройдоо утаа тогтож, үдээс хойш баруун хойд салхиар сийрнэ.',
    },
    {
      day: 'Ням',
      dateLabel: '12/06',
      aqi: Math.max(25, baseAqi - 47),
      lowC: baseLow - 2,
      highC: baseHigh - 2,
      condition: 'Үүлэрхэг, салхитай',
      theme: 'cloudy',
      windKmh: 19,
      precipPct: 15,
      humid: 49,
      uv: '1 Бага',
      sunrise: '07:43',
      sunset: '17:04',
      barWidthClass: 'w-3/4',
      summary: 'Салхины хурд нэмэгдэж агаарын бохирдол мэдэгдэхүйц буурна.',
    },
    {
      day: 'Даваа',
      dateLabel: '12/07',
      aqi: Math.max(22, Math.round(baseAqi * 0.34)),
      lowC: baseLow - 3,
      highC: baseHigh - 5,
      condition: 'Ялимгүй цас орно',
      theme: 'snowy',
      windKmh: 24,
      precipPct: 65,
      humid: 72,
      uv: '1 Бага',
      sunrise: '07:44',
      sunset: '17:03',
      barWidthClass: 'w-2/3',
      summary: 'Хөнгөн цас болон цэвэр агаарын урсгал орж ирснээр агаар маш цэвэр болно.',
    },
    {
      day: 'Мягмар',
      dateLabel: '12/08',
      aqi: Math.max(35, baseAqi - 14),
      lowC: baseLow + 1,
      highC: baseHigh + 1,
      condition: 'Цэлмэг, нартай',
      theme: 'sunny',
      windKmh: 11,
      precipPct: 5,
      humid: 44,
      uv: '2 Бага',
      sunrise: '07:45',
      sunset: '17:03',
      barWidthClass: 'w-4/5',
      summary: 'Тогтуун нартай өдөр. Өглөөдөө хөндийгөөр утаа хуримтлагдана.',
    },
    {
      day: 'Лхагва',
      dateLabel: '12/09',
      aqi: Math.max(28, baseAqi - 58),
      lowC: baseLow + 2,
      highC: baseHigh + 2,
      condition: 'Солигдмол үүлтэй',
      theme: 'cloudy',
      windKmh: 16,
      precipPct: 10,
      humid: 46,
      uv: '2 Бага',
      sunrise: '07:46',
      sunset: '17:03',
      barWidthClass: 'w-4/5',
      summary: 'Дулаарч, салхи тогтвортой үлээх тул агаар дунд зэрэг байна.',
    },
    {
      day: 'Пүрэв',
      dateLabel: '12/10',
      aqi: Math.max(30, baseAqi - 25),
      lowC: baseLow,
      highC: baseHigh,
      condition: 'Цэлмэг',
      theme: 'sunny',
      windKmh: 12,
      precipPct: 0,
      humid: 40,
      uv: '2 Бага',
      sunrise: '07:47',
      sunset: '17:03',
      barWidthClass: 'w-3/4',
      summary: 'Шөнөдөө хүйтэрч, өдөртөө цэлмэг тогтуун байна.',
    },
    {
      day: 'Баасан',
      dateLabel: '12/11',
      aqi: Math.max(20, Math.round(baseAqi * 0.45)),
      lowC: baseLow - 1,
      highC: baseHigh - 2,
      condition: 'Цас, жихүүн салхи',
      theme: 'snowy',
      windKmh: 26,
      precipPct: 50,
      humid: 68,
      uv: '1 Бага',
      sunrise: '07:48',
      sunset: '17:03',
      barWidthClass: 'w-2/3',
      summary: 'Үдээс хойш цас орж агаар цэвэршинэ.',
    },
  ];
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
    aqi: 142,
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
    elevationM: 1350,
    hourly: buildHourly(-8, 142, 14, 'sunny'),
    weekly: buildWeekly(-16, -4, 142),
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
    aqi: 198,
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
    elevationM: 1410,
    hourly: buildHourly(-10, 198, 7, 'cloudy'),
    weekly: buildWeekly(-19, -6, 198),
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
    aqi: 64,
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
    elevationM: 1445,
    hourly: buildHourly(-9, 64, 16, 'sunny'),
    weekly: buildWeekly(-17, -5, 64),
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
    aqi: 174,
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
    elevationM: 1320,
    hourly: buildHourly(-11, 174, 9, 'cloudy'),
    weekly: buildWeekly(-20, -6, 174),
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
    aqi: 158,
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
    elevationM: 1335,
    hourly: buildHourly(-10, 158, 11, 'cloudy'),
    weekly: buildWeekly(-18, -5, 158),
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
    aqi: 82,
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
    elevationM: 1305,
    hourly: buildHourly(-9, 82, 20, 'sunny'),
    weekly: buildWeekly(-17, -4, 82),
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
    aqi: 184,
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
    elevationM: 1380,
    hourly: buildHourly(-11, 184, 8, 'cloudy'),
    weekly: buildWeekly(-19, -6, 184),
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
    aqi: 52,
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
    elevationM: 707,
    hourly: buildHourly(-13, 52, 18, 'snowy'),
    weekly: buildWeekly(-21, -8, 52),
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
    aqi: 44,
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
    elevationM: 1280,
    hourly: buildHourly(-12, 44, 15, 'sunny'),
    weekly: buildWeekly(-19, -7, 44),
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
      textClass: 'text-warning',
      badgeBgClass: 'bg-warning',
      badgeTextClass: 'text-on-warning',
      dotClass: 'bg-warning',
      markerPercent,
    };
  }
  return {
    level: 'Эрүүл мэндэд муу',
    shortStatus: 'Муу',
    textClass: 'text-danger',
    badgeBgClass: 'bg-danger',
    badgeTextClass: 'text-on-danger',
    dotClass: 'bg-danger',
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

