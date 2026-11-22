import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MODEL_NAME = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY mühit dəyişəni təyin edilməyib.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('UNAVAILABLE');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 1200 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 500, message: raw };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Gemini API açarı etibarsızdır və ya icazəsi yoxdur. Zəhmət olmasa Settings > Secrets bölməsindən API açarını yoxlayın.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Sorğu limiti doldu (429). Bir neçə saniyə gözləyib təkrar cəhd edin.',
    };
  }
  if (raw.includes('404') || raw.includes('NOT_FOUND')) {
    return {
      status: 404,
      message: `Model tapılmadı (${MODEL_NAME}).`,
    };
  }
  return {
    status: 500,
    message: `Süni intellekt sorğusunda xəta baş verdi: ${raw}`,
  };
}

const app = express();
app.use(express.json({ limit: '50mb' }));

interface ImageInput {
  mimeType: string;
  data: string;
  pageNumber?: number;
  id?: string;
}

// 1. Extract answer key & criteria from uploaded photo(s) / PDF pages
app.post('/api/extract-key', async (req, res) => {
  try {
    const { images } = req.body as { images?: ImageInput[] };
    if (!Array.isArray(images) || images.length === 0) {
      res.status(400).json({ error: 'Zəhmət olmasa ən azı bir şəkil göndərin.' });
      return;
    }

    const ai = getGeminiClient();
    const parts = [
      ...images.map((img) => ({
        inlineData: {
          mimeType: img.mimeType || 'image/jpeg',
          data: img.data,
        },
      })),
      {
        text: `Bu şəkil(lər) müəllimin summativ qiymətləndirmə (KSQ və ya BSQ) cavab açarı və qiymətləndirmə meyarlarıdır.
Bütün sualları diqqətlə oxu və strukturlu JSON formatında çıxar:
- Hər sual üçün: sual nömrəsi (no), tipi ("qapali" və ya "aciq"), maksimum balı (max).
- Əgər sual qapalıdırsa (test/variant və ya qısa vahid cavab): "duzgun_cavab" sahəsində düzgün cavabı yaz (məsələn: "B" və ya "24"). "meyarlar" boş massiv [] olsun.
- Əgər sual açıqdırsa (izahlı, yazılı, məsələ həlli): "meyarlar" massivində hər meyarın təsvirini ("tesvir") və balını ("bal") yaz. "duzgun_cavab" sahəsində qısa ümumi cavab və ya boş sətir ola bilər.
- Əgər açarda sinif (məs: "7a") və ya fənn (məs: "Riyaziyyat") yazılıbsa, onları da çıxar.
- Bal dəyərlərini sənəddə göstərildiyi kimi saxla; əgər açıqca yazılmayıbsa, təxmini ağlabatan bal qoymağa çalış, amma sənəddə olan rəqəmlərə üstünlük ver.`,
      },
    ];

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: { parts },
        config: {
          systemInstruction:
            'Sən Azərbaycan məktəbləri üçün summativ qiymətləndirmə cavab açarlarını oxuyan dəqiq köməkçisən. Yalnız verilən şəkildəki məlumatları strukturlaşdır. Bütün mətnlər Azərbaycan dilində olmalıdır.',
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          seed: 42,
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              fenn: { type: Type.STRING, description: 'Fənnin adı (əgər sənəddə varsa)' },
              sinif: { type: Type.STRING, description: 'Sinif (əgər sənəddə varsa)' },
              suallar: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    no: { type: Type.INTEGER },
                    tip: { type: Type.STRING, description: '"qapali" və ya "aciq"' },
                    max: { type: Type.NUMBER },
                    duzgun_cavab: { type: Type.STRING },
                    meyarlar: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          tesvir: { type: Type.STRING },
                          bal: { type: Type.NUMBER },
                        },
                        required: ['tesvir', 'bal'],
                      },
                    },
                  },
                  required: ['no', 'tip', 'max', 'duzgun_cavab', 'meyarlar'],
                },
              },
            },
            required: ['suallar'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 2. Identify student name and class on each uploaded page
app.post('/api/identify-pages', async (req, res) => {
  try {
    const { pages } = req.body as { pages?: ImageInput[] };
    if (!Array.isArray(pages) || pages.length === 0) {
      res.status(400).json({ error: 'Analiz üçün səhifə göndərilməyib.' });
      return;
    }

    const ai = getGeminiClient();
    const results: Array<{
      pageId: string;
      sagird: string | null;
      sinif: string | null;
      isContinuation: boolean;
    }> = [];

    // Process in batches of up to 4 pages so pageIds match accurately
    for (let i = 0; i < pages.length; i += 4) {
      const batch = pages.slice(i, i + 4);
      const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];
      batch.forEach((p, idx) => {
        parts.push({ text: `--- SƏHİFƏ ID: "${p.id}" (Sıra #${idx + 1}) ---` });
        parts.push({
          inlineData: {
            mimeType: p.mimeType || 'image/jpeg',
            data: p.data,
          },
        });
      });
      parts.push({
        text: `Yuxarıdakı hər səhifə üçün şagirdin adını/soyadını və sinfini oxu.
Qaydalar:
1. Əgər səhifədə şagirdin adı/soyadı aydın oxunursa, "sagird" sahəsinə yaz.
2. Əgər ad oxunmursa, bulanıqdırsa və ya səhifədə ümumiyyətlə ad yazılmayıbsa (məsələn, işin 2-ci səhifəsi/davamıdırsa), "sagird" sahəsini boş sətir ("") qoy və əgər bu əvvəlki səhifənin davamı kimi görünürsə "isContinuation": true yaz. TƏXMİN ETMƏ!
3. Hər səhifə üçün mütləq verilən "SƏHİFƏ ID" dəyərini "pageId" olaraq qaytar.`,
      });

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: { parts },
          config: {
            systemInstruction:
              'Sən şagird yazı işlərinin başlıqlarından ad, soyad və sinfi oxuyan dəqiq OCR köməkçisisən. Oxuya bilmədiyin adları təxmin etmə, boş qaytar.',
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            seed: 42,
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                pages: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      pageId: { type: Type.STRING },
                      sagird: { type: Type.STRING },
                      sinif: { type: Type.STRING },
                      isContinuation: { type: Type.BOOLEAN },
                    },
                    required: ['pageId', 'sagird', 'sinif', 'isContinuation'],
                  },
                },
              },
              required: ['pages'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{"pages":[]}').trim()) as {
        pages: Array<{ pageId: string; sagird: string; sinif: string; isContinuation: boolean }>;
      };

      for (const p of batch) {
        const match = parsed.pages?.find((item) => item.pageId === p.id);
        results.push({
          pageId: p.id || '',
          sagird: match?.sagird?.trim() ? match.sagird.trim() : null,
          sinif: match?.sinif?.trim() ? match.sinif.trim() : null,
          isContinuation: Boolean(match?.isContinuation),
        });
      }
    }

    res.json({ results });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

