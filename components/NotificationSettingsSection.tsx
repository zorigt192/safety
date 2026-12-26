'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellOff,
  CheckCircle2,
  CloudRain,
  KeyRound,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  SunMedium,
  Wind,
  Wrench,
} from 'lucide-react';

interface PushPrefsState {
  airQualityEnabled: boolean;
  weatherEnabled: boolean;
  dailyEnabled: boolean;
  aqiThreshold: number;
}

type PermissionState =
  | 'loading'
  | 'unsupported'
  | 'insecure'
  | 'default'
  | 'granted'
  | 'denied';

type VapidStatusState = 'loading' | 'configured' | 'partial' | 'invalid' | 'missing' | 'error';

type SwStatusState =
  | 'loading'
  | 'unsupported'
  | 'active'
  | 'waiting'
  | 'installing'
  | 'unregistered'
  | 'error';

interface PublicKeyResponse {
  ok?: boolean;
  configured?: boolean;
  vapidConfigured?: boolean;
  vapidPublicValid?: boolean;
  vapidPrivateConfigured?: boolean;
  vapidSubjectConfigured?: boolean;
  supabaseConfigured?: boolean;
  missingEnv?: string[];
  publicKey?: string | null;
  error?: string;
}

interface DiagnosticsState {
  vapidStatus: VapidStatusState;
  vapidMessage: string | null;
  vapidPublicKey: string | null;
  supabaseConfigured: boolean | null;
  missingEnv: string[];
  swStatus: SwStatusState;
  swError: string | null;
}

interface FeedbackState {
  kind: 'success' | 'error' | 'info';
  message: string;
}

const STORAGE_KEY = 'araap-ub-push-preferences-v1';

const DENIED_INSTRUCTIONS_MN =
  'Мэдэгдлийн зөвшөөрөл хориглогдсон байна. Chrome → Site Settings → Notifications → Allow тохиргоог идэвхжүүлээд хуудсаа дахин ачаална уу.';

const DEFAULT_PREFS: PushPrefsState = {
  airQualityEnabled: true,
  weatherEnabled: true,
  dailyEnabled: true,
  aqiThreshold: 151,
};

