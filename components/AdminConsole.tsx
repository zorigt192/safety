'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowLeft,
  CheckCircle2,
  Database,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  ImageOff,
  Lock,
  LogOut,
  MailCheck,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Wind,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '@/firebase';
import { getAqiMeta } from '@/lib/weather-data';

const ADMIN_EMAIL = 'madmewmew92@gmail.com';

const AQI_LEVEL_OPTIONS = [
  'Сайн',
  'Дунд зэрэг',
  'Мэдрэг бүлэгт муу',
  'Муу',
  'Маш муу',
  'Аюултай',
] as const;

type AqiLevelOption = (typeof AQI_LEVEL_OPTIONS)[number];

interface DashboardSnapshot {
  avgAqi: number | null;
  level: string;
  stationCount: number;
  updatedAt: string | null;
  readingsCount: number;
  weather: {
    tempC: number;
    cond: string;
  } | null;
  aiExplanation: {
    aqi: number;
    level: string;
    explanation: string;
    model: string;
    updatedAt: string | null;
  } | null;
}

interface AdRecord {
  id: string;
  partner: string;
  title: string;
  imageUrl: string;
  link: string;
  levels: string[];
  active: boolean;
  views: number;
  clicks: number;
  ctr: number;
  createdAt: string | null;
  updatedAt: string | null;
}

interface AdFormState {
  partner: string;
  title: string;
  imageUrl: string;
  link: string;
  levels: string[];
  active: boolean;
}

const EMPTY_AD_FORM: AdFormState = {
  partner: '',
  title: '',
  imageUrl: '',
  link: '',
  levels: ['Дунд зэрэг', 'Мэдрэг бүлэгт муу'],
  active: true,
};

function parseTimestampToIso(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isNaN(ms) ? null : new Date(ms).toISOString();
  }
  if (typeof val === 'number') {
    return new Date(val).toISOString();
  }
  if (typeof val === 'object' && val !== null) {
    if (
      'toDate' in val &&
      typeof (val as { toDate?: unknown }).toDate === 'function'
    ) {
      return (val as { toDate: () => Date }).toDate().toISOString();
    }
    if (
      'seconds' in val &&
      typeof (val as { seconds?: unknown }).seconds === 'number'
    ) {
      return new Date(
        (val as { seconds: number }).seconds * 1000
      ).toISOString();
    }
  }
  return null;
}