interface KeyCriterionPayload {
  tesvir: string;
  bal: number;
}

interface KeyQuestionPayload {
  no: number;
  tip: 'qapali' | 'aciq';
  max: number;
  duzgun_cavab: string;
  meyarlar: KeyCriterionPayload[];
}

// 3. Grade a single student's pages against the confirmed answer key
app.post('/api/grade-student', async (req, res) => {
  try {
    const { sagird, sinif, fenn, answerKey, pages } = req.body as {
      sagird?: string;
      sinif?: string;
      fenn?: string;
      answerKey?: KeyQuestionPayload[];
      pages?: ImageInput[];
    };

    if (!Array.isArray(answerKey) || answerKey.length === 0) {
      res.status(400).json({ error: 'Cavab açarı tapılmadı.' });
      return;
    }
    if (!Array.isArray(pages) || pages.length === 0) {
      res.status(400).json({ error: 'Şagirdin işi üçün səhifə yüklənməyib.' });
      return;
    }

    const ai = getGeminiClient();

    const formattedKey = answerKey
      .map((q) => {
        if (q.tip === 'qapali') {
          return `Sual ${q.no} [QAPALI | Max: ${q.max} bal] -> Düzgün cavab: "${q.duzgun_cavab}"`;
        }
        const meyarStr =
          q.meyarlar && q.meyarlar.length > 0
            ? q.meyarlar.map((m, i) => `Meyar ${i + 1}: ${m.tesvir} (${m.bal} bal)`).join('; ')
            : `Nümunə cavab: "${q.duzgun_cavab}"`;
        return `Sual ${q.no} [AÇIQ | Max: ${q.max} bal] -> ${meyarStr}`;
      })
      .join('\n');

    const systemInstruction = `Sən Azərbaycan Respublikası ümumtəhsil məktəblərində (5–11-ci siniflər) summativ qiymətləndirmə (KSQ/BSQ) işlərini yoxlayan obyektiv və təcrübəli fənn müəllimi köməkçisisən.

AŞAĞIDAKI 7 QAYDAYA MÜTLƏQ ƏMƏL ET:
1. Qapalı sual: Yalnız tam bal (max) və ya 0 ver. Qismən bal VERMƏ.
2. Açıq sual: YALNIZ verilən meyarlar üzrə qiymətləndir. Meyarda hissə-hissə bal nəzərdə tutulubsa, ödənilən meyarların balını toplayıb qismən bal ver. Meyarda olmayan qismən bal İCAD ETMƏ. Açıq sualın "qeyd" sahəsində hansı meyarın ödənildiyini/ödənilmədiyini yaz (məsələn: "Meyar 1 ✓ (4), Meyar 2 ✗ (0), Meyar 3 qismən (2)").
3. Cavabı oxuya bilmirsənsə (pis əl yazısı, bulanıq/kəsilmiş foto) TƏXMİN ETMƏ: status "oxunmur" yaz, bal 0 ver.
4. Açar və meyardan kənar öz fikrinlə bal vermə. Şagirdin cavabı açarda yoxdur, amma məntiqən düzgün görünürsə, bal vermə (0 yaz), statusu "sehv" və ya "qismen" deyil, müəllim baxışı üçün "sehv" qoy, "acarda_yoxdur_flag": true et və qeyd-ə "açarda yoxdur, müəllim qərar versin" yaz.
5. Şagirdi və ya işi "zəif", "yaxşı", "əla", "bacarıqsız" kimi qiymətləndirici sözlərlə təsvir etmə. Rəsmi nəticə yalnız rəqəmlərlə ifadə olunur. "rey" sahəsində isə 2-3 cümlə ilə YALNIZ mövzu və bacarıq səviyyəsində müşahidə olunan boşluqları yaz (şəxsi dəyərləndirmə olmadan).
6. Ardıcıl ol: eyni suala eyni növ cavab fərqli şagirdlərdə eyni qaydada qiymətləndirilsin.
7. Bal heç vaxt sualın max balını keçməsin və 0-dan kiçik olmasın.

KOORDİNAT (bbox) QAYDASI:
- Hər sual üçün cavabın yerləşdiyi səhifə nömrəsini ("sehife": 1-dən başlayan səhifə indeksi) və şəkildəki koordinatlarını [x0, y0, x1, y1] şəklində 0 ilə 1 arasında nisbət kimi qaytar:
  * x0 = sol kənar (0..1)
  * y0 = üst kənar (0..1)
  * x1 = sağ kənar (0..1)
  * y1 = alt kənar (0..1)
- Xüsusilə "sehv", "qismen" və "oxunmur" statuslu suallar üçün bbox MƏCBURİDİR (mümkün olduqca bütün suallar üçün dəqiq bbox ver).`;

    const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];
    pages.forEach((p, idx) => {
      const pNum = p.pageNumber ?? idx + 1;
      parts.push({ text: `--- Şagirdin işi: Səhifə ${pNum} ---` });
      parts.push({
        inlineData: {
          mimeType: p.mimeType || 'image/jpeg',
          data: p.data,
        },
      });
    });

    parts.push({
      text: `Şagird: ${sagird || 'Ad məlum deyil'}
Sinif: ${sinif || ''}
Fənn: ${fenn || ''}

TƏSDİQLƏNMİŞ CAVAB AÇARI VƏ MEYARLAR (${answerKey.length} sual):
${formattedKey}

Yuxarıdakı şagird işinin səhifələrini açardakı HƏR BİR SUAL üzrə (1-dən ${answerKey.length}-dək bütün suallar daxil olmaqla) yoxla və JSON qaytar.
"status" yalnız bunlardan biri ola bilər: "duzgun" | "sehv" | "qismen" | "bos" | "oxunmur".`,
    });

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: { parts },
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
          seed: 42,
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              sagird: { type: Type.STRING },
              sinif: { type: Type.STRING },
              fenn: { type: Type.STRING },
              rey: {
                type: Type.STRING,
                description: '2-3 cümlə, yalnız mövzu/bacarıq səviyyəsində boşluqlar',
              },
              suallar: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    no: { type: Type.INTEGER },
                    tip: { type: Type.STRING, description: '"qapali" və ya "aciq"' },
                    max: { type: Type.NUMBER },
                    bal: { type: Type.NUMBER },
                    status: {
                      type: Type.STRING,
                      description: '"duzgun" | "sehv" | "qismen" | "bos" | "oxunmur"',
                    },
                    shagird_cavabi: { type: Type.STRING },
                    duzgun_cavab: { type: Type.STRING },
                    qeyd: { type: Type.STRING },
                    acarda_yoxdur_flag: {
                      type: Type.BOOLEAN,
                      description:
                        'Şagirdin cavabı açarda yoxdursa, amma məntiqən düzgün görünürsə true yaz',
                    },
                    sehife: { type: Type.INTEGER, description: '1-dən başlayan səhifə nömrəsi' },
                    bbox: {
                      type: Type.ARRAY,
                      items: { type: Type.NUMBER },
                      description: '0-1 nisbətində [x0, y0, x1, y1] koordinatları',
                    },
                  },
                  required: [
                    'no',
                    'tip',
                    'max',
                    'bal',
                    'status',
                    'shagird_cavabi',
                    'duzgun_cavab',
                    'qeyd',
                    'acarda_yoxdur_flag',
                    'sehife',
                    'bbox',
                  ],
                },
              },
            },
            required: ['sagird', 'sinif', 'fenn', 'rey', 'suallar'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Summativ Yoxla server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
