import crypto from 'crypto';
import type { NextRequest } from 'next/server';

export type PushNotificationType = 'air_quality' | 'weather' | 'daily' | 'test';

export interface PushPreferences {
  airQualityEnabled: boolean;
  weatherEnabled: boolean;
  dailyEnabled: boolean;
  aqiThreshold: number;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  type: PushNotificationType;
  tag: string;
  icon: string;
  badge: string;
  renotify: boolean;
  timestamp: number;
}

export interface StoredSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  air_quality_enabled: boolean;
  weather_enabled: boolean;
  daily_enabled: boolean;
  aqi_threshold: number;
  user_agent: string | null;
  platform: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export class PushError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = 'PUSH_ERROR') {
    super(message);
    this.name = 'PushError';
    this.status = status;
    this.code = code;
  }
}

export const DEFAULT_DEDUPE_WINDOWS_MINUTES: Record<
  PushNotificationType,
  number
> = {
  air_quality: 360, // 6 hours
  weather: 180, // 3 hours
  daily: 1200, // 20 hours
  test: 0,
};

const KNOWN_PUSH_HOST_SUFFIXES = [
  '.push.services.mozilla.com',
  '.notify.windows.com',
  '.push.apple.com',
  '.googleapis.com',
];

const EXACT_PUSH_HOSTS = new Set([
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
]);

export function isValidVapidPublicKey(raw: string | null | undefined): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || !/^[A-Za-z0-9\-_]+={0,2}$/.test(trimmed)) {
    return false;
  }
  try {
    const padding = '='.repeat((4 - (trimmed.length % 4)) % 4);
    const base64 = (trimmed + padding).replace(/-/g, '+').replace(/_/g, '/');
    const decoded = Buffer.from(base64, 'base64');
    // Standard VAPID P-256 uncompressed public key is 65 bytes starting with 0x04
    return decoded.length === 65 && decoded[0] === 0x04;
  } catch {
    return false;
  }
}

export function getPublicVapidKey(): string | null {
  const key = (
    process.env.VAPID_PUBLIC_KEY ||
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
    ''
  ).trim();
  return key || null;
}

export function getVapidDiagnostics(): {
  hasPublicKey: boolean;
  publicKeyValid: boolean;
  hasPrivateKey: boolean;
  hasValidSubject: boolean;
  vapidConfigured: boolean;
  subject: string;
  missingEnv: string[];
} {
  const publicKey = getPublicVapidKey();
  const hasPublicKey = Boolean(publicKey);
  const publicKeyValid = hasPublicKey && isValidVapidPublicKey(publicKey);
  const hasPrivateKey = Boolean((process.env.VAPID_PRIVATE_KEY || '').trim());
  const rawSubject = (process.env.VAPID_SUBJECT || '').trim();
  const hasValidSubject =
    rawSubject.startsWith('mailto:') || rawSubject.startsWith('https://');
  const subject = hasValidSubject
    ? rawSubject
    : 'mailto:alerts@araap-ub.vercel.app';

  const missingEnv: string[] = [];
  if (!hasPublicKey) missingEnv.push('VAPID_PUBLIC_KEY');
  if (!hasPrivateKey) missingEnv.push('VAPID_PRIVATE_KEY');
  if (!rawSubject) missingEnv.push('VAPID_SUBJECT');

  return {
    hasPublicKey,
    publicKeyValid,
    hasPrivateKey,
    hasValidSubject,
    vapidConfigured: publicKeyValid && hasPrivateKey,
    subject,
    missingEnv,
  };
}

export function getVapidConfig(): {
  publicKey: string;
  privateKey: string;
  subject: string;
} | null {
  const publicKey = getPublicVapidKey();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  if (!publicKey || !isValidVapidPublicKey(publicKey) || !privateKey) {
    return null;
  }

  const rawSubject = (process.env.VAPID_SUBJECT || '').trim();
  const subject =
    rawSubject.startsWith('mailto:') || rawSubject.startsWith('https://')
      ? rawSubject
      : 'mailto:alerts@araap-ub.vercel.app';

  return { publicKey, privateKey, subject };
}

export function getSupabaseConfig(): {
  url: string;
  serviceRoleKey: string;
} | null {
  const rawUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!rawUrl || !serviceRoleKey) {
    return null;
  }

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost') {
      return null;
    }
    return { url: parsed.origin, serviceRoleKey };
  } catch {
    return null;
  }
}

export function getPushAdminSecret(): string | null {
  const secret = (
    process.env.PUSH_ADMIN_SECRET ||
    process.env.ALERT_SECRET ||
    ''
  ).trim();
  return secret || null;
}

export function hashEndpoint(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint, 'utf8').digest('hex');
}

export function timingSafeCompare(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0].trim();
    if (first && first.length <= 64) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp && realIp.length <= 64) return realIp;
  return 'unknown';
}

function isIpLiteral(hostname: string): boolean {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
  if (hostname.includes(':')) return true;
  return false;
}

export function isValidPushEndpoint(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const endpoint = raw.trim();
  if (!endpoint || endpoint.length > 2000) return false;

  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname === 'localhost' || isIpLiteral(hostname)) {
    return false;
  }

  if (EXACT_PUSH_HOSTS.has(hostname)) return true;
  return KNOWN_PUSH_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix));
}

export function isValidPushKey(raw: unknown, minLen: number, maxLen: number): raw is string {
  if (typeof raw !== 'string') return false;
  const value = raw.trim();
  if (value.length < minLen || value.length > maxLen) return false;
  return /^[A-Za-z0-9\-_+/=]+$/.test(value);
}

