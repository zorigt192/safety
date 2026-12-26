import {
  PushError,
  PushNotificationType,
  PushPreferences,
  StoredSubscription,
  getSupabaseConfig,
  hashEndpoint,
  sanitizeText,
} from '@/lib/push/config';

const REQUEST_TIMEOUT_MS = 10_000;

interface MemoryRateBucket {
  windowStart: number;
  count: number;
}

const memoryRateBuckets = new Map<string, MemoryRateBucket>();

function requireSupabase() {
  const config = getSupabaseConfig();
  if (!config) {
    throw new PushError(
      'Supabase тохируулаагүй байна. Vercel орчны хувьсагчид SUPABASE_URL болон SUPABASE_SERVICE_ROLE_KEY нэмнэ үү.',
      503,
      'SUPABASE_NOT_CONFIGURED'
    );
  }
  return config;
}

async function supabaseRequest<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const { url, serviceRoleKey } = requireSupabase();
  const headers = new Headers(init.headers);
  headers.set('apikey', serviceRoleKey);
  headers.set('Authorization', `Bearer ${serviceRoleKey}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${url}${path}`, {
    ...init,
    headers,
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error('Supabase REST error:', res.status, errText.slice(0, 200));
    if (res.status === 401 || res.status === 403) {
      throw new PushError(
        'Supabase баталгаажуулалт амжилтгүй боллоо. SUPABASE_SERVICE_ROLE_KEY-ээ шалгана уу.',
        502,
        'SUPABASE_AUTH_FAILED'
      );
    }
    if (res.status === 404 || errText.includes('PGRST205')) {
      throw new PushError(
        'Supabase дахь push_subscriptions хүснэгт олдсонгүй. SQL migration-ээ ажиллуулна уу.',
        502,
        'SUPABASE_TABLE_MISSING'
      );
    }
    throw new PushError(
      'Өгөгдлийн сантай холбогдох үед алдаа гарлаа.',
      502,
      'SUPABASE_REQUEST_FAILED'
    );
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export async function upsertSubscription(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
  preferences: PushPreferences;
  userAgent?: string;
  platform?: string;
}): Promise<StoredSubscription> {
  const id = hashEndpoint(input.endpoint);
  const record = {
    id,
    endpoint: input.endpoint,
    p256dh: input.p256dh,
    auth: input.auth,
    air_quality_enabled: input.preferences.airQualityEnabled,
    weather_enabled: input.preferences.weatherEnabled,
    daily_enabled: input.preferences.dailyEnabled,
    aqi_threshold: input.preferences.aqiThreshold,
    user_agent: sanitizeText(input.userAgent || '', 250) || null,
    platform: sanitizeText(input.platform || '', 80) || null,
    active: true,
    last_error: null,
  };

  const rows = await supabaseRequest<StoredSubscription[]>(
    '/rest/v1/push_subscriptions?on_conflict=id',
    {
      method: 'POST',
      headers: {
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify(record),
    }
  );

  if (!Array.isArray(rows) || rows.length === 0) {
    throw new PushError(
      'Бүртгэл хадгалж чадсангүй.',
      502,
      'SUPABASE_UPSERT_EMPTY'
    );
  }

  return rows[0];
}

export async function deleteSubscriptionByEndpoint(
  endpoint: string
): Promise<boolean> {
  const id = hashEndpoint(endpoint);
  return deleteSubscriptionById(id);
}

export async function deleteSubscriptionById(id: string): Promise<boolean> {
  const rows = await supabaseRequest<Array<{ id: string }>>(
    `/rest/v1/push_subscriptions?id=eq.${encodeURIComponent(id)}&select=id`,
    {
      method: 'DELETE',
      headers: {
        Prefer: 'return=representation',
      },
    }
  );
  return Array.isArray(rows) && rows.length > 0;
}

export async function getSubscriptionById(
  id: string
): Promise<StoredSubscription | null> {
  const rows = await supabaseRequest<StoredSubscription[]>(
    `/rest/v1/push_subscriptions?id=eq.${encodeURIComponent(id)}&select=*&limit=1`
  );
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return rows[0];
}

export async function listActiveSubscriptions(filter?: {
  type?: PushNotificationType;
  aqiValue?: number;
}): Promise<StoredSubscription[]> {
  const params = new URLSearchParams();
  params.set('select', '*');
  params.set('active', 'eq.true');

  if (filter?.type === 'air_quality') {
    params.set('air_quality_enabled', 'eq.true');
    if (typeof filter.aqiValue === 'number' && Number.isFinite(filter.aqiValue)) {
      params.set('aqi_threshold', `lte.${Math.round(filter.aqiValue)}`);
    }
  } else if (filter?.type === 'weather') {
    params.set('weather_enabled', 'eq.true');
  } else if (filter?.type === 'daily') {
    params.set('daily_enabled', 'eq.true');
  }

  const rows = await supabaseRequest<StoredSubscription[]>(
    `/rest/v1/push_subscriptions?${params.toString()}`
  );
  return Array.isArray(rows) ? rows : [];
}

export async function hasRecentNotification(
  dedupeKey: string,
  windowMinutes: number
): Promise<boolean> {
  if (windowMinutes <= 0 || !dedupeKey.trim()) return false;
  const sinceIso = new Date(
    Date.now() - windowMinutes * 60 * 1000
  ).toISOString();

  const params = new URLSearchParams();
  params.set('select', 'id,sent_at');
  params.set('dedupe_key', `eq.${dedupeKey}`);
  params.set('sent_at', `gte.${sinceIso}`);
  params.set('limit', '1');

  const rows = await supabaseRequest<Array<{ id: number }>>(
    `/rest/v1/push_notification_logs?${params.toString()}`
  );
  return Array.isArray(rows) && rows.length > 0;
}

export async function recordNotificationLog(entry: {
  notificationType: PushNotificationType;
  dedupeKey: string;
  title: string;
  body: string;
  sentCount: number;
  removedCount: number;
  failedCount: number;
}): Promise<void> {
  await supabaseRequest<void>('/rest/v1/push_notification_logs', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      notification_type: entry.notificationType,
      dedupe_key: sanitizeText(entry.dedupeKey, 160),
      title: sanitizeText(entry.title, 120),
      body: sanitizeText(entry.body, 320),
      sent_count: entry.sentCount,
      removed_count: entry.removedCount,
      failed_count: entry.failedCount,
    }),
  }).catch(() => {
    // Logging failure should not break successful notification delivery
  });
}