function formatDateTimeMn(iso: string | null): string {
  if (!iso) return 'Мэдээлэлгүй';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Мэдээлэлгүй';
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const min = String(dt.getMinutes()).padStart(2, '0');
  return `${yyyy}.${mm}.${dd} ${hh}:${min}`;
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function mapFirebaseAuthError(code: string | undefined): string {
  switch (code) {
    case 'auth/invalid-email':
      return 'Имэйл хаягийн формат буруу байна.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Имэйл эсвэл нууц үг буруу байна.';
    case 'auth/too-many-requests':
      return 'Хэт олон буруу оролдлого хийгдлээ. Түр хүлээгээд дахин оролдоно уу.';
    case 'auth/operation-not-allowed':
      return 'Firebase Console -> Authentication -> Sign-in method хэсэгт Email/Password нэвтрэлтийг идэвхжүүлнэ үү.';
    case 'auth/network-request-failed':
      return 'Сүлжээний холболт амжилтгүй боллоо.';
    default:
      return 'Нэвтрэх үед алдаа гарлаа. Имэйл, нууц үгээ шалгаад дахин оролдоно уу.';
  }
}

function AdThumbnail({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  if (!isValidHttpUrl(src) || failed) {
    return (
      <div className="w-14 h-10 rounded-lg bg-dark-surface-container-low border border-dark-outline-variant flex items-center justify-center text-dark-on-surface-variant shrink-0">
        <ImageOff className="w-4 h-4" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="w-14 h-10 rounded-lg overflow-hidden bg-dark-surface-container-low border border-dark-outline-variant shrink-0">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
}

export function AdminConsole() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdminAuthorized, setIsAdminAuthorized] = useState(false);
  const [authCheckingRole, setAuthCheckingRole] = useState(false);

  // Login form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);

  // Dashboard & Ads state
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot>({
    avgAqi: null,
    level: 'Тодорхойгүй',
    stationCount: 0,
    updatedAt: null,
    readingsCount: 0,
    weather: null,
    aiExplanation: null,
  });
  const [ads, setAds] = useState<AdRecord[]>([]);
  const [ctrSortOrder, setCtrSortOrder] = useState<'desc' | 'asc'>('desc');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // AI regeneration state
  const [aiRefreshing, setAiRefreshing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Modal state for Create / Edit Ad
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAd, setEditingAd] = useState<AdRecord | null>(null);
  const [formState, setFormState] = useState<AdFormState>(EMPTY_AD_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [savingAd, setSavingAd] = useState(false);
  const [togglingAdId, setTogglingAdId] = useState<string | null>(null);

  const checkAdminRole = useCallback(async (currentUser: User | null) => {
    if (!currentUser) {
      setIsAdminAuthorized(false);
      return false;
    }

    if (
      currentUser.email === ADMIN_EMAIL &&
      currentUser.emailVerified === true
    ) {
      setIsAdminAuthorized(true);
      return true;
    }

    setAuthCheckingRole(true);
    try {
      const adminSnap = await getDoc(doc(db, 'admins', currentUser.uid));
      const allowed = adminSnap.exists();
      setIsAdminAuthorized(allowed);
      return allowed;
    } catch {
      setIsAdminAuthorized(false);
      return false;
    } finally {
      setAuthCheckingRole(false);
    }
  }, []);

  useEffect(() => {
    testConnection();
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      await checkAdminRole(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, [checkAdminRole]);

  const loadAdminData = useCallback(async () => {
    if (!authReady || !user || !isAdminAuthorized) return;
    setLoadingData(true);
    setDataError(null);

    try {
      const cachePromise = (async () => {
        try {
          return await getDoc(doc(db, 'cache', 'latest'));
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, 'cache/latest');
        }
      })();

      const readingsCountPromise = (async () => {
        try {
          return await getCountFromServer(collection(db, 'readings'));
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, 'readings');
        }
      })();

      const aiCachePromise = (async () => {
        try {
          return await getDoc(doc(db, 'ai_cache', 'latest'));
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, 'ai_cache/latest');
        }
      })();

      const adsPromise = (async () => {
        try {
          return await getDocs(query(collection(db, 'ads'), limit(100)));
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, 'ads');
        }
      })();

      const [cacheSnap, readingsCountSnap, aiCacheSnap, adsSnap] =
        await Promise.all([
          cachePromise,
          readingsCountPromise,
          aiCachePromise,
          adsPromise,
        ]);

      const cacheData = cacheSnap.exists() ? cacheSnap.data() : null;
      const stationsArr = Array.isArray(cacheData?.stations)
        ? cacheData.stations
        : [];
      const avgAqi =
        typeof cacheData?.avgAqi === 'number' ? cacheData.avgAqi : null;
      const level =
        typeof cacheData?.level === 'string' && cacheData.level
          ? cacheData.level
          : 'Тодорхойгүй';
      const updatedAt = parseTimestampToIso(cacheData?.updatedAt);
      const readingsCount = readingsCountSnap.data().count ?? 0;

      const aiData = aiCacheSnap.exists() ? aiCacheSnap.data() : null;
      const aiExplanation =
        aiData && typeof aiData.explanation === 'string'
          ? {
              aqi: typeof aiData.aqi === 'number' ? aiData.aqi : 0,
              level:
                typeof aiData.level === 'string' ? aiData.level : 'Тодорхойгүй',
              explanation: aiData.explanation,
              model:
                typeof aiData.model === 'string'
                  ? aiData.model
                  : 'gemini-4-hydrogen',
              updatedAt: parseTimestampToIso(aiData.updatedAt),
            }
          : null;

      const rawWeather =
        cacheData?.weather && typeof cacheData.weather === 'object'
          ? (cacheData.weather as Record<string, unknown>)
          : null;
      const weatherSummary =
        rawWeather &&
        typeof rawWeather.tempC === 'number' &&
        typeof rawWeather.cond === 'string'
          ? { tempC: rawWeather.tempC, cond: rawWeather.cond }
          : null;

      setSnapshot({
        avgAqi,
        level,
        stationCount: stationsArr.length,
        updatedAt,
        readingsCount,
        weather: weatherSummary,
        aiExplanation,
      });

      const mappedAds: AdRecord[] = adsSnap.docs.map((d) => {
        const data = d.data();
        const views = typeof data.views === 'number' ? data.views : 0;
        const clicks = typeof data.clicks === 'number' ? data.clicks : 0;
        const ctr = views > 0 ? (clicks / views) * 100 : 0;

        return {
          id: d.id,
          partner: String(data.partner || ''),
          title: String(data.title || ''),
          imageUrl: String(data.image || data.imageUrl || ''),
          link: String(data.link || ''),
          levels: Array.isArray(data.levels)
            ? data.levels.map((l: unknown) => String(l))
            : [],
          active: Boolean(data.active),
          views,
          clicks,
          ctr,
          createdAt: parseTimestampToIso(data.createdAt),
          updatedAt: parseTimestampToIso(data.updatedAt),
        };
      });

      setAds(mappedAds);
    } catch {
      setDataError(
        'Firestore өгөгдөл унших үед алдаа гарлаа. Админ эрх болон дүрмээ шалгана уу.'
      );
    } finally {
      setLoadingData(false);
    }
  }, [authReady, user, isAdminAuthorized]);

  const activeUid = user?.uid ?? null;

  useEffect(() => {
    if (!authReady || !activeUid || !isAdminAuthorized) return;
    const timer = window.setTimeout(() => {
      void loadAdminData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [authReady, activeUid, isAdminAuthorized, loadAdminData]);

  const sortedAds = useMemo(() => {
    const filtered = ads.filter((ad) => {
      if (statusFilter === 'active') return ad.active;
      if (statusFilter === 'inactive') return !ad.active;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (ctrSortOrder === 'desc') {
        if (b.ctr !== a.ctr) return b.ctr - a.ctr;
        return b.clicks - a.clicks;
      }
      if (a.ctr !== b.ctr) return a.ctr - b.ctr;
      return a.clicks - b.clicks;
    });
  }, [ads, ctrSortOrder, statusFilter]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setLoginError('Имэйл болон нууц үгээ оруулна уу.');
      return;
    }

    setLoginBusy(true);
    try {
      await signInWithEmailAndPassword(auth, trimmedEmail, password);
      setPassword('');
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : undefined;
      setLoginError(mapFirebaseAuthError(code));
    } finally {
      setLoginBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setAds([]);
    setIsAdminAuthorized(false);
    setVerificationSent(false);
  };

  const handleSendVerification = async () => {
    if (!user) return;
    try {
      await sendEmailVerification(user);
      setVerificationSent(true);
    } catch {
      setDataError('Баталгаажуулах имэйл илгээж чадсангүй. Түр хүлээгээд дахин оролдоно уу.');
    }
  };

  const handleRefreshVerification = async () => {
    if (!user) return;
    await user.reload();
    const refreshed = auth.currentUser;
    setUser(refreshed);
    await checkAdminRole(refreshed);
  };

  const handleRefreshAiExplanation = async () => {
    if (!user || aiRefreshing) return;
    setAiRefreshing(true);
    setAiError(null);

    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/ai-explanation', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const json = (await res.json()) as {
        ok?: boolean;
        aqi?: number;
        level?: string;
        explanation?: string;
        model?: string;
        error?: string;
      };

      if (!res.ok || !json.ok || !json.explanation) {
        setAiError(json.error || 'AI тайлбар үүсгэхэд алдаа гарлаа.');
        return;
      }

      const payload = {
        aqi: Number(json.aqi ?? 0),
        level: String(json.level || 'Тодорхойгүй').slice(0, 64),
        explanation: String(json.explanation).slice(0, 2000),
        model: String(json.model || 'gemini-4-hydrogen').slice(0, 80),
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(doc(db, 'ai_cache', 'latest'), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'ai_cache/latest');
      }

      await loadAdminData();
    } catch {
      setAiError('AI тайлбарыг хадгалах эсвэл үүсгэхэд алдаа гарлаа.');
    } finally {
      setAiRefreshing(false);
    }
  };

  const openCreateModal = () => {
    setEditingAd(null);
    setFormState(EMPTY_AD_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (ad: AdRecord) => {
    setEditingAd(ad);
    setFormState({
      partner: ad.partner,
      title: ad.title,
      imageUrl: ad.imageUrl,
      link: ad.link,
      levels: ad.levels.length > 0 ? ad.levels : ['Дунд зэрэг'],
      active: ad.active,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const toggleLevelCheckbox = (lvl: AqiLevelOption) => {
    setFormState((prev) => {
      const exists = prev.levels.includes(lvl);
      const next = exists
        ? prev.levels.filter((item) => item !== lvl)
        : [...prev.levels, lvl];
      return { ...prev, levels: next };
    });
  };

  const handleSaveAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingAd) return;

    const partner = formState.partner.trim();
    const title = formState.title.trim();
    const imageUrl = formState.imageUrl.trim();
    const link = formState.link.trim();
    const levels = formState.levels.filter((l): l is AqiLevelOption =>
      (AQI_LEVEL_OPTIONS as readonly string[]).includes(l)
    );

    if (!partner || partner.length > 120) {
      setFormError('Хамтрагчийн нэр 1–120 тэмдэгт байх ёстой.');
      return;
    }
    if (!title || title.length > 160) {
      setFormError('Зарын гарчиг 1–160 тэмдэгт байх ёстой.');
      return;
    }
    if (!isValidHttpUrl(imageUrl) || imageUrl.length > 500) {
      setFormError('Image URL нь http:// эсвэл https:// хаяг байх ёстой.');
      return;
    }
    if (link && (!isValidHttpUrl(link) || link.length > 500)) {
      setFormError('Link нь http:// эсвэл https:// хаяг байх ёстой.');
      return;
    }
    if (levels.length === 0) {
      setFormError('Хамгийн багадаа 1 AQI түвшин (level) сонгоно уу.');
      return;
    }

    setFormError(null);
    setSavingAd(true);

    try {
      if (editingAd) {
        // views, clicks, and createdAt are strictly untouched (immutable on admin edit)
        try {
          await updateDoc(doc(db, 'ads', editingAd.id), {
            partner,
            title,
            image: imageUrl,
            link,
            levels,
            active: formState.active,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(
            err,
            OperationType.UPDATE,
            `ads/${editingAd.id}`
          );
        }
      } else {
        try {
          await addDoc(collection(db, 'ads'), {
            partner,
            title,
            image: imageUrl,
            link,
            levels,
            active: formState.active,
            views: 0,
            clicks: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'ads');
        }
      }

      setModalOpen(false);
      await loadAdminData();
    } catch {
      setFormError('Зар хадгалах үед алдаа гарлаа. Эрх болон талбараа шалгана уу.');
    } finally {
      setSavingAd(false);
    }
  };

  const handleToggleAdActive = async (ad: AdRecord) => {
    if (togglingAdId) return;
    setTogglingAdId(ad.id);
    setDataError(null);

    try {
      try {
        await updateDoc(doc(db, 'ads', ad.id), {
          active: !ad.active,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `ads/${ad.id}`);
      }
      await loadAdminData();
    } catch {
      setDataError('Зарын төлөв шинэчлэх үед алдаа гарлаа.');
    } finally {
      setTogglingAdId(null);
    }
  };

  // Gate 1: Auth loading
  if (!authReady) {
    return (
      <div className="min-h-screen bg-dark-background text-dark-on-surface flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-[14px] text-dark-on-surface-variant">
          <RefreshCw className="w-4 h-4 animate-spin text-primary" />
          <span>Нэвтрэлтийн төлөв шалгаж байна...</span>
        </div>
      </div>
    );
  }

  // Gate 2: Unauthenticated -> Render ONLY Login Form
  if (!user) {
    return (
      <div className="min-h-screen bg-dark-background text-dark-on-surface flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-[22px] bg-dark-surface-container border border-dark-outline-variant p-6 sm:p-8 shadow-2xl">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-[14px] bg-primary text-on-primary flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-headline text-[20px] leading-[26px] font-semibold text-dark-on-surface">
                ARAAP UB Админ
              </h1>
              <p className="text-[13px] text-dark-on-surface-variant">
                Зөвхөн бүртгэлтэй админ нэвтэрнэ үү
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="admin-email"
                className="text-[13px] font-medium text-dark-on-surface"
              >
                Имэйл хаяг
              </label>
              <input
                id="admin-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                className="w-full px-3.5 py-2.5 rounded-[12px] bg-dark-surface-container-low border border-dark-outline-variant text-[14px] text-dark-on-surface placeholder:text-dark-outline focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="admin-password"
                className="text-[13px] font-medium text-dark-on-surface"
              >
                Нууц үг
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-3.5 pr-11 py-2.5 rounded-[12px] bg-dark-surface-container-low border border-dark-outline-variant text-[14px] text-dark-on-surface placeholder:text-dark-outline focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={
                    showPassword ? 'Нууц үг нуух' : 'Нууц үг харуулах'
                  }
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-lg text-dark-on-surface-variant hover:text-dark-on-surface"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {loginError && (
              <div className="p-3 rounded-[12px] bg-danger/15 border border-danger/40 text-danger text-[13px] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loginBusy}
              className="mt-1 w-full py-2.5 px-4 rounded-[12px] bg-primary hover:bg-primary/90 disabled:opacity-50 text-on-primary text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {loginBusy ? 'Нэвтэрч байна...' : 'Нэвтрэх'}
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-dark-outline-variant/70 flex items-center justify-between text-[13px]">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-dark-on-surface-variant hover:text-dark-on-surface transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Нүүр хуудас руу буцах</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Gate 3: Authenticated user lacking verified admin role
  if (authCheckingRole) {
    return (
      <div className="min-h-screen bg-dark-background text-dark-on-surface flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-[14px] text-dark-on-surface-variant">
          <RefreshCw className="w-4 h-4 animate-spin text-primary" />
          <span>Админ эрх шалгаж байна...</span>
        </div>
      </div>
    );
  }

  if (!isAdminAuthorized) {
    const isTargetEmailUnverified =
      user.email === ADMIN_EMAIL && !user.emailVerified;

    return (
      <div className="min-h-screen bg-dark-background text-dark-on-surface flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-[22px] bg-dark-surface-container border border-dark-outline-variant p-6 sm:p-8 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <ShieldAlert className="w-6 h-6 text-warning shrink-0" />
            <h1 className="font-headline text-[19px] font-semibold text-dark-on-surface">
              {isTargetEmailUnverified
                ? 'Имэйл баталгаажуулалт шаардлагатай'
                : 'Админ хандалт зөвшөөрөгдөөгүй'}
            </h1>
          </div>

          <p className="text-[13px] leading-[20px] text-dark-on-surface-variant">
            {isTargetEmailUnverified
              ? `Та ${user.email} хаягаар амжилттай нэвтэрсэн боловч Firestore аюулгүй байдлын дүрмээр имэйл баталгаажсан (emailVerified) байх эсвэл admins/${user.uid} баримт бүртгэгдсэн байх шаардлагатай.`
              : `Одоогийн нэвтэрсэн хаяг (${user.email || user.uid}) админ эрхгүй байна.`}
          </p>

          {isTargetEmailUnverified && (
            <div className="flex flex-col gap-2">
              {verificationSent && (
                <p className="p-2.5 rounded-lg bg-success/15 border border-success/35 text-success text-[12px]">
                  Баталгаажуулах холбоос таны имэйл рүү илгээгдлээ. Имэйлээ баталгаажуулсны дараа &quot;Дахин шалгах&quot; товчийг дарна уу.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSendVerification}
                  className="px-4 py-2 rounded-[10px] bg-primary text-on-primary text-[13px] font-semibold inline-flex items-center gap-1.5 hover:bg-primary/90"
                >
                  <MailCheck className="w-4 h-4" />
                  <span>Баталгаажуулах имэйл илгээх</span>
                </button>
                <button
                  type="button"
                  onClick={handleRefreshVerification}
                  className="px-4 py-2 rounded-[10px] bg-dark-surface-container-high border border-dark-outline-variant text-[13px] font-medium hover:bg-dark-surface-container-low"
                >
                  Дахин шалгах
                </button>
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-dark-outline-variant flex items-center justify-between gap-3">
            <Link
              href="/"
              className="text-[13px] text-dark-on-surface-variant hover:text-dark-on-surface"
            >
              Нүүр хуудас
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-3.5 py-2 rounded-[10px] bg-dark-surface-container-low border border-dark-outline-variant text-[13px] font-medium inline-flex items-center gap-1.5 hover:text-danger"
            >
              <LogOut className="w-4 h-4" />
              <span>Гарах</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const aqiMeta = getAqiMeta(snapshot.avgAqi ?? 0);

  return (
    <div className="min-h-screen bg-dark-background text-dark-on-surface">
      {/* Top Bar */}
      <header className="border-b border-dark-outline-variant bg-dark-surface-container-low px-4 sm:px-8 py-4">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="w-9 h-9 rounded-[12px] bg-primary text-on-primary flex items-center justify-center shrink-0"
              aria-label="ARAAP UB Нүүр хуудас"
            >
              <Wind className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[12px] text-dark-on-surface-variant">
                <Link href="/" className="hover:text-dark-on-surface">
                  ARAAP UB
                </Link>
                <span aria-hidden="true">/</span>
                <span className="text-dark-on-surface font-medium">Админ</span>
              </div>
              <h1 className="font-headline text-[18px] leading-[24px] font-semibold text-dark-on-surface truncate">
                Удирдлагын самбар ба Зарууд
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[13px] text-dark-on-surface-variant truncate max-w-[220px]">
              {user.email}
            </span>
            <button
              type="button"
              onClick={() => void loadAdminData()}
              disabled={loadingData}
              className="px-3 py-2 rounded-[10px] bg-dark-surface-container border border-dark-outline-variant text-[13px] font-medium inline-flex items-center gap-1.5 hover:bg-dark-surface-container-high transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`}
              />
              <span>Шинэчлэх</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-3.5 py-2 rounded-[10px] bg-dark-surface-container border border-dark-outline-variant text-[13px] font-medium inline-flex items-center gap-1.5 hover:border-danger/60 hover:text-danger transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Гарах</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-8 flex flex-col gap-8">
        {dataError && (
          <div className="p-4 rounded-[14px] bg-danger/15 border border-danger/40 text-danger text-[13px] flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{dataError}</span>
          </div>
        )}

        {/* Section 1: Dashboard */}
        <section aria-labelledby="admin-dashboard-heading" className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <h2
              id="admin-dashboard-heading"
              className="font-headline text-[18px] leading-[24px] font-semibold text-dark-on-surface"
            >
              1. Системийн төлөв (Dashboard)
            </h2>
            <span className="text-[12px] text-dark-on-surface-variant tabular-nums">
              {snapshot.weather
                ? `${Math.round(snapshot.weather.tempC)}°C (${snapshot.weather.cond}) · `
                : ''}
              {snapshot.stationCount} станц · 10 мин кэш
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* KPI 1: Current AQI */}
            <div className="rounded-[18px] bg-dark-surface-container border border-dark-outline-variant p-5 flex flex-col justify-between gap-2">
              <span className="text-[12px] font-medium text-dark-on-surface-variant">
                Одоогийн AQI
              </span>
              <p
                className={`font-display text-[32px] leading-[36px] font-bold tabular-nums ${
                  snapshot.avgAqi !== null
                    ? aqiMeta.textClass
                    : 'text-dark-on-surface'
                }`}
              >
                {snapshot.avgAqi !== null ? snapshot.avgAqi : '—'}
              </p>
            </div>

            {/* KPI 2: Level */}
            <div className="rounded-[18px] bg-dark-surface-container border border-dark-outline-variant p-5 flex flex-col justify-between gap-2">
              <span className="text-[12px] font-medium text-dark-on-surface-variant">
                Агаарын түвшин (Level)
              </span>
              <div className="flex items-center gap-2">
                <Wind className={`w-5 h-5 shrink-0 ${aqiMeta.textClass}`} />
                <p className="font-headline text-[20px] leading-[26px] font-semibold text-dark-on-surface truncate">
                  {snapshot.level}
                </p>
              </div>
            </div>

            {/* KPI 3: Updated At */}
            <div className="rounded-[18px] bg-dark-surface-container border border-dark-outline-variant p-5 flex flex-col justify-between gap-2">
              <span className="text-[12px] font-medium text-dark-on-surface-variant">
                Сүүлд шинэчилсэн цаг
              </span>
              <p className="font-mono text-[17px] leading-[24px] font-medium text-dark-on-surface tabular-nums">
                {formatDateTimeMn(snapshot.updatedAt)}
              </p>
            </div>

            {/* KPI 4: Readings Count */}
            <div className="rounded-[18px] bg-dark-surface-container border border-dark-outline-variant p-5 flex flex-col justify-between gap-2">
              <span className="text-[12px] font-medium text-dark-on-surface-variant">
                Нийт readings тоо
              </span>
              <div className="flex items-center gap-2">
                <Database className="w-5 h-5 text-primary shrink-0" />
                <p className="font-display text-[28px] leading-[32px] font-bold text-dark-on-surface tabular-nums">
                  {snapshot.readingsCount.toLocaleString('en-US')}
                </p>
              </div>
            </div>
          </div>

          {/* Latest AI Explanation */}
          <div className="rounded-[18px] bg-dark-surface-container border border-dark-outline-variant p-5 sm:p-6 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary shrink-0" />
                <h3 className="font-title text-[16px] font-semibold text-dark-on-surface">
                  Сүүлийн AI тайлбар
                </h3>
                {snapshot.aiExplanation && (
                  <span className="text-[12px] text-dark-on-surface-variant tabular-nums">
                    · AQI {snapshot.aiExplanation.aqi} ({snapshot.aiExplanation.level}) ·{' '}
                    {formatDateTimeMn(snapshot.aiExplanation.updatedAt)}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleRefreshAiExplanation}
                disabled={aiRefreshing}
                className="px-3.5 py-2 rounded-[10px] bg-primary hover:bg-primary/90 disabled:opacity-50 text-on-primary text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${aiRefreshing ? 'animate-spin' : ''}`}
                />
                <span>
                  {aiRefreshing
                    ? 'Үүсгэж байна...'
                    : snapshot.aiExplanation
                    ? 'AI тайлбар шинэчлэх'
                    : 'AI тайлбар үүсгэх'}
                </span>
              </button>
            </div>

            {aiError && (
              <p className="p-3 rounded-[10px] bg-danger/15 border border-danger/35 text-danger text-[13px]">
                {aiError}
              </p>
            )}

            {snapshot.aiExplanation ? (
              <p className="text-[14px] leading-[22px] text-dark-on-surface">
                {snapshot.aiExplanation.explanation}
              </p>
            ) : (
              <p className="text-[13px] text-dark-on-surface-variant">
                Хараахан хадгалагдсан AI тайлбар алга. &quot;AI тайлбар үүсгэх&quot; товч дарж одоогийн WAQI өгөгдлөөр үүсгэнэ үү.
              </p>
            )}
          </div>
        </section>

        {/* Section 2: Зарууд Table */}
        <section aria-labelledby="admin-ads-heading" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2
                id="admin-ads-heading"
                className="font-headline text-[18px] leading-[24px] font-semibold text-dark-on-surface"
              >
                2. Зарууд ({sortedAds.length})
              </h2>
              <p className="text-[13px] text-dark-on-surface-variant mt-0.5">
                CTR (clicks / views %)-ээр эрэмбэлэгдсэн · Зар устгахгүй, идэвхгүй болгоно
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Status Filter */}
              <div className="flex items-center gap-1 p-1 rounded-[12px] bg-dark-surface-container border border-dark-outline-variant">
                {(
                  [
                    { id: 'all', label: 'Бүгд' },
                    { id: 'active', label: 'Идэвхтэй' },
                    { id: 'inactive', label: 'Идэвхгүй' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-[8px] text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      statusFilter === tab.id
                        ? 'bg-primary text-on-primary'
                        : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* CTR Sort Toggle */}
              <button
                type="button"
                onClick={() =>
                  setCtrSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))
                }
                className="px-3.5 py-2 rounded-[10px] bg-dark-surface-container border border-dark-outline-variant text-[13px] font-medium inline-flex items-center gap-1.5 hover:bg-dark-surface-container-high transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowDownUp className="w-3.5 h-3.5 text-primary" />
                <span>
                  CTR ({ctrSortOrder === 'desc' ? 'Өндөр → Бага' : 'Бага → Өндөр'})
                </span>
              </button>

              {/* Create Ad Button */}
              <button
                type="button"
                onClick={openCreateModal}
                className="px-4 py-2 rounded-[10px] bg-primary hover:bg-primary/90 text-on-primary text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Зар нэмэх</span>
              </button>
            </div>
          </div>

          <div className="rounded-[18px] bg-dark-surface-container border border-dark-outline-variant overflow-hidden">
            {loadingData && ads.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-dark-on-surface-variant">
                Заруудын мэдээллийг ачаалж байна...
              </div>
            ) : sortedAds.length === 0 ? (
              <div className="p-10 text-center flex flex-col items-center gap-3">
                <p className="text-[14px] text-dark-on-surface-variant">
                  Одоогоор бүртгэлтэй зар алга байна.
                </p>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="px-4 py-2 rounded-[10px] bg-primary hover:bg-primary/90 text-on-primary text-[13px] font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Анхны зар нэмэх</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-dark-outline-variant bg-dark-surface-container-low text-[12px] font-medium text-dark-on-surface-variant">
                      <th className="py-3.5 px-4">Хамтрагч</th>
                      <th className="py-3.5 px-4">Гарчиг</th>
                      <th className="py-3.5 px-4">Levels</th>
                      <th className="py-3.5 px-4">Төлөв</th>
                      <th className="py-3.5 px-4 text-right">Views</th>
                      <th className="py-3.5 px-4 text-right">Clicks</th>
                      <th className="py-3.5 px-4 text-right">CTR (%)</th>
                      <th className="py-3.5 px-4 text-right">Үйлдэл</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-dark-outline-variant/60 text-[13px]">
                    {sortedAds.map((ad) => (
                      <tr
                        key={ad.id}
                        className="hover:bg-dark-surface-container-high/45 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <AdThumbnail src={ad.imageUrl} alt={ad.partner} />
                            <span className="font-semibold text-dark-on-surface whitespace-nowrap">
                              {ad.partner}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 max-w-[260px]">
                          <p className="font-medium text-dark-on-surface truncate">
                            {ad.title}
                          </p>
                          {isValidHttpUrl(ad.link) && (
                            <a
                              href={ad.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-rainy-accent hover:underline mt-0.5 max-w-full truncate"
                            >
                              <span className="truncate">{ad.link}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          )}
                        </td>

                        <td className="py-3.5 px-4 max-w-[240px]">
                          <span className="text-[12px] text-dark-on-surface-variant leading-[18px]">
                            {ad.levels.join(' · ')}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {ad.active ? (
                            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-success">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Идэвхтэй</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-dark-on-surface-variant">
                              <PauseCircle className="w-3.5 h-3.5" />
                              <span>Идэвхгүй</span>
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-dark-on-surface">
                          {ad.views.toLocaleString('en-US')}
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-dark-on-surface">
                          {ad.clicks.toLocaleString('en-US')}
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-rainy-accent">
                          {ad.ctr.toFixed(2)}%
                        </td>

                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(ad)}
                              className="px-2.5 py-1.5 rounded-lg bg-dark-surface-container-low border border-dark-outline-variant text-[12px] font-medium text-dark-on-surface hover:border-primary/70 inline-flex items-center gap-1 transition-colors"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Засах</span>
                            </button>

                            <button
                              type="button"
                              disabled={togglingAdId === ad.id}
                              onClick={() => void handleToggleAdActive(ad)}
                              className={`px-2.5 py-1.5 rounded-lg border text-[12px] font-medium inline-flex items-center gap-1 transition-colors disabled:opacity-50 ${
                                ad.active
                                  ? 'bg-dark-surface-container-low border-dark-outline-variant text-warning hover:border-warning/60'
                                  : 'bg-dark-surface-container-low border-dark-outline-variant text-success hover:border-success/60'
                              }`}
                            >
                              {ad.active ? (
                                <>
                                  <PauseCircle className="w-3.5 h-3.5" />
                                  <span>Идэвхгүй болгох</span>
                                </>
                              ) : (
                                <>
                                  <PlayCircle className="w-3.5 h-3.5" />
                                  <span>Идэвхжүүлэх</span>
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Section 3: Create / Edit Ad Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ad-modal-title"
        >
          <div className="w-full max-w-lg rounded-[22px] bg-dark-surface-container border border-dark-outline-variant shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-dark-outline-variant flex items-center justify-between gap-3">
              <h3
                id="ad-modal-title"
                className="font-headline text-[17px] font-semibold text-dark-on-surface"
              >
                {editingAd ? 'Зар засах' : 'Шинэ зар нэмэх'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Хаах"
                className="p-1.5 rounded-lg text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container-high"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveAd}
              className="p-6 overflow-y-auto flex flex-col gap-4"
            >
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="ad-partner"
                  className="text-[13px] font-medium text-dark-on-surface"
                >
                  Хамтрагч (Partner)
                </label>
                <input
                  id="ad-partner"
                  type="text"
                  required
                  maxLength={120}
                  value={formState.partner}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, partner: e.target.value }))
                  }
                  placeholder="Жишээ: Xiaomi Mongolia"
                  className="px-3.5 py-2.5 rounded-[12px] bg-dark-surface-container-low border border-dark-outline-variant text-[14px] text-dark-on-surface placeholder:text-dark-outline focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="ad-title"
                  className="text-[13px] font-medium text-dark-on-surface"
                >
                  Гарчиг (Title)
                </label>
                <input
                  id="ad-title"
                  type="text"
                  required
                  maxLength={160}
                  value={formState.title}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, title: e.target.value }))
                  }
                  placeholder="Жишээ: Smart Air Purifier 4 — Өвлийн хямдрал"
                  className="px-3.5 py-2.5 rounded-[12px] bg-dark-surface-container-low border border-dark-outline-variant text-[14px] text-dark-on-surface placeholder:text-dark-outline focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="ad-image-url"
                  className="text-[13px] font-medium text-dark-on-surface"
                >
                  Image URL
                </label>
                <input
                  id="ad-image-url"
                  type="url"
                  required
                  maxLength={500}
                  value={formState.imageUrl}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, imageUrl: e.target.value }))
                  }
                  placeholder="https://example.com/banner.jpg"
                  className="px-3.5 py-2.5 rounded-[12px] bg-dark-surface-container-low border border-dark-outline-variant text-[14px] text-dark-on-surface placeholder:text-dark-outline focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="ad-link"
                  className="text-[13px] font-medium text-dark-on-surface"
                >
                  Холбоос (Link — заавал биш)
                </label>
                <input
                  id="ad-link"
                  type="url"
                  maxLength={500}
                  value={formState.link}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, link: e.target.value }))
                  }
                  placeholder="https://example.com/offer (хоосон бол постер руу орно)"
                  className="px-3.5 py-2.5 rounded-[12px] bg-dark-surface-container-low border border-dark-outline-variant text-[14px] text-dark-on-surface placeholder:text-dark-outline focus:outline-none focus:border-primary"
                />
              </div>

              {/* Levels (Checkbox) */}
              <fieldset className="flex flex-col gap-2">
                <legend className="text-[13px] font-medium text-dark-on-surface">
                  Харагдах AQI түвшин (Levels)
                </legend>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {AQI_LEVEL_OPTIONS.map((lvl) => {
                    const checked = formState.levels.includes(lvl);
                    return (
                      <label
                        key={lvl}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-[10px] border text-[13px] cursor-pointer transition-colors ${
                          checked
                            ? 'bg-primary/15 border-primary/60 text-dark-on-surface'
                            : 'bg-dark-surface-container-low border-dark-outline-variant text-dark-on-surface-variant'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleLevelCheckbox(lvl)}
                          className="w-4 h-4 accent-primary rounded"
                        />
                        <span className="truncate">{lvl}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {/* Active Toggle */}
              <div className="flex items-center justify-between gap-4 py-2 px-3.5 rounded-[12px] bg-dark-surface-container-low border border-dark-outline-variant">
                <div>
                  <p className="text-[13px] font-medium text-dark-on-surface">
                    Идэвхтэй эсэх (Active)
                  </p>
                  <p className="text-[11px] text-dark-on-surface-variant">
                    Устгахын оронд идэвхгүй болгож хадгална
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={formState.active}
                  onClick={() =>
                    setFormState((p) => ({ ...p, active: !p.active }))
                  }
                  className={`relative w-12 h-7 rounded-full transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    formState.active ? 'bg-primary' : 'bg-dark-outline'
                  }`}
                >
                  <span
                    className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white transition-transform ${
                      formState.active ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Read-only Views & Clicks notice */}
              <div className="px-3.5 py-2.5 rounded-[12px] bg-dark-surface-container-low/60 border border-dark-outline-variant/60 text-[12px] text-dark-on-surface-variant flex items-center justify-between tabular-nums">
                <span>
                  {editingAd
                    ? `Views: ${editingAd.views} · Clicks: ${editingAd.clicks} · CTR: ${editingAd.ctr.toFixed(
                        2
                      )}%`
                    : 'Views: 0 · Clicks: 0 (автомат тоолуур)'}
                </span>
                <span className="text-[11px]">Гараар засахгүй</span>
              </div>

              {formError && (
                <p className="p-3 rounded-[10px] bg-danger/15 border border-danger/40 text-danger text-[13px]">
                  {formError}
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-[10px] bg-dark-surface-container-low border border-dark-outline-variant text-[13px] font-medium text-dark-on-surface hover:bg-dark-surface-container-high"
                >
                  Болих
                </button>
                <button
                  type="submit"
                  disabled={savingAd}
                  className="px-5 py-2 rounded-[10px] bg-primary hover:bg-primary/90 disabled:opacity-50 text-on-primary text-[13px] font-semibold"
                >
                  {savingAd ? 'Хадгалж байна...' : 'Хадгалах'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
