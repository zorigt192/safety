'use client';

import React from 'react';
import { Bell, Moon, Sun, Thermometer, Wind } from 'lucide-react';
import { useWeather } from '@/components/WeatherContext';
import { NotificationSettingsSection } from '@/components/NotificationSettingsSection';

export function SettingsView() {
  const {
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
  } = useWeather();

  return (
    <div className="p-4 sm:p-8 flex flex-col gap-6 max-w-4xl">
      <div>
        <h2 className="font-headline text-[24px] leading-[30px] font-semibold text-light-on-surface dark:text-dark-on-surface">
          Системийн тохиргоо
        </h2>
        <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
          Хэмжилтийн нэгж, харагдах горим болон сэрэмжлүүлгийн хязгаарыг тохируулна уу
        </p>
      </div>

      {/* Web Push Notification Settings (Supabase + VAPID) */}
      <NotificationSettingsSection />

      {/* Appearance & Units */}
      <section className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
        {/* Dark / Light Theme */}
        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {isDarkMode ? (
              <Moon className="w-5 h-5 text-night-accent" />
            ) : (
              <Sun className="w-5 h-5 text-sunny-accent" />
            )}
            <div>
              <h3 className="text-[15px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                Дэлгэцийн өнгөний горим
              </h3>
              <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Шөнийн эсвэл өдрийн гэрэлтүүлэгт тохируулах
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-[12px] bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
            <button
              type="button"
              onClick={() => setIsDarkMode(true)}
              className={`px-3 py-1.5 rounded-[8px] text-[13px] font-medium transition-colors ${
                isDarkMode
                  ? 'bg-primary text-on-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              Харанхуй
            </button>
            <button
              type="button"
              onClick={() => setIsDarkMode(false)}
              className={`px-3 py-1.5 rounded-[8px] text-[13px] font-medium transition-colors ${
                !isDarkMode
                  ? 'bg-primary text-on-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              Гэгээлэг
            </button>
          </div>
        </div>

        {/* Temperature Unit */}
        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Thermometer className="w-5 h-5 text-primary dark:text-rainy-accent" />
            <div>
              <h3 className="text-[15px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                Температурын нэгж
              </h3>
              <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Цельс (°C) эсвэл Фаренгейт (°F)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-[12px] bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
            <button
              type="button"
              onClick={() => setTempUnit('C')}
              className={`px-3 py-1.5 rounded-[8px] text-[13px] font-medium transition-colors ${
                tempUnit === 'C'
                  ? 'bg-primary text-on-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              °C (Цельс)
            </button>
            <button
              type="button"
              onClick={() => setTempUnit('F')}
              className={`px-3 py-1.5 rounded-[8px] text-[13px] font-medium transition-colors ${
                tempUnit === 'F'
                  ? 'bg-primary text-on-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              °F (Фаренгейт)
            </button>
          </div>
        </div>

        {/* Wind Speed Unit */}
        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Wind className="w-5 h-5 text-primary dark:text-rainy-accent" />
            <div>
              <h3 className="text-[15px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                Салхины хурдны нэгж
              </h3>
              <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Цагт туулах километр эсвэл секундэд метр
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-[12px] bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
            <button
              type="button"
              onClick={() => setWindUnit('kmh')}
              className={`px-3 py-1.5 rounded-[8px] text-[13px] font-medium transition-colors ${
                windUnit === 'kmh'
                  ? 'bg-primary text-on-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              км/ц
            </button>
            <button
              type="button"
              onClick={() => setWindUnit('ms')}
              className={`px-3 py-1.5 rounded-[8px] text-[13px] font-medium transition-colors ${
                windUnit === 'ms'
                  ? 'bg-primary text-on-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              м/с
            </button>
          </div>
        </div>
      </section>

      {/* Alerts & Threshold */}
      <section className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 flex flex-col gap-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Bell className="w-5 h-5 text-warning" />
            <div>
              <h3 className="text-[15px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                AQI сэрэмжлүүлгийн босго
              </h3>
              <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Сонгосон утгаас хэтэрсэн үед анхааруулга идэвхжинэ
              </p>
            </div>
          </div>
          <span className="font-headline text-[20px] font-semibold text-warning tabular-nums">
            AQI {aqiAlertThreshold}+
          </span>
        </div>

        <input
          type="range"
          min={50}
          max={250}
          step={10}
          value={aqiAlertThreshold}
          onChange={(e) => setAqiAlertThreshold(Number(e.target.value))}
          aria-label="AQI сэрэмжлүүлгийн босго"
          className="w-full accent-primary cursor-pointer"
        />

        <div className="flex flex-col gap-3 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
          {[
            {
              key: 'smog' as const,
              title: 'Утааны өндөр агууламжийн сэрэмжлүүлэг',
              desc: 'PM2.5 огцом өсөх үед N95 маск зүүх сануулга өгнө',
            },
            {
              key: 'frost' as const,
              title: 'Хэт хүйтрэлтийн анхааруулга',
              desc: 'Агаарын температур -20°C-аас доош буухад мэдэгдэнэ',
            },
            {
              key: 'morningDigest' as const,
              title: 'Өглөөний 07:30 товч мэдээ',
              desc: 'Тухайн өдрийн дээд ба доод температур, замын агаарын чанар',
            },
          ].map((item) => {
            const enabled = alertsEnabled[item.key];
            return (
              <div key={item.key} className="flex items-center justify-between gap-4 py-1">
                <div>
                  <p className="text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                    {item.title}
                  </p>
                  <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {item.desc}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => toggleAlertSetting(item.key)}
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
        </div>
      </section>
    </div>
  );
}
