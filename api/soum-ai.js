const { GoogleGenAI, ThinkingLevel } = require('@google/genai');

function sanitizeSoumPayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 120) : '';
  const province = typeof raw.province === 'string' ? raw.province.trim().slice(0, 120) : '';
  const shapeID = typeof raw.shapeID === 'string' ? raw.shapeID.trim().slice(0, 80) : '';
  if (!name) return null;

  let centroid = null;
  if (raw.centroid && typeof raw.centroid === 'object' && !Array.isArray(raw.centroid)) {
    const lat = Number(raw.centroid.lat);
    const lon = Number(raw.centroid.lon);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      centroid = {
        lat: Math.round(lat * 10000) / 10000,
        lon: Math.round(lon * 10000) / 10000,
      };
    }
  }

  const toNumOrNull = (val) => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  };

  return {
    shapeID,
    name,
    province: province || 'Тодорхойгүй аймаг',
    centroid,
    available: Boolean(raw.available),
    usAqi: toNumOrNull(raw.usAqi),
    pm25: toNumOrNull(raw.pm25),
    pm10: toNumOrNull(raw.pm10),
    aqiCategory:
      typeof raw.aqiCategory === 'string' ? raw.aqiCategory.trim().slice(0, 80) : 'Мэдээлэлгүй',
    timestamp: typeof raw.timestamp === 'string' ? raw.timestamp.trim().slice(0, 64) : null,
    source:
      typeof raw.source === 'string'
        ? raw.source.trim().slice(0, 160)
        : 'Open-Meteo Air Quality API (загварчилсан тооцоолол)',
    dataType: 'modelled/estimated',
  };
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    return res.status(503).json({
      ok: false,
      error: 'GEMINI_API_KEY тохируулаагүй тул AI шинжилгээ хийх боломжгүй байна.',
    });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: 'Invalid JSON request body.' });
    }
  }

  const obj = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const question = typeof obj.question === 'string' ? obj.question.trim().slice(0, 1000) : '';
  const soumData = sanitizeSoumPayload(obj.soumData);

  if (!question) {
    return res.status(400).json({ ok: false, error: 'Асуултаа бичнэ үү.' });
  }
  if (!soumData) {
    return res
      .status(400)
      .json({ ok: false, error: 'Сонгогдсон сум эсвэл дүүргийн мэдээлэл олдсонгүй.' });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const systemInstruction = [
      'You are ARAAP UB’s environmental air-quality analyst for Mongolia.',
      'Answer in clear, natural Mongolian unless the user asks in English.',
      'CRITICAL DATA INTEGRITY RULES:',
      '1. Rely ONLY on the selected soum/district JSON data supplied in the prompt.',
      '2. NEVER invent, guess, or extrapolate missing AQI, PM2.5, or PM10 readings. If any metric is null or available=false, explicitly state that the value is unavailable ("Мэдээлэл байхгүй").',
      '3. Always note briefly that Open-Meteo readings are atmospheric model estimates (загварчилсан тооцоолол), NOT physical ground monitoring station measurements.',
      '4. Avoid medical diagnoses; provide general practical outdoor/mask guidance matched strictly to the reported US AQI level.',
      '5. Keep answers concise (3-5 sentences).',
    ].join('\n');

    const prompt = `Selected Administrative Area Data (JSON):\n${JSON.stringify(
      soumData,
      null,
      2
    )}\n\nUser Question: ${question}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const answer = response.text ? response.text.trim() : '';
    if (!answer) {
      return res.status(502).json({ ok: false, error: 'AI-аас хоосон хариу ирлээ.' });
    }

    return res.status(200).json({
      ok: true,
      answer,
      soumName: soumData.name,
      province: soumData.province,
      isEstimated: true,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Soum AI Vercel error:', err instanceof Error ? err.message : 'Unknown error');
    return res
      .status(502)
      .json({ ok: false, error: 'Gemini AI үйлчилгээтэй холбогдож чадсангүй.' });
  }
};
