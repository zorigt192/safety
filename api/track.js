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

module.exports = async function handler(req, res) {
  if (req.method && req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  try {
    const query = extractQuery(req);
    const adId = typeof query.ad === 'string' ? query.ad.trim() : '';
    const type = typeof query.type === 'string' ? query.type.trim() : '';

    if (!AD_ID_RE.test(adId) || type !== 'view') {
      return res.status(400).json({ ok: false, error: 'Invalid ad or type parameter' });
    }

    const adRef = doc(db, 'ads', adId);
    const adSnap = await getDoc(adRef);
    if (!adSnap.exists()) {
      return res.status(404).json({ ok: false, error: 'Ad not found' });
    }

    const data = adSnap.data() || {};
    if (data.active !== true) {
      return res.status(409).json({ ok: false, error: 'Ad is inactive' });
    }

    await updateDoc(adRef, {
      views: increment(1),
    });

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true, ad: adId, type: 'view' });
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
    if (code.includes('permission-denied')) {
      return res.status(409).json({ ok: false, error: 'Ad is inactive' });
    }
    console.error('Track API error:', err instanceof Error ? err.message : 'Unknown error');
    return res.status(500).json({ ok: false, error: 'Failed to track ad view' });
  }
};
