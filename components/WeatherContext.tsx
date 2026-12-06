'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { testConnection } from '@/firebase';
import {
  CITIES,
  CityLocation,
  GEAR_PRODUCTS,
  GearProduct,
  NavSection,
  TempUnit,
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

export interface ReadingHistoryPoint {
  at: string;
  avgAqi: number;
  level: string;
  stationCount: number;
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
  history24h: ReadingHistoryPoint[];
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
  refreshTimestamp: () => void;
  airFeed: AirFeedState;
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
    pm10: number;
    no2: number;
    o3: number;
    uv: string;
    sunrise: string;
    advice: string;
  };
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
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState<string>('18:30');
  const [airFeed, setAirFeed] = useState<AirFeedState>({
    loading: true,
    configured: true,
    source: null,
    stations: [],
    avgAqi: null,
    level: null,
    cleanest3: [],
    dirtiest3: [],
    history24h: [],
    updatedAt: null,
    error: null,
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDarkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDarkMode]);

  const fetchAirFromServer = useCallback(async (showLoading = true) => {
    if (showLoading) {
      setAirFeed((prev) => ({ ...prev, loading: true, error: null }));
    }
    try {
      const res = await fetch('/api/air', { cache: 'no-store' });
      const data = await res.json();

      if (!res.ok) {
        setAirFeed({
          loading: false,
          configured: Boolean(data?.configured),
          source: null,
          stations: [],
          avgAqi: null,
          level: null,
          cleanest3: [],
          dirtiest3: [],
          history24h: [],
          updatedAt: null,
          error: data?.error || 'Агаарын чанарын өгөгдөл татаж чадсангүй.',
        });
        return;
      }

      const updatedIso = typeof data.updatedAt === 'string' ? data.updatedAt : '';
      if (updatedIso) {
        const dt = new Date(updatedIso);
        if (!Number.isNaN(dt.getTime())) {
          const hh = String(dt.getHours()).padStart(2, '0');
          const mm = String(dt.getMinutes()).padStart(2, '0');
          setLastUpdatedLabel(`${hh}:${mm}`);
        }
      }

      setAirFeed({
        loading: false,
        configured: true,
        source: data.source === 'cache' || data.source === 'waqi' ? data.source : null,
        stations: Array.isArray(data.stations) ? data.stations : [],
        avgAqi: typeof data.avgAqi === 'number' ? data.avgAqi : null,
        level: typeof data.level === 'string' ? data.level : null,
        cleanest3: Array.isArray(data.cleanest3) ? data.cleanest3 : [],
        dirtiest3: Array.isArray(data.dirtiest3) ? data.dirtiest3 : [],
        history24h: Array.isArray(data.history24h) ? data.history24h : [],
        updatedAt: updatedIso || null,
        error: null,
      });
    } catch {
      setAirFeed((prev) => ({
        ...prev,
        loading: false,
        error: 'Сервертэй холбогдоход алдаа гарлаа.',
      }));
    }
  }, []);

  useEffect(() => {
    testConnection();
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/air', { cache: 'no-store' });
        const data = await res.json();
        if (!active) return;

        if (!res.ok) {
          setAirFeed({
            loading: false,
            configured: Boolean(data?.configured),
            source: null,
            stations: [],
            avgAqi: null,
            level: null,
            cleanest3: [],
            dirtiest3: [],
            history24h: [],
            updatedAt: null,
            error: data?.error || 'Агаарын чанарын өгөгдөл татаж чадсангүй.',
          });
          return;
        }

        const updatedIso = typeof data.updatedAt === 'string' ? data.updatedAt : '';
        if (updatedIso) {
          const dt = new Date(updatedIso);
          if (!Number.isNaN(dt.getTime())) {
            const hh = String(dt.getHours()).padStart(2, '0');
            const mm = String(dt.getMinutes()).padStart(2, '0');
            setLastUpdatedLabel(`${hh}:${mm}`);
          }
        }

        setAirFeed({
          loading: false,
          configured: true,
          source: data.source === 'cache' || data.source === 'waqi' ? data.source : null,
          stations: Array.isArray(data.stations) ? data.stations : [],
          avgAqi: typeof data.avgAqi === 'number' ? data.avgAqi : null,
          level: typeof data.level === 'string' ? data.level : null,
          cleanest3: Array.isArray(data.cleanest3) ? data.cleanest3 : [],
          dirtiest3: Array.isArray(data.dirtiest3) ? data.dirtiest3 : [],
          history24h: Array.isArray(data.history24h) ? data.history24h : [],
          updatedAt: updatedIso || null,
          error: null,
        });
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
  }, []);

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
    setActiveTheme(city.defaultTheme);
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
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    setLastUpdatedLabel(`${hh}:${mm}`);
    fetchAirFromServer();
  };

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
        pm10: preset.pm10,
        no2: preset.no2,
        o3: preset.o3,
        uv: preset.uv,
        sunrise: preset.sunrise,
        advice: preset.advice,
      };
    }

    const liveCityAqi =
      activeCity.id === 'ulaanbaatar' && airFeed.avgAqi !== null && airFeed.avgAqi > 0
        ? airFeed.avgAqi
        : activeCity.aqi;

    return {
      tempC: activeCity.tempC,
      feelsLikeC: activeCity.feelsLikeC,
      highC: activeCity.highC,
      lowC: activeCity.lowC,
      cond: activeCity.cond,
      windKmh: activeCity.windKmh,
      humid: activeCity.humid,
      aqi: liveCityAqi,
      pm25: activeCity.pm25,
      pm10: activeCity.pm10,
      no2: activeCity.no2,
      o3: activeCity.o3,
      uv: activeCity.uv,
      sunrise: activeCity.sunrise,
      advice: activeCity.advice,
    };
  }, [activeCity, activeTheme, isThemeOverride, airFeed.avgAqi]);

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
        refreshTimestamp,
        airFeed,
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
