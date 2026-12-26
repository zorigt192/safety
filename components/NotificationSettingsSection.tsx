'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellOff,
  CheckCircle2,
  CloudRain,
  Loader2,
  Send,
  ShieldCheck,
  Smartphone,
  SunMedium,
  Wind,
} from 'lucide-react';

interface PushPrefsState {
  airQualityEnabled: boolean;
  weatherEnabled: boolean;
  dailyEnabled: boolean;
  aqiThreshold: number;
}

type PermissionState = 'loading' | 'unsupported' | 'default' | 'granted' | 'denied';

interface FeedbackState {
  kind: 'success' | 'error' | 'info';
  message: string;
}

const STORAGE_KEY = 'araap-ub-push-preferences-v1';

const DEFAULT_PREFS: PushPrefsState = {
  airQualityEnabled: true,
  weatherEnabled: true,
  dailyEnabled: true,
  aqiThreshold: 151,
};

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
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

async function registerPushServiceWorker(): Promise<ServiceWorkerRegistration> {
  const reg = await navigator.serviceWorker.register('/sw.js', {
    scope: '/',
    updateViaCache: 'none',
  });
  await navigator.serviceWorker.ready;
  return reg;
}

async function fetchPublicVapidKey(): Promise<{
  publicKey: string | null;
  configured: boolean;
  supabaseConfigured: boolean;
  error?: string;
}> {
  const res = await fetch('/api/push/public-key', { cache: 'no-store' });
  const data = (await res.json().catch(() => ({}))) as {
    publicKey?: string | null;
    configured?: boolean;
    supabaseConfigured?: boolean;
    error?: string;
  };
  return {
    publicKey: typeof data.publicKey === 'string' ? data.publicKey : null,
    configured: Boolean(data.configured),
    supabaseConfigured: Boolean(data.supabaseConfigured),
    error: data.error,
  };
}

export function NotificationSettingsSection() {
  const [permission, setPermission] = useState<PermissionState>('loading');
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isSyncingPrefs, setIsSyncingPrefs] = useState(false);
  const [iosNeedsInstall, setIosNeedsInstall] = useState(false);
  const [prefs, setPrefs] = useState<PushPrefsState>(DEFAULT_PREFS);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      const stored = loadSavedPrefs();
      if (!cancelled) {
        setPrefs(stored);
        setIosNeedsInstall(isIosNonStandalone());
      }

      if (
        typeof window === 'undefined' ||
        !('Notification' in window) ||
        !('serviceWorker' in navigator) ||
        !('PushManager' in window)
      ) {
        if (!cancelled) {
          setPermission('unsupported');
          setIsSubscribed(false);
        }
        return;
      }

      const currentPermission = Notification.permission as PermissionState;
      let activeSub: PushSubscription | null = null;
      try {
        const reg = await navigator.serviceWorker.getRegistration('/');
        if (reg) {
          activeSub = await reg.pushManager.getSubscription();
        }
      } catch {
        activeSub = null;
      }

      if (!cancelled) {
        setPermission(currentPermission);
        setIsSubscribed(Boolean(activeSub && currentPermission === 'granted'));
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, []);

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

    if (permission === 'unsupported') {
      setFeedback({
        kind: 'error',
        message: 'Таны хөтөч Push мэдэгдэл дэмжихгүй байна. Chrome эсвэл Edge ашиглана уу.',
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

    setIsBusy(true);
    try {
      const keyInfo = await fetchPublicVapidKey();
      if (!keyInfo.publicKey) {
        setFeedback({
          kind: 'error',
          message:
            keyInfo.error ||
            'Сервер дээр VAPID түлхүүрүүд тохируулаагүй байна.',
        });
        return;
      }

      const result = await Notification.requestPermission();
      setPermission(result as PermissionState);

      if (result !== 'granted') {
        setIsSubscribed(false);
        setFeedback({
          kind: 'error',
          message:
            result === 'denied'
              ? 'Мэдэгдлийн зөвшөөрөл хориглосон байна. Хөтчийн хаягийн мөрний түгжээ товчноос зөвшөөрнө үү.'
              : 'Мэдэгдлийн зөвшөөрөл баталгаажаагүй байна.',
        });
        return;
      }

      const reg = await registerPushServiceWorker();
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyInfo.publicKey),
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
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration('/');
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (sub) {
          const endpoint = sub.endpoint;
          await fetch('/api/push/unsubscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint }),
          }).catch(() => {});
          await sub.unsubscribe().catch(() => {});
        }
      }

      setIsSubscribed(false);
      setFeedback({
        kind: 'info',
        message: 'Push мэдэгдэл энэ төхөөрөмж дээр идэвхгүй боллоо.',
      });
    } catch {
      setFeedback({
        kind: 'error',
        message: 'Мэдэгдэл цуцлах явцад алдаа гарлаа.',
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
    { label: string; className: string }
  > = {
    loading: {
      label: 'Шалгаж байна...',
      className:
        'bg-light-surface-container dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant',
    },
    granted: {
      label: 'Зөвшөөрсөн',
      className:
        'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30',
    },
    denied: {
      label: 'Хориглосон',
      className:
        'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30',
    },
    default: {
      label: 'Зөвшөөрөл аваагүй',
      className:
        'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30',
    },
    unsupported: {
      label: 'Дэмжихгүй',
      className:
        'bg-light-surface-container dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant dark:border-dark-outline-variant',
    },
  };

  const statusBadge = permissionMeta[permission];

  return (
    <section
      aria-label="Push мэдэгдлийн тохиргоо"
      className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 flex flex-col gap-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-[12px] bg-primary/12 text-primary dark:text-rainy-accent flex items-center justify-center shrink-0">
            {isSubscribed ? (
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

      {/* Master Enable / Disable Row */}
      <div className="rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant/80 dark:border-dark-outline-variant/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface">
            {isSubscribed
              ? 'Энэ төхөөрөмжид Push мэдэгдэл идэвхтэй'
              : 'Push мэдэгдэл идэвхжүүлэх'}
          </p>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
            {permission === 'denied'
              ? 'Хөтчийн тохиргооноос мэдэгдлийн зөвшөөрлийг "Allow" болгосны дараа дахин оролдоно уу.'
              : 'Android Chrome, Desktop Chrome болон Microsoft Edge хөтчид бүрэн ажиллана.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isSubscribed ? (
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
            <button
              type="button"
              onClick={handleEnablePush}
              disabled={isBusy || permission === 'loading' || permission === 'unsupported'}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-primary text-on-primary text-[13px] font-semibold hover:bg-primary/90 disabled:opacity-60 transition-colors"
            >
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Bell className="w-4 h-4" />
              )}
              Идэвхжүүлэх
            </button>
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
