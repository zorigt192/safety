import { GoogleGenAI } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import firebaseConfig from '@/firebase-applet-config.json';
import { getAirQualityPayload } from '@/lib/air-service';

export const dynamic = 'force-dynamic';

const MODEL_NAME = 'gemini-4-hydrogen';
const ADMIN_EMAIL = 'madmewmew92@gmail.com';

async function verifyFirebaseAdminBearer(
  authHeader: string | null
): Promise<{ authorized: boolean; status: number; reason?: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { authorized: false, status: 401, reason: 'Нэвтрэлтийн токен шаардлагатай.' };
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) {
    return { authorized: false, status: 401, reason: 'Буруу токен.' };
  }

  const lookupRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
      firebaseConfig.apiKey
    )}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
      cache: 'no-store',
    }
  );

  if (!lookupRes.ok) {
    return { authorized: false, status: 401, reason: 'Хүчингүй эсвэл хугацаа дууссан нэвтрэлт.' };
  }

  const lookupData = (await lookupRes.json()) as {
    users?: Array<{
      localId?: string;
      email?: string;
      emailVerified?: boolean;
    }>;
  };

  const account = lookupData.users?.[0];
  if (!account?.localId) {
    return { authorized: false, status: 401, reason: 'Хэрэглэгч баталгаажсангүй.' };
  }

  if (account.email === ADMIN_EMAIL && account.emailVerified === true) {
    return { authorized: true, status: 200 };
  }

  // Fallback: check admins/{uid} document using the caller's Firebase ID token
  const adminDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(
    firebaseConfig.firestoreDatabaseId
  )}/documents/admins/${encodeURIComponent(account.localId)}`;

  const adminRes = await fetch(adminDocUrl, {
    headers: { Authorization: `Bearer ${idToken}` },
    cache: 'no-store',
  });

  if (adminRes.ok) {
    return { authorized: true, status: 200 };
  }

  return {
    authorized: false,
    status: 403,
    reason: 'Админ эрх эсвэл баталгаажсан имэйл шаардлагатай.',
  };
}

export async function POST(req: NextRequest) {
  try {
    const authCheck = await verifyFirebaseAdminBearer(
      req.headers.get('authorization')
    );
    if (!authCheck.authorized) {
      return NextResponse.json(
        { ok: false, error: authCheck.reason || 'Зөвшөөрөлгүй хандалт.' },
        { status: authCheck.status }
      );
    }

    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (!geminiKey) {
      return NextResponse.json(
        {
          ok: false,
          configured: false,
          error: 'GEMINI_API_KEY тохируулаагүй байна.',
        },
        { status: 503 }
      );
    }

    const air = await getAirQualityPayload();
    if (air.status !== 200 || !air.body.ok) {
      return NextResponse.json(
        {
          ok: false,
          configured: true,
          error: air.body.error || 'Агаарын чанарын өгөгдөл татаж чадсангүй.',
        },
        { status: 502 }
      );
    }

    const ai = new GoogleGenAI({
      apiKey: geminiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const telemetry = {
      avgAqi: air.body.avgAqi,
      level: air.body.level,
      stationCount: air.body.stationCount,
      updatedAt: air.body.updatedAt,
      cleanest3: air.body.cleanest3.map((s) => ({ name: s.name, aqi: s.aqi })),
      dirtiest3: air.body.dirtiest3.map((s) => ({ name: s.name, aqi: s.aqi })),
    };

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: `Дараах бодит WAQI хэмжилтийн өгөгдөлд үндэслэн Улаанбаатарын одоогийн агаарын чанарын товч, ойлгомжтой 2-3 өгүүлбэр монгол тайлбар болон гадаа гарах зөвлөмж бичнэ үү:\n${JSON.stringify(
        telemetry
      )}`,
      config: {
        systemInstruction:
          'Та ARAAP UB системийн агаарын чанарын тайлбарлагч. Зөвхөн өгөгдсөн JSON доторх тоо, станцын нэрийг ашиглан монгол хэлээр 2-3 товч өгүүлбэр бич. Зохиомол тоо нэмэхгүй, эмнэлгийн онош тавихгүй.',
      },
    });

    const explanation = (response.text ?? '').trim().slice(0, 1950);
    if (!explanation) {
      return NextResponse.json(
        { ok: false, configured: true, error: 'AI тайлбар хоосон ирлээ.' },
        { status: 502 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        configured: true,
        aqi: air.body.avgAqi,
        level: air.body.level,
        explanation,
        model: MODEL_NAME,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error(
      'Admin AI explanation error:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    return NextResponse.json(
      { ok: false, error: 'AI тайлбар үүсгэхэд алдаа гарлаа.' },
      { status: 500 }
    );
  }
}
