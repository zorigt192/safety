import { doc, getDoc, increment, updateDoc } from 'firebase/firestore/lite';
import { OperationType, handleFirestoreError, serverDb as db } from '@/lib/firebase-lite';

const AD_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function isValidAdId(adId: string): boolean {
  return AD_ID_RE.test(adId);
}

export function getSafeAdDestinationUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function isPermissionDenied(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code) : '';
  const msg = err instanceof Error ? err.message : '';
  return code.includes('permission-denied') || msg.includes('PERMISSION_DENIED');
}

export async function trackAdView(
  adId: string
): Promise<{ status: number; body: { ok: boolean; ad?: string; type?: string; error?: string } }> {
  if (!isValidAdId(adId)) {
    return { status: 400, body: { ok: false, error: 'Invalid ad parameter' } };
  }

  const adRef = doc(db, 'ads', adId);
  let adSnap;
  try {
    adSnap = await getDoc(adRef);
  } catch (err) {
    if (isPermissionDenied(err)) {
      return { status: 409, body: { ok: false, error: 'Ad is inactive' } };
    }
    handleFirestoreError(err, OperationType.GET, `ads/${adId}`);
  }

  if (!adSnap.exists()) {
    return { status: 404, body: { ok: false, error: 'Ad not found' } };
  }

  const data = adSnap.data() ?? {};
  if (data.active !== true) {
    return { status: 409, body: { ok: false, error: 'Ad is inactive' } };
  }

  try {
    await updateDoc(adRef, {
      views: increment(1),
    });
  } catch (err) {
    if (isPermissionDenied(err)) {
      return { status: 409, body: { ok: false, error: 'Ad is inactive' } };
    }
    handleFirestoreError(err, OperationType.UPDATE, `ads/${adId}`);
  }

  return { status: 200, body: { ok: true, ad: adId, type: 'view' } };
}

export async function trackAdClickAndResolveTarget(
  adId: string
): Promise<{ status: number; targetUrl?: string; error?: string }> {
  if (!isValidAdId(adId)) {
    return { status: 400, error: 'Invalid ad parameter' };
  }

  const adRef = doc(db, 'ads', adId);
  let adSnap;
  try {
    adSnap = await getDoc(adRef);
  } catch (err) {
    if (isPermissionDenied(err)) {
      return { status: 410, error: 'Ad is inactive' };
    }
    handleFirestoreError(err, OperationType.GET, `ads/${adId}`);
  }

  if (!adSnap.exists()) {
    return { status: 404, error: 'Ad not found' };
  }

  const data = adSnap.data() ?? {};
  if (data.active !== true) {
    return { status: 410, error: 'Ad is inactive' };
  }

  const targetUrl =
    getSafeAdDestinationUrl(data.link) ||
    getSafeAdDestinationUrl(data.image) ||
    getSafeAdDestinationUrl(data.imageUrl);

  if (!targetUrl) {
    return { status: 422, error: 'Ad destination URL is missing or invalid' };
  }

  try {
    await updateDoc(adRef, {
      clicks: increment(1),
    });
  } catch (err) {
    if (isPermissionDenied(err)) {
      return { status: 410, error: 'Ad is inactive' };
    }
    handleFirestoreError(err, OperationType.UPDATE, `ads/${adId}`);
  }

  return { status: 302, targetUrl };
}
