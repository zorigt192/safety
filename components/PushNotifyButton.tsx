'use client';

import React, { useEffect, useState } from 'react';
import { Bell, BellRing } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore/lite';
import { serverDb as db, handleFirestoreError, OperationType } from '@/firebase';

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function isIOSDevice(): boolean {
  const ua = window.navigator.userAgent.toLowerCase();
  return (
    /iphone|ipad|ipod/.test(ua) ||
    (ua.includes('macintosh') && window.navigator.maxTouchPoints > 1)
  );
}

function isStandaloneMode(): boolean {
  const mql = window.matchMedia('(display-mode: standalone)');
  const iosStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone ===
    true;
  return mql.matches || iosStandalone;
}

export function PushNotifyButton() {
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const checkExisting = async () => {
      if (
        !('serviceWorker' in navigator) ||
        !('PushManager' in window) ||
        !('Notification' in window)
      ) {
        return;
      }

      try {
        const reg = await navigator.serviceWorker.getRegistration('/');
        if (!reg) return;
        const sub = await reg.pushManager.getSubscription();
        if (active && sub) {
          setSubscribed(true);
        }
      } catch {
        // Ignore check error
      }
    };

    checkExisting();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const handleToggle = async () => {
    setNotice(null);

    if (
      typeof window === 'undefined' ||
      !('Notification' in window) ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      setNotice('Энэ төхөөрөмж мэдэгдэл дэмжихгүй');
      return;
    }

    if (isIOSDevice() && !isStandaloneMode()) {
      setNotice('Эхлээд апп-аа нүүрэндээ нэм');
      return;
    }

    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();

      if (existing) {
        const subId = await sha256Hex(existing.endpoint);
        await existing.unsubscribe();
        try {
          await deleteDoc(doc(db, 'pushSubs', subId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `pushSubs/${subId}`);
        }
        setSubscribed(false);
        return;
      }

      if (!VAPID_PUBLIC_KEY.trim()) {
        setNotice('VAPID public key тохируулаагүй байна.');
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setNotice('Мэдэгдэл авах зөвшөөрөл өгөгдөөгүй байна.');
        return;
      }

      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY.trim()),
      });

      const subJson = subscription.toJSON();
      const endpoint = subJson.endpoint || subscription.endpoint;
      const p256dh = subJson.keys?.p256dh || '';
      const auth = subJson.keys?.auth || '';

      if (!endpoint || !p256dh || !auth) {
        throw new Error('Subscription keys missing');
      }

      const subId = await sha256Hex(endpoint);
      try {
        await setDoc(doc(db, 'pushSubs', subId), {
          endpoint,
          keys: {
            p256dh,
            auth,
          },
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `pushSubs/${subId}`);
      }

      setSubscribed(true);
    } catch {
      setNotice('Мэдэгдэл идэвхжүүлж чадсангүй. Дахин оролдоно уу.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleToggle}
        disabled={busy}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-label text-[12px] leading-[16px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60 ${
          subscribed
            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
            : 'border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:border-primary'
        }`}
      >
        {subscribed ? (
          <BellRing className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Bell className="w-3.5 h-3.5 shrink-0" />
        )}
        {subscribed ? 'Мэдэгдэл асаалттай ✓' : 'Мэдэгдэл авах'}
      </button>

      {notice && (
        <div
          role="status"
          className="absolute right-0 top-full mt-2 z-50 w-64 rounded-[12px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 text-[12px] leading-[17px] text-light-on-surface dark:text-dark-on-surface shadow-xl"
        >
          {notice}
        </div>
      )}
    </div>
  );
}
