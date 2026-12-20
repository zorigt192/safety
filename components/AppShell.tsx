'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { WeatherProvider, useWeather } from '@/components/WeatherContext';
import { Sidebar } from '@/components/Sidebar';
import { TopBar } from '@/components/TopBar';
import { DashboardView } from '@/components/DashboardView';
import { HourlyView } from '@/components/HourlyView';
import { WeeklyView } from '@/components/WeeklyView';
import { RadarView } from '@/components/RadarView';
import { CitiesView } from '@/components/CitiesView';
import { ProductsView } from '@/components/ProductsView';
import { SettingsView } from '@/components/SettingsView';

function ShellContent() {
  const { activeNav } = useWeather();
  const [mobileOpen, setMobileOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const syncHash = () => {
      if (window.location.hash === '#/admin') {
        router.replace('/admin');
      }
    };
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, [router]);

  const renderActiveView = () => {
    switch (activeNav) {
      case 'hourly':
        return <HourlyView />;
      case 'weekly':
        return <WeeklyView />;
      case 'radar':
        return <RadarView />;
      case 'cities':
        return <CitiesView />;
      case 'products':
        return <ProductsView />;
      case 'settings':
        return <SettingsView />;
      case 'dashboard':
      default:
        return <DashboardView />;
    }
  };

  return (
    <div className="min-h-screen flex overflow-x-clip bg-light-background dark:bg-dark-background">
      <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0">
        <TopBar onOpenMobileMenu={() => setMobileOpen(true)} />
        <main className="flex-1 min-w-0">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeNav}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {renderActiveView()}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}

export function AppShell() {
  return (
    <WeatherProvider>
      <ShellContent />
    </WeatherProvider>
  );
}
