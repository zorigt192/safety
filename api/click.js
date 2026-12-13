const { doc, getDoc, increment, updateDoc } = require('firebase/firestore/lite');
const { db } = require('./_firebase.js');

const AD_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function extractQuery(req) {
  if (req && req.query && typeof req.query === 'object') {
    return req.query;
  }
  const urlStr = (req && req.url) || '';
  const idx = urlStr.indexOf('?');
  if (idx === -1) return {};
  return Object.fromEntries(new URLSearchParams(urlStr.slice(idx + 1)).entries());
}

function getSafeRedirectUrl(raw) {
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

module.exports = async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  try {
    const query = extractQuery(req);
    const adId = typeof query.ad === 'string' ? query.ad.trim() : '';

    if (!AD_ID_RE.test(adId)) {
      return res.status(400).json({ ok: false, error: 'Invalid ad parameter' });
    }

    const adRef = doc(db, 'ads', adId);
    const adSnap = await getDoc(adRef);
    if (!adSnap.exists()) {
      return res.status(404).json({ ok: false, error: 'Ad not found' });
    }

    const data = adSnap.data() || {};
    if (data.active !== true) {
      return res.status(410).json({ ok: false, error: 'Ad is inactive' });
    }

    const targetUrl =
      getSafeRedirectUrl(data.link) ||
      getSafeRedirectUrl(data.image) ||
      getSafeRedirectUrl(data.imageUrl);

    if (!targetUrl) {
      return res.status(422).json({ ok: false, error: 'Ad destination URL is missing or invalid' });
    }

    await updateDoc(adRef, {
      clicks: increment(1),
    });

    res.writeHead(302, {
      Location: targetUrl,
      'Cache-Control': 'no-store',
    });
    return res.end();
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
    if (code.includes('permission-denied')) {
      return res.status(410).json({ ok: false, error: 'Ad is inactive' });
    }
    console.error('Click API error:', err instanceof Error ? err.message : 'Unknown error');
    return res.status(500).json({ ok: false, error: 'Failed to process ad click' });
  }
};
