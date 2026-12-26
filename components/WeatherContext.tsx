'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { testConnection } from '@/lib/firebase-lite';
import {
  buildConsistentHourly,
  buildConsistentWeekly,
  CITIES,
  CityLocation,
  DailyForecastItem,
  formatUbUpdatedMeta,
  GEAR_PRODUCTS,
  GearProduct,
  HourlyPoint,
  NavSection,
  TempUnit,
  usAqiToPm25,
  WEATHER_THEMES,
  WeatherThemeKey,
  WindUnit,
} from '@/lib/weather-data';

export interface WaqiStation {
  uid: number;
  name: string;
  lat: number;
  lon: number;
  aqi: number;
  level: string;
  time: string;
}

export interface LiveWeatherSnapshot {
  tempC: number;
  feelsLikeC: number;
  highC: number;
  lowC: number;
  humid: number;
  windKmh: number;
  windDir: string;
  cond: string;
  uv: string;
  sunrise: string;
  sunset: string;
  theme: WeatherThemeKey;
}

export interface AirFeedState {
  loading: boolean;
  configured: boolean;
  source: 'cache' | 'waqi' | null;
  stations: WaqiStation[];
  avgAqi: number | null;
  level: string | null;
  cleanest3: WaqiStation[];
  dirtiest3: WaqiStation[];
  weather: LiveWeatherSnapshot | null;
  updatedAt: string | null;
  error: string | null;
}

export interface CartItem {
  product: GearProduct;
  quantity: number;
}

interface WeatherContextValue {
  activeNav: NavSection;
  setActiveNav: (nav: NavSection) => void;
  activeCity: CityLocation;
  selectCity: (cityId: string) => void;
  activeTheme: WeatherThemeKey;
  applyTheme: (theme: WeatherThemeKey) => void;
  isThemeOverride: boolean;
  savedCityIds: string[];
  toggleSavedCity: (cityId: string) => void;
  savedCities: CityLocation[];
  tempUnit: TempUnit;
  setTempUnit: (unit: TempUnit) => void;
  windUnit: WindUnit;
  setWindUnit: (unit: WindUnit) => void;
  isDarkMode: boolean;
  setIsDarkMode: (dark: boolean) => void;
  aqiAlertThreshold: number;
  setAqiAlertThreshold: (val: number) => void;
  alertsEnabled: {
    smog: boolean;
    frost: boolean;
    morningDigest: boolean;
  };
  toggleAlertSetting: (key: 'smog' | 'frost' | 'morningDigest') => void;
  cart: CartItem[];
  addToCart: (productId: string) => void;
  updateCartQty: (productId: string, delta: number) => void;
  clearCart: () => void;
  lastUpdatedLabel: string;
  updatedMeta: {
    dateTimeLabel: string;
    relativeLabel: string | null;
    isStale: boolean;
  };
  refreshTimestamp: () => void;
  airFeed: AirFeedState;
  effectiveHourly: HourlyPoint[];
  effectiveWeekly: DailyForecastItem[];
  effectiveSnapshot: {
    tempC: number;
    feelsLikeC: number;
    highC: number;
    lowC: number;
    cond: string;
    windKmh: number;
    humid: number;
    aqi: number;
    pm25: number;
    isPm25Estimated: boolean;
    pm10: number;
    no2: number;
    o3: number;
    uv: string;
    sunrise: string;
    sunset: string;
    advice: string;
  };
}

const AUTO_REFRESH_MS = 10 * 60 * 1000; // 10 minutes
const VALID_THEME_KEYS = new Set<WeatherThemeKey>([
  'sunny',
  'cloudy',
  'rainy',
  'snowy',
  'stormy',
  'night',
]);

function parseWeatherSnapshot(raw: unknown): LiveWeatherSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const w = raw as Record<string, unknown>;
  const tempC = Number(w.tempC);
  const feelsLikeC = Number(w.feelsLikeC);
  const highC = Number(w.highC);
  const lowC = Number(w.lowC);
  const humid = Number(w.humid);
  const windKmh = Number(w.windKmh);

  if (
    !Number.isFinite(tempC) ||
    !Number.isFinite(feelsLikeC) ||
    !Number.isFinite(highC) ||
    !Number.isFinite(lowC) ||
    !Number.isFinite(humid) ||
    !Number.isFinite(windKmh)
  ) {
    return null;
  }

  const theme =
    typeof w.theme === 'string' && VALID_THEME_KEYS.has(w.theme as WeatherThemeKey)
      ? (w.theme as WeatherThemeKey)
      : 'cloudy';

  return {
    tempC,
    feelsLikeC,
    highC,
    lowC,
    humid,
    windKmh,
    windDir: typeof w.windDir === 'string' && w.windDir ? w.windDir : 'Баруун хойд',
    cond: typeof w.cond === 'string' && w.cond ? w.cond : 'Цэлмэг',
    uv: typeof w.uv === 'string' && w.uv ? w.uv : '2 Бага',
    sunrise: typeof w.sunrise === 'string' && w.sunrise ? w.sunrise : '07:42',
    sunset: typeof w.sunset === 'string' && w.sunset ? w.sunset : '17:30',
    theme,
  };
}

