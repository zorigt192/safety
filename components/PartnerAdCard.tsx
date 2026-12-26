'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore/lite';
import { ExternalLink, ImageOff } from 'lucide-react';
import { serverDb as db } from '@/lib/firebase-lite';

interface PublicAdItem {
  id: string;
  partner: string;
  title: string;
  image: string;
  link: string;
  levels: string[];
  views: number;
  clicks: number;
}

const sessionTrackedIds = new Set<string>();

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function PartnerAdCard({ currentLevel }: { currentLevel: string }) {
  const [ads, setAds] = useState<PublicAdItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    let active = true;

    const timer = window.setTimeout(() => {
      const q = query(
        collection(db, 'ads'),
        where('active', '==', true),
        limit(25)
      );

      getDocs(q)
        .then((snap) => {
          if (!active) return;
          const items: PublicAdItem[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: d.id,
                partner: String(data.partner || '').trim(),
                title: String(data.title || '').trim(),
                image: String(data.image || data.imageUrl || '').trim(),
                link: String(data.link || '').trim(),
                levels: Array.isArray(data.levels)
                  ? data.levels.map((l: unknown) => String(l))
                  : [],
                views: typeof data.views === 'number' ? data.views : 0,
                clicks: typeof data.clicks === 'number' ? data.clicks : 0,
              };
            })
            .filter(
              (item) =>
                item.partner.length > 0 &&
                item.title.length > 0 &&
                (isValidHttpUrl(item.image) || isValidHttpUrl(item.link))
            );
          setAds(items);
          setLoaded(true);
        })
        .catch(() => {
          if (!active) return;
          setLoaded(true);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const matchedAd = useMemo(() => {
    if (!loaded || ads.length === 0) return null;
    const candidates = ads.filter((ad) => ad.levels.includes(currentLevel));
    if (candidates.length === 0) return null;

    // Pick 1 matching active ad (prefer highest CTR, deterministic tie-break by id)
    return [...candidates].sort((a, b) => {
      const ctrA = a.views > 0 ? a.clicks / a.views : 0;
      const ctrB = b.views > 0 ? b.clicks / b.views : 0;
      if (ctrB !== ctrA) return ctrB - ctrA;
      return a.id.localeCompare(b.id);
    })[0];
  }, [ads, currentLevel, loaded]);

  const matchedAdId = matchedAd?.id ?? null;

  // Reset image failure state when matched ad changes
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setImgFailed(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [matchedAdId]);

  // Track 1 view per session when the ad card is visible
  useEffect(() => {
    if (!matchedAdId) return;
    if (sessionTrackedIds.has(matchedAdId)) return;

    const storageKey = `araap_ad_viewed_${matchedAdId}`;
    let alreadyViewed = false;
    try {
      alreadyViewed = window.sessionStorage.getItem(storageKey) === '1';
    } catch {
      alreadyViewed = false;
    }

    if (alreadyViewed) {
      sessionTrackedIds.add(matchedAdId);
      return;
    }

    sessionTrackedIds.add(matchedAdId);
    try {
      window.sessionStorage.setItem(storageKey, '1');
    } catch {
      // Ignore storage errors in restricted environments
    }

    void fetch(`/api/track?ad=${encodeURIComponent(matchedAdId)}&type=view`, {
      method: 'GET',
      keepalive: true,
    }).catch(() => {
      // Non-blocking impression tracking
    });
  }, [matchedAdId]);

  if (!matchedAd) return null;

  const hasValidImage = isValidHttpUrl(matchedAd.image) && !imgFailed;

  return (
    <a
      href={`/api/click?ad=${encodeURIComponent(matchedAd.id)}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Зар: ${matchedAd.partner} — ${matchedAd.title}`}
      className="group block rounded-[16px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-4 hover:border-primary/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span className="font-label text-[11px] leading-[14px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Зар · {matchedAd.partner}
        </span>
        <ExternalLink
          className="w-3.5 h-3.5 text-light-on-surface-variant dark:text-dark-on-surface-variant group-hover:text-primary dark:group-hover:text-rainy-accent transition-colors shrink-0"
          aria-hidden="true"
        />
      </div>

      <div className="flex items-center gap-3.5">
        {hasValidImage ? (
          <div className="w-20 h-14 sm:w-24 sm:h-14 rounded-[10px] overflow-hidden bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={matchedAd.image}
              alt={`${matchedAd.partner} — ${matchedAd.title}`}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          </div>
        ) : (
          <div className="w-20 h-14 sm:w-24 sm:h-14 rounded-[10px] bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
            <ImageOff className="w-4 h-4" aria-hidden="true" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <p className="font-title text-[14px] leading-[20px] font-semibold text-light-on-surface dark:text-dark-on-surface group-hover:text-primary dark:group-hover:text-rainy-accent transition-colors line-clamp-2">
            {matchedAd.title}
          </p>
        </div>
      </div>
    </a>
  );
}
