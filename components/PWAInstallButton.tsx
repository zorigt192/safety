'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { ArrowRight, Download, PlusSquare, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const emptySubscribe = () => () => {};

function subscribeStandalone(callback: () => void) {
  const mql = window.matchMedia('(display-mode: standalone)');
  mql.addEventListener('change', callback);
  return () => mql.removeEventListener('change', callback);
}

function getStandaloneSnapshot() {
  const mql = window.matchMedia('(display-mode: standalone)');
  const iosStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone ===
    true;
  return mql.matches || iosStandalone;
}

function getIOSSafariSnapshot() {
  const ua = window.navigator.userAgent.toLowerCase();
  const isIOSDevice =
    /iphone|ipad|ipod/.test(ua) ||
    (ua.includes('macintosh') && window.navigator.maxTouchPoints > 1);
  const isSafari = /safari/.test(ua) && !/crios|fxios|edgios|opios/.test(ua);
  return isIOSDevice && isSafari;
}

export function PWAInstallButton() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installedViaEvent, setInstalledViaEvent] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const isStandalone = useSyncExternalStore(
    subscribeStandalone,
    getStandaloneSnapshot,
    () => false
  );
  const isIOS = useSyncExternalStore(
    emptySubscribe,
    getIOSSafariSnapshot,
    () => false
  );
  const isInstalled = isStandalone || installedViaEvent;

  useEffect(() => {
    // Register service worker only in production (never in dev / AI Studio preview)
    const isDevPreviewHost = window.location.hostname.startsWith('ais-dev-');
    if (
      process.env.NODE_ENV === 'production' &&
      !isDevPreviewHost &&
      'serviceWorker' in navigator
    ) {
      navigator.serviceWorker
        .getRegistration('/')
        .then((existing) => {
          const scriptUrl =
            existing?.active?.scriptURL ||
            existing?.installing?.scriptURL ||
            existing?.waiting?.scriptURL ||
            '';
          if (existing && scriptUrl.endsWith('/sw.js')) {
            return existing;
          }
          return navigator.serviceWorker.register('/sw.js', {
            scope: '/',
            updateViaCache: 'none',
          });
        })
        .catch(() => {
          // Ignore registration errors silently in unsupported contexts
        });
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setInstalledViaEvent(true);
      setDeferredPrompt(null);
      setShowIOSGuide(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    if (!showIOSGuide) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowIOSGuide(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showIOSGuide]);

  const handleClick = async () => {
    if (isInstalling) return;
    if (deferredPrompt) {
      setIsInstalling(true);
      try {
        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
          setInstalledViaEvent(true);
        }
      } finally {
        setDeferredPrompt(null);
        setIsInstalling(false);
      }
      return;
    }

    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  if (isInstalled) {
    return null;
  }

  if (!deferredPrompt && !isIOS) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={isInstalling}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary text-on-primary font-label text-[12px] leading-[16px] font-medium hover:bg-primary/90 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        Апп суулгах
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 shadow-2xl text-light-on-surface dark:text-dark-on-surface"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="ios-install-title"
                  className="font-headline text-[17px] leading-[22px] font-semibold"
                >
                  Утасны нүүрэнд суулгах
                </h3>
                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                  iPhone / iPad Safari хөтөч дээр
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Хаах"
                className="p-1.5 rounded-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 flex items-center justify-between gap-2 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-3.5">
              <div className="flex-1 flex flex-col items-center text-center gap-2">
                <div className="w-11 h-11 rounded-[12px] bg-primary/15 text-primary dark:text-rainy-accent flex items-center justify-center">
                  <Share className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[12px] font-semibold">1. Share</p>
                  <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Доод мөрийн товч
                  </p>
                </div>
              </div>

              <ArrowRight className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0" />

              <div className="flex-1 flex flex-col items-center text-center gap-2">
                <div className="w-11 h-11 rounded-[12px] bg-primary/15 text-primary dark:text-rainy-accent flex items-center justify-center">
                  <PlusSquare className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[12px] font-semibold">
                    2. Add to Home Screen
                  </p>
                  <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Нүүр дэлгэцэд нэмэх
                  </p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full py-2 px-4 rounded-[12px] bg-primary text-on-primary text-[13px] font-semibold hover:bg-primary/90 transition-colors"
            >
              Ойлголоо
            </button>
          </div>
        </div>
      )}
    </>
  );
}