function getDynamicAqiAdvice(aqi: number): string {
  if (aqi <= 50) {
    return 'Агаарын чанар сайн байна. Гадаа спортоор хичээллэх, салхилахад тохиромжтой.';
  }
  if (aqi <= 100) {
    return 'Агаарын чанар дунд зэрэг. Хэт мэдрэг хүмүүс гадаа удаан ачаалал авахаас зайлсхийнэ үү.';
  }
  if (aqi <= 150) {
    return 'Мэдрэг бүлгийн хүмүүст тохиромжгүй. Гадаа удаан гүйх бол амны хаалт зүүхийг зөвлөнө.';
  }
  if (aqi <= 200) {
    return 'Агаарын бохирдол их байна. Гадаа идэвхтэй дасгал хөдөлгөөнөө багасгаж, KN95 маск зүүнэ үү.';
  }
  return 'Агаарын бохирдол аюултай түвшинд хүрлээ. Цонхоо хааж, агаар цэвэршүүлэгч ашиглана уу.';
}

const WeatherContext = createContext<WeatherContextValue | null>(null);

export function WeatherProvider({ children }: { children: React.ReactNode }) {
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [activeCityId, setActiveCityId] = useState<string>('ulaanbaatar');
  const [activeTheme, setActiveTheme] = useState<WeatherThemeKey>('sunny');
  const [isThemeOverride, setIsThemeOverride] = useState<boolean>(false);
  const [savedCityIds, setSavedCityIds] = useState<string[]>([
    'ulaanbaatar',
    'bayankhoshuu',
    'zaisan',
  ]);
  const [tempUnit, setTempUnit] = useState<TempUnit>('C');
  const [windUnit, setWindUnit] = useState<WindUnit>('kmh');
  const [isDarkMode, setIsDarkMode] = useState<boolean>(true);
  const [aqiAlertThreshold, setAqiAlertThreshold] = useState<number>(150);
  const [alertsEnabled, setAlertsEnabled] = useState({
    smog: true,
    frost: true,
    morningDigest: false,
  });
  const [cart, setCart] = useState<CartItem[]>([
    { product: GEAR_PRODUCTS[1], quantity: 1 },
  ]);
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState<string>('Ачаалж байна...');
  const [airFeed, setAirFeed] = useState<AirFeedState>({
    loading: true,
    configured: true,
    source: null,
    stations: [],
    avgAqi: null,
    level: null,
    cleanest3: [],
    dirtiest3: [],
    weather: null,
    updatedAt: null,
    error: null,
  });

  const activeCityIdRef = useRef<string>('ulaanbaatar');
  const isThemeOverrideRef = useRef<boolean>(false);

  useEffect(() => {
    activeCityIdRef.current = activeCityId;
  }, [activeCityId]);

  useEffect(() => {
    isThemeOverrideRef.current = isThemeOverride;
  }, [isThemeOverride]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDarkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDarkMode]);

  const applyServerPayload = useCallback(
    (resOk: boolean, data: Record<string, unknown>) => {
      if (!resOk) {
        setAirFeed((prev) => ({
          loading: false,
          configured: Boolean(data?.configured),
          source: prev.source,
          stations: prev.stations,
          avgAqi: prev.avgAqi,
          level: prev.level,
          cleanest3: prev.cleanest3,
          dirtiest3: prev.dirtiest3,
          weather: prev.weather,
          updatedAt: prev.updatedAt,
          error:
            typeof data?.error === 'string' && data.error
              ? data.error
              : 'Агаарын чанарын өгөгдөл татаж чадсангүй.',
        }));
        return;
      }

      const updatedIso = typeof data.updatedAt === 'string' ? data.updatedAt : '';
      if (updatedIso) {
        const meta = formatUbUpdatedMeta(updatedIso, false);
        setLastUpdatedLabel(meta.dateTimeLabel);
      }

      const parsedWeather = parseWeatherSnapshot(data.weather);
      if (
        parsedWeather &&
        activeCityIdRef.current === 'ulaanbaatar' &&
        !isThemeOverrideRef.current
      ) {
        setActiveTheme(parsedWeather.theme);
      }

      setAirFeed({
        loading: false,
        configured: true,
        source: data.source === 'cache' || data.source === 'waqi' ? data.source : null,
        stations: Array.isArray(data.stations) ? (data.stations as WaqiStation[]) : [],
        avgAqi: typeof data.avgAqi === 'number' ? data.avgAqi : null,
        level: typeof data.level === 'string' ? data.level : null,
        cleanest3: Array.isArray(data.cleanest3) ? (data.cleanest3 as WaqiStation[]) : [],
        dirtiest3: Array.isArray(data.dirtiest3) ? (data.dirtiest3 as WaqiStation[]) : [],
        weather: parsedWeather,
        updatedAt: updatedIso || null,
        error: null,
      });
    },
    []
  );

  const fetchAirFromServer = useCallback(
    async (showLoading = true) => {
      if (showLoading) {
        setAirFeed((prev) => ({ ...prev, loading: true, error: null }));
      }
      try {
        const res = await fetch('/api/air', { cache: 'no-store' });
        const data = (await res.json()) as Record<string, unknown>;
        applyServerPayload(res.ok, data);
      } catch {
        setAirFeed((prev) => ({
          ...prev,
          loading: false,
          error: 'Сервертэй холбогдоход алдаа гарлаа.',
        }));
      }
    },
    [applyServerPayload]
  );

  // Initial load of weather + air quality
  useEffect(() => {
    testConnection();
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/air', { cache: 'no-store' });
        const data = (await res.json()) as Record<string, unknown>;
        if (!active) return;
        applyServerPayload(res.ok, data);
      } catch {
        if (!active) return;
        setAirFeed((prev) => ({
          ...prev,
          loading: false,
          error: 'Сервертэй холбогдоход алдаа гарлаа.',
        }));
      }
    })();

    return () => {
      active = false;
    };
  }, [applyServerPayload]);

  // Automatic 10-minute refresh loop (pauses when tab is hidden)
  const lastUpdatedIso = airFeed.updatedAt;
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (!document.hidden) {
        void fetchAirFromServer(false);
      }
    }, AUTO_REFRESH_MS);

    const handleVisibilityChange = () => {
      if (document.hidden) return;
      const lastMs = lastUpdatedIso ? Date.parse(lastUpdatedIso) : 0;
      if (!lastMs || Number.isNaN(lastMs) || Date.now() - lastMs >= AUTO_REFRESH_MS) {
        void fetchAirFromServer(false);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [fetchAirFromServer, lastUpdatedIso]);

  const activeCity = useMemo(
    () => CITIES.find((c) => c.id === activeCityId) ?? CITIES[0],
    [activeCityId]
  );

  const savedCities = useMemo(
    () =>
      savedCityIds
        .map((id) => CITIES.find((c) => c.id === id))
        .filter((c): c is CityLocation => Boolean(c)),
    [savedCityIds]
  );

  const selectCity = (cityId: string) => {
    const city = CITIES.find((c) => c.id === cityId);
    if (!city) return;
    setActiveCityId(cityId);
    setActiveTheme(
      cityId === 'ulaanbaatar' && airFeed.weather
        ? airFeed.weather.theme
        : city.defaultTheme
    );
    setIsThemeOverride(false);
  };

  const applyTheme = (theme: WeatherThemeKey) => {
    setActiveTheme(theme);
    setIsThemeOverride(true);
  };

  const toggleSavedCity = (cityId: string) => {
    setSavedCityIds((prev) =>
      prev.includes(cityId) ? prev.filter((id) => id !== cityId) : [...prev, cityId]
    );
  };

  const toggleAlertSetting = (key: 'smog' | 'frost' | 'morningDigest') => {
    setAlertsEnabled((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const addToCart = (productId: string) => {
    const product = GEAR_PRODUCTS.find((p) => p.id === productId);
    if (!product) return;
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === productId);
      if (existing) {
        return prev.map((item) =>
          item.product.id === productId
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.product.id === productId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const clearCart = () => setCart([]);

  const refreshTimestamp = () => {
    void fetchAirFromServer();
  };

  const updatedMeta = useMemo(
    () => formatUbUpdatedMeta(airFeed.updatedAt, airFeed.loading),
    [airFeed.updatedAt, airFeed.loading]
  );

  const effectiveSnapshot = useMemo(() => {
    if (isThemeOverride) {
      const preset = WEATHER_THEMES[activeTheme];
      return {
        tempC: preset.tempC,
        feelsLikeC: preset.feelsLikeC,
        highC: preset.highC,
        lowC: preset.lowC,
        cond: preset.cond,
        windKmh: preset.windKmh,
        humid: preset.humid,
        aqi: preset.aqi,
        pm25: preset.pm25,
        isPm25Estimated: false,
        pm10: preset.pm10,
        no2: preset.no2,
        o3: preset.o3,
        uv: preset.uv,
        sunrise: preset.sunrise,
        sunset: activeCity.sunset,
        advice: preset.advice,
      };
    }

    const isUbLive = activeCity.id === 'ulaanbaatar';
    const hasLiveAqi = isUbLive && airFeed.avgAqi !== null && airFeed.avgAqi > 0;
    const liveCityAqi = hasLiveAqi ? (airFeed.avgAqi as number) : activeCity.aqi;
    const liveWeather = isUbLive ? airFeed.weather : null;
    const tempC = liveWeather ? liveWeather.tempC : activeCity.tempC;
    const highC = Math.max(tempC, liveWeather ? liveWeather.highC : activeCity.highC);
    const lowC = Math.min(tempC, liveWeather ? liveWeather.lowC : activeCity.lowC);

    return {
      tempC,
      feelsLikeC: liveWeather ? liveWeather.feelsLikeC : activeCity.feelsLikeC,
      highC,
      lowC,
      cond: liveWeather ? liveWeather.cond : activeCity.cond,
      windKmh: liveWeather ? liveWeather.windKmh : activeCity.windKmh,
      humid: liveWeather ? liveWeather.humid : activeCity.humid,
      aqi: liveCityAqi,
      pm25: hasLiveAqi ? usAqiToPm25(liveCityAqi) : activeCity.pm25,
      isPm25Estimated: hasLiveAqi,
      pm10: activeCity.pm10,
      no2: activeCity.no2,
      o3: activeCity.o3,
      uv: liveWeather ? liveWeather.uv : activeCity.uv,
      sunrise: liveWeather ? liveWeather.sunrise : activeCity.sunrise,
      sunset: liveWeather ? liveWeather.sunset : activeCity.sunset,
      advice: hasLiveAqi ? getDynamicAqiAdvice(liveCityAqi) : activeCity.advice,
    };
  }, [activeCity, activeTheme, isThemeOverride, airFeed.avgAqi, airFeed.weather]);

  const referenceDate = useMemo(() => {
    if (!airFeed.updatedAt) return undefined;
    const d = new Date(airFeed.updatedAt);
    return Number.isNaN(d.getTime()) ? undefined : d;
  }, [airFeed.updatedAt]);

  const effectiveHourly = useMemo(
    () =>
      buildConsistentHourly({
        baseTemp: effectiveSnapshot.tempC,
        lowC: effectiveSnapshot.lowC,
        highC: effectiveSnapshot.highC,
        baseAqi: effectiveSnapshot.aqi,
        baseWind: effectiveSnapshot.windKmh,
        baseHumid: effectiveSnapshot.humid,
        baseCond: effectiveSnapshot.cond,
        theme: activeTheme,
        referenceDate,
      }),
    [effectiveSnapshot, activeTheme, referenceDate]
  );

  const effectiveWeekly = useMemo(
    () =>
      buildConsistentWeekly({
        baseLow: effectiveSnapshot.lowC,
        baseHigh: effectiveSnapshot.highC,
        baseAqi: effectiveSnapshot.aqi,
        baseCond: effectiveSnapshot.cond,
        baseTheme: activeTheme,
        baseWind: effectiveSnapshot.windKmh,
        baseHumid: effectiveSnapshot.humid,
        baseUv: effectiveSnapshot.uv,
        sunrise: effectiveSnapshot.sunrise,
        sunset: effectiveSnapshot.sunset,
        referenceDate,
      }),
    [effectiveSnapshot, activeTheme, referenceDate]
  );

  return (
    <WeatherContext.Provider
      value={{
        activeNav,
        setActiveNav,
        activeCity,
        selectCity,
        activeTheme,
        applyTheme,
        isThemeOverride,
        savedCityIds,
        toggleSavedCity,
        savedCities,
        tempUnit,
        setTempUnit,
        windUnit,
        setWindUnit,
        isDarkMode,
        setIsDarkMode,
        aqiAlertThreshold,
        setAqiAlertThreshold,
        alertsEnabled,
        toggleAlertSetting,
        cart,
        addToCart,
        updateCartQty,
        clearCart,
        lastUpdatedLabel,
        updatedMeta,
        refreshTimestamp,
        airFeed,
        effectiveHourly,
        effectiveWeekly,
        effectiveSnapshot,
      }}
    >
      {children}
    </WeatherContext.Provider>
  );
}

export function useWeather() {
  const ctx = useContext(WeatherContext);
  if (!ctx) {
    throw new Error('useWeather must be used inside WeatherProvider');
  }
  return ctx;
}