function checkMemoryRateLimit(
  key: string,
  maxRequests: number,
  windowSeconds: number
): boolean {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;

  if (memoryRateBuckets.size > 5000) {
    for (const [k, v] of memoryRateBuckets.entries()) {
      if (now - v.windowStart >= windowMs) {
        memoryRateBuckets.delete(k);
      }
    }
  }

  const existing = memoryRateBuckets.get(key);
  if (!existing || now - existing.windowStart >= windowMs) {
    memoryRateBuckets.set(key, { windowStart: now, count: 1 });
    return true;
  }

  if (existing.count >= maxRequests) {
    return false;
  }

  existing.count += 1;
  return true;
}

export async function checkRateLimit(
  key: string,
  maxRequests: number,
  windowSeconds: number
): Promise<boolean> {
  // Always guard locally first to reject bursts without hitting Supabase
  const safeKey = sanitizeText(key, 180) || 'global';
  if (!checkMemoryRateLimit(safeKey, maxRequests, windowSeconds)) {
    return false;
  }

  const config = getSupabaseConfig();
  if (!config) {
    return true;
  }

  try {
    const allowed = await supabaseRequest<boolean>(
      '/rest/v1/rpc/check_push_rate_limit',
      {
        method: 'POST',
        body: JSON.stringify({
          p_key: safeKey,
          p_max_requests: maxRequests,
          p_window_seconds: windowSeconds,
        }),
      }
    );
    return typeof allowed === 'boolean' ? allowed : true;
  } catch {
    // Fallback to in-memory bucket if RPC migration hasn't been applied yet
    return true;
  }
}