function decodeBase64UrlToUint8Array(
  base64String: string
): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputBuffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(outputBuffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function isValidVapidPublicKeyClient(key: string | null | undefined): boolean {
  if (typeof key !== 'string') return false;
  const trimmed = key.trim();
  if (!trimmed || !/^[A-Za-z0-9\-_]+={0,2}$/.test(trimmed)) return false;
  try {
    const bytes = decodeBase64UrlToUint8Array(trimmed);
    return bytes.length === 65 && bytes[0] === 0x04;
  } catch {
    return false;
  }
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function loadSavedPrefs(): PushPrefsState {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<PushPrefsState>;
    const threshold = Number(parsed.aqiThreshold);
    return {
      airQualityEnabled:
        typeof parsed.airQualityEnabled === 'boolean'
          ? parsed.airQualityEnabled
          : true,
      weatherEnabled:
        typeof parsed.weatherEnabled === 'boolean' ? parsed.weatherEnabled : true,
      dailyEnabled:
        typeof parsed.dailyEnabled === 'boolean' ? parsed.dailyEnabled : true,
      aqiThreshold:
        Number.isFinite(threshold) && threshold >= 50 && threshold <= 300
          ? Math.round(threshold)
          : 151,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function savePrefsLocally(prefs: PushPrefsState) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function detectPlatformLabel(): string {
  if (typeof navigator === 'undefined') return 'unknown';
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('android')) return 'android-chrome';
  if (ua.includes('iphone') || ua.includes('ipad')) return 'ios-safari';
  if (ua.includes('edg/')) return 'desktop-edge';
  if (ua.includes('chrome/')) return 'desktop-chrome';
  if (ua.includes('firefox/')) return 'desktop-firefox';
  return 'web';
}

function isIosNonStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIOS =
    /iphone|ipad|ipod/.test(ua) ||
    (ua.includes('macintosh') && window.navigator.maxTouchPoints > 1);
  if (!isIOS) return false;
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return !isStandalone;
}

function detectBrowserPermission(): PermissionState {
  if (typeof window === 'undefined') return 'loading';
  if (!window.isSecureContext) return 'insecure';
  if (
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return 'unsupported';
  }
  const value = Notification.permission;
  if (value === 'granted' || value === 'denied' || value === 'default') {
    return value;
  }
  return 'default';
}

function classifySwRegistration(
  reg: ServiceWorkerRegistration | undefined
): SwStatusState {
  if (!reg) return 'unregistered';
  if (reg.active) return 'active';
  if (reg.waiting) return 'waiting';
  if (reg.installing) return 'installing';
  return 'unregistered';
}

function getRegistrationScriptUrl(
  reg: ServiceWorkerRegistration | undefined
): string {
  if (!reg) return '';
  return (
    reg.active?.scriptURL ||
    reg.waiting?.scriptURL ||
    reg.installing?.scriptURL ||
    ''
  );
}

async function ensurePushServiceWorker(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/');
  const existingUrl = getRegistrationScriptUrl(existing);

  if (existing && existingUrl.endsWith('/sw.js')) {
    if (!existing.active) {
      return await navigator.serviceWorker.ready;
    }
    return existing;
  }

  // Verify /sw.js is actually reachable before registering
  const checkRes = await fetch('/sw.js', { cache: 'no-store' });
  if (!checkRes.ok) {
    throw new Error(`/sw.js файл олдсонгүй (HTTP ${checkRes.status}).`);
  }

  await navigator.serviceWorker.register('/sw.js', {
    scope: '/',
    updateViaCache: 'none',
  });
  return await navigator.serviceWorker.ready;
}

async function fetchPushPublicKeyStatus(): Promise<{
  vapidStatus: VapidStatusState;
  vapidPublicKey: string | null;
  vapidMessage: string | null;
  supabaseConfigured: boolean;
  missingEnv: string[];
}> {
  const res = await fetch('/api/push/public-key', { cache: 'no-store' });
  const rawText = await res.text();
  let data: PublicKeyResponse = {};
  try {
    data = rawText ? (JSON.parse(rawText) as PublicKeyResponse) : {};
  } catch {
    return {
      vapidStatus: 'error',
      vapidPublicKey: null,
      vapidMessage: 'Серверээс хүчингүй JSON хариу ирлээ (/api/push/public-key).',
      supabaseConfigured: false,
      missingEnv: [],
    };
  }

  const missingEnv = Array.isArray(data.missingEnv)
    ? data.missingEnv.filter((item): item is string => typeof item === 'string')
    : [];
  const supabaseConfigured = Boolean(data.supabaseConfigured);
  const publicKey =
    typeof data.publicKey === 'string' && data.publicKey.trim()
      ? data.publicKey.trim()
      : null;

  if (!publicKey) {
    if (res.status === 503 && data.error?.includes('формат')) {
      return {
        vapidStatus: 'invalid',
        vapidPublicKey: null,
        vapidMessage: data.error,
        supabaseConfigured,
        missingEnv,
      };
    }
    return {
      vapidStatus: 'missing',
      vapidPublicKey: null,
      vapidMessage: data.error || 'VAPID_PUBLIC_KEY тохируулаагүй байна.',
      supabaseConfigured,
      missingEnv,
    };
  }

  if (!isValidVapidPublicKeyClient(publicKey)) {
    return {
      vapidStatus: 'invalid',
      vapidPublicKey: null,
      vapidMessage:
        'VAPID_PUBLIC_KEY формат буруу байна (65 байт P-256 base64url байх ёстой).',
      supabaseConfigured,
      missingEnv,
    };
  }

  if (data.vapidPrivateConfigured === false) {
    return {
      vapidStatus: 'partial',
      vapidPublicKey: publicKey,
      vapidMessage: 'VAPID_PRIVATE_KEY сервер дээр тохируулаагүй байна.',
      supabaseConfigured,
      missingEnv,
    };
  }

  return {
    vapidStatus: 'configured',
    vapidPublicKey: publicKey,
    vapidMessage: null,
    supabaseConfigured,
    missingEnv,
  };
}

export function NotificationSettingsSection() {
  const [permission, setPermission] = useState<PermissionState>('loading');
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isSyncingPrefs, setIsSyncingPrefs] = useState(false);
  const [iosNeedsInstall, setIosNeedsInstall] = useState(false);
  const [prefs, setPrefs] = useState<PushPrefsState>(DEFAULT_PREFS);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsState>({
    vapidStatus: 'loading',
    vapidMessage: null,
    vapidPublicKey: null,
    supabaseConfigured: null,
    missingEnv: [],
    swStatus: 'loading',
    swError: null,
  });

  const refreshStatus = useCallback(async () => {
    const currentPermission = detectBrowserPermission();
    setPermission(currentPermission);
    setIosNeedsInstall(isIosNonStandalone());

    let nextSwStatus: SwStatusState = 'unsupported';
    let nextSwError: string | null = null;
    let activeSub: PushSubscription | null = null;

    if (
      currentPermission !== 'unsupported' &&
      currentPermission !== 'insecure' &&
      'serviceWorker' in navigator
    ) {
      try {
        const reg = await navigator.serviceWorker.getRegistration('/');
        nextSwStatus = classifySwRegistration(reg);
        if (reg) {
          activeSub = await reg.pushManager.getSubscription();
        }
      } catch (err) {
        nextSwStatus = 'error';
        nextSwError =
          err instanceof Error
            ? err.message
            : 'Service Worker төлөв шалгахад алдаа гарлаа.';
      }
    }

    let vapidResult: Awaited<ReturnType<typeof fetchPushPublicKeyStatus>> = {
      vapidStatus: 'error',
      vapidPublicKey: null,
      vapidMessage: 'VAPID төлөв шалгахад алдаа гарлаа.',
      supabaseConfigured: false,
      missingEnv: [],
    };
    try {
      vapidResult = await fetchPushPublicKeyStatus();
    } catch {
      vapidResult = {
        vapidStatus: 'error',
        vapidPublicKey: null,
        vapidMessage: '/api/push/public-key хүсэлт амжилтгүй боллоо.',
        supabaseConfigured: false,
        missingEnv: [],
      };
    }

    setDiagnostics({
      vapidStatus: vapidResult.vapidStatus,
      vapidMessage: vapidResult.vapidMessage,
      vapidPublicKey: vapidResult.vapidPublicKey,
      supabaseConfigured: vapidResult.supabaseConfigured,
      missingEnv: vapidResult.missingEnv,
      swStatus: nextSwStatus,
      swError: nextSwError,
    });

    // Never falsely show subscribed when permission is not granted
    const reallySubscribed = Boolean(
      activeSub && currentPermission === 'granted'
    );
    setIsSubscribed(reallySubscribed);
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setPrefs(loadSavedPrefs());
      void refreshStatus();
    });

    let permissionStatusObj: PermissionStatus | null = null;
    const handlePermissionChange = () => {
      void refreshStatus();
    };

    if (
      typeof navigator !== 'undefined' &&
      'permissions' in navigator &&
      typeof navigator.permissions.query === 'function'
    ) {
      navigator.permissions
        .query({ name: 'notifications' as PermissionName })
        .then((status) => {
          permissionStatusObj = status;
          status.addEventListener('change', handlePermissionChange);
        })
        .catch(() => {
          // Ignore browsers that reject querying 'notifications'
        });
    }

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        const nextPerm = detectBrowserPermission();
        setPermission((prev) => {
          if (prev !== nextPerm) {
            void refreshStatus();
          }
          return nextPerm;
        });
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      cancelled = true;
      if (permissionStatusObj) {
        permissionStatusObj.removeEventListener(
          'change',
          handlePermissionChange
        );
      }
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [refreshStatus]);

  const handleManualRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setFeedback(null);
    try {
      await refreshStatus();
    } finally {
      setIsRefreshing(false);
    }
  };

  const syncSubscriptionToServer = useCallback(
    async (subscription: PushSubscription, nextPrefs: PushPrefsState) => {
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error('Төхөөрөмжийн мэдэгдлийн түлхүүр уншигдсангүй.');
      }

      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: {
            p256dh: json.keys.p256dh,
            auth: json.keys.auth,
          },
          preferences: nextPrefs,
          platform: detectPlatformLabel(),
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Бүртгэл серверт хадгалж чадсангүй.');
      }
    },
    []
  );

  const handleEnablePush = async () => {
    if (isBusy) return;
    setFeedback(null);

    const livePerm = detectBrowserPermission();
    setPermission(livePerm);

    if (livePerm === 'insecure') {
      setFeedback({
        kind: 'error',
        message:
          'Push мэдэгдэл зөвхөн HTTPS (аюулгүй) холболт дээр ажиллана.',
      });
      return;
    }

    if (livePerm === 'unsupported') {
      setFeedback({
        kind: 'error',
        message:
          'Таны хөтөч Push мэдэгдэл дэмжихгүй байна. Chrome эсвэл Edge ашиглана уу.',
      });
      return;
    }

    if (iosNeedsInstall) {
      setFeedback({
        kind: 'info',
        message:
          'iPhone/iPad дээр мэдэгдэл авахын тулд эхлээд Safari цэснээс "Нүүр дэлгэцэд нэмэх" (Add to Home Screen) хийж аппаа нээнэ үү.',
      });
      return;
    }

    // Never repeatedly request permission when already denied
    if (livePerm === 'denied') {
      setIsSubscribed(false);
      setFeedback({
        kind: 'error',
        message: DENIED_INSTRUCTIONS_MN,
      });
      return;
    }

    setIsBusy(true);
    try {
      const keyInfo = await fetchPushPublicKeyStatus();
      setDiagnostics((prev) => ({
        ...prev,
        vapidStatus: keyInfo.vapidStatus,
        vapidMessage: keyInfo.vapidMessage,
        vapidPublicKey: keyInfo.vapidPublicKey,
        supabaseConfigured: keyInfo.supabaseConfigured,
        missingEnv: keyInfo.missingEnv,
      }));

      if (!keyInfo.vapidPublicKey || keyInfo.vapidStatus === 'missing' || keyInfo.vapidStatus === 'invalid') {
        setFeedback({
          kind: 'error',
          message:
            keyInfo.vapidMessage ||
            'Сервер дээр VAPID_PUBLIC_KEY тохируулаагүй байна.',
        });
        return;
      }

      if (keyInfo.vapidStatus === 'partial') {
        setFeedback({
          kind: 'error',
          message:
            keyInfo.vapidMessage ||
            'Сервер дээр VAPID_PRIVATE_KEY тохируулаагүй байна.',
        });
        return;
      }

      if (!keyInfo.supabaseConfigured) {
        setFeedback({
          kind: 'error',
          message:
            'Supabase тохируулаагүй байна. SUPABASE_URL болон SUPABASE_SERVICE_ROLE_KEY хувьсагчийг серверт нэмнэ үү.',
        });
        return;
      }

      // Only request permission if currently in "default" state
      let finalPermission: NotificationPermission = Notification.permission;
      if (finalPermission === 'default') {
        finalPermission = await Notification.requestPermission();
        setPermission(finalPermission as PermissionState);
      }

      if (finalPermission !== 'granted') {
        setIsSubscribed(false);
        setFeedback({
          kind: 'error',
          message:
            finalPermission === 'denied'
              ? DENIED_INSTRUCTIONS_MN
              : 'Мэдэгдлийн зөвшөөрөл баталгаажаагүй байна.',
        });
        return;
      }

      let reg: ServiceWorkerRegistration;
      try {
        reg = await ensurePushServiceWorker();
        setDiagnostics((prev) => ({
          ...prev,
          swStatus: classifySwRegistration(reg),
          swError: null,
        }));
      } catch (swErr) {
        const swMessage =
          swErr instanceof Error
            ? swErr.message
            : 'Service Worker бүртгэж чадсангүй.';
        setDiagnostics((prev) => ({
          ...prev,
          swStatus: 'error',
          swError: swMessage,
        }));
        throw new Error(swMessage);
      }

      const appServerKeyBytes = decodeBase64UrlToUint8Array(
        keyInfo.vapidPublicKey
      );
      let sub = await reg.pushManager.getSubscription();

      // Re-subscribe if existing subscription was created with a different VAPID public key
      if (sub && sub.options?.applicationServerKey) {
        const existingKeyBytes = new Uint8Array(
          sub.options.applicationServerKey
        );
        if (!bytesEqual(existingKeyBytes, appServerKeyBytes)) {
          await fetch('/api/push/unsubscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: sub.endpoint }),
          }).catch(() => {});
          await sub.unsubscribe().catch(() => {});
          sub = null;
        }
      }

      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKeyBytes,
        });
      }

      await syncSubscriptionToServer(sub, prefs);
      savePrefsLocally(prefs);
      setIsSubscribed(true);
      setFeedback({
        kind: 'success',
        message:
          'Push мэдэгдэл амжилттай идэвхэжлээ. Та одоо доорх төрлүүдийг тохируулж, туршиж болно.',
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Push мэдэгдэл идэвхжүүлэхэд алдаа гарлаа.';
      setFeedback({ kind: 'error', message });
    } finally {
      setIsBusy(false);
    }
  };

  const handleDisablePush = async () => {
    if (isBusy) return;
    setFeedback(null);
    setIsBusy(true);

    try {
      let serverWarning: string | null = null;
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration('/');
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (sub) {
          const endpoint = sub.endpoint;
          const res = await fetch('/api/push/unsubscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint }),
          }).catch(() => null);

          if (res && !res.ok) {
            const errJson = (await res.json().catch(() => ({}))) as {
              error?: string;
            };
            serverWarning = errJson.error || null;
          }

          await sub.unsubscribe();
        }
      }

      setIsSubscribed(false);
      setFeedback({
        kind: serverWarning ? 'error' : 'info',
        message: serverWarning
          ? `Төхөөрөмжийн бүртгэл унтарлаа, гэхдээ серверээс устгахад алдаа гарлаа: ${serverWarning}`
          : 'Push мэдэгдэл энэ төхөөрөмж дээр идэвхгүй боллоо.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Мэдэгдэл цуцлах явцад алдаа гарлаа.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const updatePreferences = async (patch: Partial<PushPrefsState>) => {
    const next: PushPrefsState = { ...prefs, ...patch };
    setPrefs(next);
    savePrefsLocally(next);

    if (!isSubscribed) return;

    setIsSyncingPrefs(true);
    setFeedback(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (!sub) {
        setIsSubscribed(false);
        setFeedback({
          kind: 'error',
          message: 'Идэвхтэй бүртгэл олдсонгүй. Дахин идэвхжүүлнэ үү.',
        });
        return;
      }
      await syncSubscriptionToServer(sub, next);
      setFeedback({
        kind: 'success',
        message: 'Мэдэгдлийн тохиргоо хадгалагдлаа.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Тохиргоо серверт хадгалахад алдаа гарлаа.',
      });
    } finally {
      setIsSyncingPrefs(false);
    }
  };

  const handleSendTest = async () => {
    if (isTesting || !isSubscribed) return;
    setFeedback(null);
    setIsTesting(true);

    try {
      if (detectBrowserPermission() !== 'granted') {
        setPermission(detectBrowserPermission());
        setIsSubscribed(false);
        setFeedback({
          kind: 'error',
          message: DENIED_INSTRUCTIONS_MN,
        });
        return;
      }

      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (!sub) {
        setIsSubscribed(false);
        setFeedback({
          kind: 'error',
          message: 'Идэвхтэй бүртгэл олдсонгүй. Мэдэгдлийг дахин идэвхжүүлнэ үү.',
        });
        return;
      }

      const json = sub.toJSON();
      const res = await fetch('/api/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'self-test',
          endpoint: json.endpoint,
          keys: {
            p256dh: json.keys?.p256dh,
            auth: json.keys?.auth,
          },
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };

      if (res.status === 410) {
        await sub.unsubscribe().catch(() => {});
        setIsSubscribed(false);
      }

      if (!res.ok || !data.ok) {
        setFeedback({
          kind: 'error',
          message: data.error || 'Туршилтын мэдэгдэл илгээж чадсангүй.',
        });
        return;
      }

      setFeedback({
        kind: 'success',
        message:
          data.message ||
          'Туршилтын мэдэгдэл илгээгдлээ. Төхөөрөмжийн мэдэгдлээ шалгана уу.',
      });
    } catch {
      setFeedback({
        kind: 'error',
        message: 'Сервертэй холбогдоход алдаа гарлаа. Интернэтээ шалгана уу.',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const permissionMeta: Record<
    PermissionState,
    { label: string; className: string; tone: 'ok' | 'bad' | 'warn' | 'muted' }
  > = {
    loading: {
      label: 'Шалгаж байна...',
      className:
        'bg-light-surface-container dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant',
      tone: 'muted',
    },
    granted: {
      label: 'Зөвшөөрсөн',
      className:
        'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30',
      tone: 'ok',
    },
    denied: {
      label: 'Хориглосон',
      className:
        'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30',
      tone: 'bad',
    },
    default: {
      label: 'Зөвшөөрөл аваагүй',
      className:
        'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30',
      tone: 'warn',
    },
    insecure: {
      label: 'HTTPS шаардлагатай',
      className:
        'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30',
      tone: 'bad',
    },
    unsupported: {
      label: 'Дэмжихгүй',
      className:
        'bg-light-surface-container dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant dark:border-dark-outline-variant',
      tone: 'muted',
    },
  };

  const vapidLabelMap: Record<
    VapidStatusState,
    { label: string; tone: 'ok' | 'bad' | 'warn' | 'muted' }
  > = {
    loading: { label: 'Шалгаж байна...', tone: 'muted' },
    configured: { label: 'Бэлэн', tone: 'ok' },
    partial: { label: 'Дутуу', tone: 'warn' },
    invalid: { label: 'Буруу формат', tone: 'bad' },
    missing: { label: 'Тохируулаагүй', tone: 'bad' },
    error: { label: 'Алдаа', tone: 'bad' },
  };

  const swLabelMap: Record<
    SwStatusState,
    { label: string; tone: 'ok' | 'bad' | 'warn' | 'muted' }
  > = {
    loading: { label: 'Шалгаж байна...', tone: 'muted' },
    unsupported: { label: 'Дэмжихгүй', tone: 'muted' },
    active: { label: 'Идэвхтэй', tone: 'ok' },
    waiting: { label: 'Хүлээгдэж байна', tone: 'warn' },
    installing: { label: 'Бүртгэж байна', tone: 'warn' },
    unregistered: { label: 'Бүртгээгүй', tone: 'warn' },
    error: { label: 'Алдаа', tone: 'bad' },
  };

  const toneTextClass = (tone: 'ok' | 'bad' | 'warn' | 'muted') => {
    if (tone === 'ok') return 'text-emerald-600 dark:text-emerald-400';
    if (tone === 'bad') return 'text-rose-600 dark:text-rose-400';
    if (tone === 'warn') return 'text-amber-600 dark:text-amber-400';
    return 'text-light-on-surface-variant dark:text-dark-on-surface-variant';
  };

  const statusBadge = permissionMeta[permission];
  const vapidInfo = vapidLabelMap[diagnostics.vapidStatus];
  const swInfo = swLabelMap[diagnostics.swStatus];
  const canEnableNow =
    !isBusy &&
    permission !== 'loading' &&
    permission !== 'unsupported' &&
    permission !== 'insecure' &&
    permission !== 'denied';

  const statusItems: Array<{
    key: string;
    label: string;
    value: string;
    tone: 'ok' | 'bad' | 'warn' | 'muted';
  }> = [
    {
      key: 'permission',
      label: 'Зөвшөөрөл',
      value: statusBadge.label,
      tone: statusBadge.tone,
    },
    {
      key: 'vapid',
      label: 'VAPID',
      value: vapidInfo.label,
      tone: vapidInfo.tone,
    },
    {
      key: 'sw',
      label: 'Service Worker',
      value: swInfo.label,
      tone: swInfo.tone,
    },
    {
      key: 'subscription',
      label: 'Бүртгэл',
      value: isSubscribed ? 'Бүртгэгдсэн' : 'Бүртгэгдээгүй',
      tone: isSubscribed ? 'ok' : 'muted',
    },
    {
      key: 'activation',
      label: 'Мэдэгдэл',
      value: isSubscribed && permission === 'granted' ? 'Идэвхтэй' : 'Идэвхгүй',
      tone: isSubscribed && permission === 'granted' ? 'ok' : 'muted',
    },
  ];

  return (
    <section
      aria-label="Push мэдэгдлийн тохиргоо"
      className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 flex flex-col gap-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-[12px] bg-primary/12 text-primary dark:text-rainy-accent flex items-center justify-center shrink-0">
            {isSubscribed && permission === 'granted' ? (
              <Bell className="w-5 h-5" />
            ) : (
              <BellOff className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-[16px] font-semibold text-light-on-surface dark:text-dark-on-surface">
              Push мэдэгдлийн төв
            </h3>
            <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              Агаарын чанар, цаг агаарын аюултай үзэгдэл болон өглөөний товч мэдээг шууд хүлээн авна
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium whitespace-nowrap ${statusBadge.className}`}
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          Зөвшөөрөл: {statusBadge.label}
        </span>
      </div>

      {/* Live Diagnostics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {statusItems.map((item) => (
          <div
            key={item.key}
            className="rounded-[12px] bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 px-3 py-2 min-w-0"
          >
            <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
              {item.label}
            </p>
            <p
              className={`text-[12.5px] font-semibold mt-0.5 truncate ${toneTextClass(item.tone)}`}
            >
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Denied Permission Persistent Instructions */}
      {permission === 'denied' && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] bg-rose-500/10 border border-rose-500/30 px-3.5 py-3 text-[13px] text-rose-800 dark:text-rose-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="min-w-0 break-words">{DENIED_INSTRUCTIONS_MN}</p>
        </div>
      )}

      {/* Missing VAPID / Supabase Config Warning */}
      {(diagnostics.vapidStatus === 'missing' ||
        diagnostics.vapidStatus === 'invalid' ||
        diagnostics.vapidStatus === 'partial' ||
        diagnostics.supabaseConfigured === false) && (
        <div className="flex items-start gap-2.5 rounded-[12px] bg-amber-500/10 border border-amber-500/25 px-3.5 py-3 text-[12.5px] text-amber-900 dark:text-amber-200">
          {diagnostics.vapidStatus !== 'configured' ? (
            <KeyRound className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <Wrench className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 space-y-1">
            {diagnostics.vapidMessage && <p>{diagnostics.vapidMessage}</p>}
            {diagnostics.supabaseConfigured === false && (
              <p>
                Supabase тохируулаагүй байна (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`).
              </p>
            )}
            {diagnostics.missingEnv.length > 0 && (
              <p className="text-[11.5px] opacity-90">
                Дутуу хувьсагч: {diagnostics.missingEnv.join(', ')}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Master Enable / Disable Row */}
      <div className="rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant/80 dark:border-dark-outline-variant/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface">
            {isSubscribed && permission === 'granted'
              ? 'Энэ төхөөрөмжид Push мэдэгдэл идэвхтэй'
              : 'Push мэдэгдэл идэвхжүүлэх'}
          </p>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
            {permission === 'denied'
              ? 'Зөвшөөрөл хориглогдсон тул Chrome тохиргооноос зөвшөөрсний дараа «Дахин шалгах» дарна уу.'
              : permission === 'insecure'
                ? 'Push мэдэгдэл зөвхөн HTTPS орчинд ажиллана.'
                : 'Android Chrome, Desktop Chrome болон Microsoft Edge хөтчид бүрэн ажиллана.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isSubscribed && permission === 'granted' ? (
            <>
              <button
                type="button"
                onClick={handleSendTest}
                disabled={isTesting || isBusy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-[13px] font-medium text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-60 transition-colors"
              >
                {isTesting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                Туршилтын мэдэгдэл
              </button>
              <button
                type="button"
                onClick={handleDisablePush}
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-rose-600 text-white text-[13px] font-medium hover:bg-rose-700 disabled:opacity-60 transition-colors"
              >
                {isBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <BellOff className="w-4 h-4" />
                )}
                Унтраах
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void handleManualRefresh()}
                disabled={isRefreshing || isBusy}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-[13px] font-medium text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-60 transition-colors"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
                />
                Дахин шалгах
              </button>
              <button
                type="button"
                onClick={handleEnablePush}
                disabled={!canEnableNow}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-primary text-on-primary text-[13px] font-semibold hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
                Идэвхжүүлэх
              </button>
            </>
          )}
        </div>
      </div>

      {/* iOS Safari hint */}
      {iosNeedsInstall && (
        <div className="flex items-start gap-2.5 rounded-[12px] bg-amber-500/10 border border-amber-500/25 px-3.5 py-3 text-[12.5px] text-amber-900 dark:text-amber-200">
          <Smartphone className="w-4 h-4 shrink-0 mt-0.5" />
          <p>
            iPhone / iPad дээр Push мэдэгдэл авахын тулд эхлээд Safari-ийн{' '}
            <strong>Share → Add to Home Screen</strong> сонголтоор аппаа нүүр дэлгэцэд нэмээд нээгээрэй.
          </p>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-2.5 rounded-[12px] border px-3.5 py-3 text-[13px] ${
            feedback.kind === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
              : feedback.kind === 'error'
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200'
                : 'bg-sky-500/10 border-sky-500/30 text-sky-800 dark:text-sky-200'
          }`}
        >
          {feedback.kind === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <p className="min-w-0 break-words">{feedback.message}</p>
        </div>
      )}

      {/* Individual Notification Toggles */}
      <div className="flex flex-col gap-3 pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Мэдэгдлийн төрлүүд
          </span>
          {isSyncingPrefs && (
            <span className="inline-flex items-center gap-1 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <Loader2 className="w-3 h-3 animate-spin" />
              Хадгалж байна...
            </span>
          )}
        </div>

        {[
          {
            key: 'airQualityEnabled' as const,
            icon: Wind,
            title: 'Агаарын чанарын анхааруулга',
            desc: 'AQI муу түвшинд хүрэхэд одоогийн утга болон ангилалтай мэдэгдэл илгээнэ (давхардахаас сэргийлсэн)',
          },
          {
            key: 'weatherEnabled' as const,
            icon: CloudRain,
            title: 'Цаг агаарын анхааруулга',
            desc: 'Бороо, цас, хүчтэй салхи болон температурын огцом өөрчлөлтийн сэрэмжлүүлэг',
          },
          {
            key: 'dailyEnabled' as const,
            icon: SunMedium,
            title: 'Өглөөний товч мэдээ',
            desc: 'Өдөр бүрийн өглөө температур, цаг агаарын төлөв, AQI мэдээллийг нэгтгэн хүргэнэ',
          },
        ].map((item) => {
          const Icon = item.icon;
          const enabled = prefs[item.key];
          return (
            <div
              key={item.key}
              className="flex items-center justify-between gap-4 py-1.5"
            >
              <div className="flex items-start gap-3 min-w-0">
                <Icon className="w-4 h-4 text-primary dark:text-rainy-accent shrink-0 mt-1" />
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                    {item.title}
                  </p>
                  <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {item.desc}
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label={item.title}
                onClick={() => void updatePreferences({ [item.key]: !enabled })}
                className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                  enabled
                    ? 'bg-primary'
                    : 'bg-light-surface-container-high dark:bg-dark-surface-container-high'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                    enabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          );
        })}

        {/* AQI Threshold Slider for Push */}
        {prefs.airQualityEnabled && (
          <div className="mt-1 rounded-[12px] bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-3.5 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] font-medium text-light-on-surface dark:text-dark-on-surface">
                Агаарын чанарын мэдэгдлийн босго
              </span>
              <span className="text-[14px] font-semibold text-warning tabular-nums">
                AQI {prefs.aqiThreshold}+
              </span>
            </div>
            <input
              type="range"
              min={50}
              max={300}
              step={10}
              value={prefs.aqiThreshold}
              onChange={(e) => {
                const val = Number(e.target.value);
                setPrefs((prev) => ({ ...prev, aqiThreshold: val }));
              }}
              onMouseUp={(e) =>
                void updatePreferences({
                  aqiThreshold: Number(e.currentTarget.value),
                })
              }
              onTouchEnd={(e) =>
                void updatePreferences({
                  aqiThreshold: Number(e.currentTarget.value),
                })
              }
              onBlur={(e) =>
                void updatePreferences({
                  aqiThreshold: Number(e.currentTarget.value),
                })
              }
              aria-label="Push мэдэгдлийн AQI босго"
              className="w-full accent-primary cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span>50 (Дунд)</span>
              <span>151 (Муу)</span>
              <span>300 (Аюултай)</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