export function sanitizeText(raw: unknown, maxLength: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeNotificationUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '/';
  const value = raw.trim();
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return '/';
  }
  if (/[\u0000-\u001F\u007F]/.test(value)) return '/';
  return value.slice(0, 200);
}

export function sanitizeAqiThreshold(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 151;
  return Math.max(50, Math.min(300, Math.round(num)));
}

export function parseNotificationType(raw: unknown): PushNotificationType | null {
  if (
    raw === 'air_quality' ||
    raw === 'weather' ||
    raw === 'daily' ||
    raw === 'test'
  ) {
    return raw;
  }
  return null;
}

export function getUlaanbaatarDateKey(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ulaanbaatar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value || '0000';
  const m = parts.find((p) => p.type === 'month')?.value || '00';
  const d = parts.find((p) => p.type === 'day')?.value || '00';
  return `${y}-${m}-${d}`;
}

export function getAqiCategoryMn(aqi: number): {
  category: string;
  advice: string;
} {
  if (aqi >= 301) {
    return {
      category: 'Аюултай',
      advice: 'Гадаа бүү гар, цонхоо хааж агаар цэвэршүүлэгч ажиллуулаарай.',
    };
  }
  if (aqi >= 201) {
    return {
      category: 'Маш муу',
      advice: 'N95 маск зүүж, гадаа удаан байхаас зайлсхийгээрэй.',
    };
  }
  if (aqi >= 151) {
    return {
      category: 'Муу',
      advice: 'Гарахдаа KN95/N95 маск зүүж, хүүхэд ахмад настныг хамгаалаарай.',
    };
  }
  if (aqi >= 101) {
    return {
      category: 'Мэдрэмтгий бүлэгт муу',
      advice: 'Эмзэг бүлгийн иргэд гадаа гарах хугацаагаа багасгаарай.',
    };
  }
  if (aqi >= 51) {
    return {
      category: 'Дунд зэрэг',
      advice: 'Ердийн үед аюулгүй, мэдрэмтгий хүмүүс анхаараарай.',
    };
  }
  return {
    category: 'Сайн',
    advice: 'Агаарын чанар сайн байна.',
  };
}

export function buildPushPayload(input: {
  type: PushNotificationType;
  title: string;
  body: string;
  url?: string;
  tag?: string;
}): PushPayload {
  return {
    title: sanitizeText(input.title, 100) || 'ARAAP UB мэдэгдэл',
    body: sanitizeText(input.body, 280),
    url: sanitizeNotificationUrl(input.url),
    type: input.type,
    tag: sanitizeText(input.tag || `araap-${input.type}`, 64) || `araap-${input.type}`,
    icon: '/icon-512.png',
    badge: '/icon-192.png',
    renotify: input.type === 'air_quality' || input.type === 'weather',
    timestamp: Date.now(),
  };
}

export function buildAirQualityPayload(aqi: number, location = 'Улаанбаатар'): PushPayload {
  const safeAqi = Math.max(0, Math.round(aqi));
  const { category, advice } = getAqiCategoryMn(safeAqi);
  return buildPushPayload({
    type: 'air_quality',
    title: `Агаарын чанарын сэрэмжлүүлэг: ${category}`,
    body: `${sanitizeText(location, 40)} — AQI ${safeAqi} (${category}). ${advice}`,
    url: '/',
    tag: `araap-aqi-${category}`,
  });
}

export function buildWeatherAlertPayload(input: {
  kind: 'rain' | 'snow' | 'wind' | 'temp_change';
  summary: string;
  location?: string;
}): PushPayload {
  const titles: Record<typeof input.kind, string> = {
    rain: 'Борооны анхааруулга',
    snow: 'Цасны анхааруулга',
    wind: 'Хүчтэй салхины сэрэмжлүүлэг',
    temp_change: 'Температурын огцом өөрчлөлт',
  };
  const prefix = input.location ? `${sanitizeText(input.location, 40)}: ` : '';
  return buildPushPayload({
    type: 'weather',
    title: titles[input.kind],
    body: `${prefix}${sanitizeText(input.summary, 220)}`,
    url: '/',
    tag: `araap-weather-${input.kind}`,
  });
}

export function buildDailySummaryPayload(input: {
  temperatureC: number;
  condition: string;
  aqi?: number | null;
  location?: string;
}): PushPayload {
  const temp = Math.round(input.temperatureC);
  const place = sanitizeText(input.location || 'Улаанбаатар', 40);
  const cond = sanitizeText(input.condition || 'Тодорхойгүй', 60);
  const aqiText =
    typeof input.aqi === 'number' && Number.isFinite(input.aqi)
      ? ` AQI ${Math.round(input.aqi)} (${getAqiCategoryMn(input.aqi).category}).`
      : '';
  return buildPushPayload({
    type: 'daily',
    title: `Өглөөний мэнд — ${place} ${temp > 0 ? '+' : ''}${temp}°C`,
    body: `Өнөөдөр ${cond}.${aqiText}`,
    url: '/',
    tag: `araap-daily-${getUlaanbaatarDateKey()}`,
  });
}

export function buildTestPayload(): PushPayload {
  return buildPushPayload({
    type: 'test',
    title: 'ARAAP UB — Туршилтын мэдэгдэл',
    body: 'Таны төхөөрөмжид Push мэдэгдэл амжилттай холбогдлоо.',
    url: '/',
    tag: `araap-test-${Date.now()}`,
  });
}
