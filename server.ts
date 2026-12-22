import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_CATEGORIES = [
  // Shoes
  'Shoes',
  'Keds',
  'Sandals',
  'Slippers',
  'Loafers',
  'Boots',
  'Kids',
  // Panjabi
  'Cotton Panjabi',
  'Silk Panjabi',
  'Semi-Long',
  'Kabli Set',
  'Embroidered',
  'Kids Panjabi',
  'Festival',
  // Three Piece
  'Cotton Three Piece',
  'Lawn',
  'Georgette',
  'Silk',
  'Party Wear',
  'Printed',
  'Other',
] as const;

const ALLOWED_MAIN_CATEGORIES = ['shoes', 'panjabi', 'three-piece'] as const;

function parseDataUrlImage(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(
    dataUrl.trim()
  );
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  return { mimeType, data: match[2] };
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function resolvePublicOrigin(req: express.Request): string {
  const host = req.get('x-forwarded-host') || req.get('host');
  const protoHeader = req.get('x-forwarded-proto');
  const proto = (protoHeader ? protoHeader.split(',')[0].trim() : req.protocol) || 'https';
  if (host) {
    const cleanHost = host.split(',')[0].trim();
    const isLocal = cleanHost.startsWith('localhost') || cleanHost.startsWith('127.0.0.1');
    return `${isLocal ? proto : 'https'}://${cleanHost}`;
  }
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }
  return 'https://ais-pre-qlwki5tidd6gh4epey6t52-317036533156.asia-northeast1.run.app';
}

const DEFAULT_PUBLIC_ORIGIN =
  'https://ais-pre-qlwki5tidd6gh4epey6t52-317036533156.asia-northeast1.run.app';

function extractGoogleVerificationToken(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const contentMatch = /content\s*=\s*["']([A-Za-z0-9_-]{8,128})["']/i.exec(trimmed);
  const candidate = contentMatch ? contentMatch[1] : trimmed;
  return /^[A-Za-z0-9_-]{8,128}$/.test(candidate) ? candidate : '';
}

function renderHtmlWithSeo(rawHtml: string, origin: string, verificationToken: string): string {
  let html = rawHtml.split(DEFAULT_PUBLIC_ORIGIN).join(origin);
  if (verificationToken && !html.includes('name="google-site-verification"')) {
    html = html.replace(
      '</head>',
      `    <meta name="google-site-verification" content="${verificationToken}" />\n  </head>`
    );
  }
  return html;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/robots.txt', (req, res) => {
    const origin = resolvePublicOrigin(req);
    res.type('text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(`User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = resolvePublicOrigin(req);
    const lastmod = new Date().toISOString().slice(0, 10);
    res.type('application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        `  <url>\n` +
        `    <loc>${origin}/</loc>\n` +
        `    <lastmod>${lastmod}</lastmod>\n` +
        `    <changefreq>daily</changefreq>\n` +
        `    <priority>1.0</priority>\n` +
        `  </url>\n` +
        `</urlset>\n`
    );
  });

  app.post('/api/ai/analyze-product', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error: 'AI সেবা সক্রিয় করতে Settings > Secrets প্যানেলে GEMINI_API_KEY যোগ করুন।',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      imageDataUrl?: unknown;
      hintText?: unknown;
      currentName?: unknown;
      currentCategory?: unknown;
      mainCategory?: unknown;
    };

    const imageDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';
    const hintText = typeof body.hintText === 'string' ? body.hintText.trim().slice(0, 400) : '';
    const currentName =
      typeof body.currentName === 'string' ? body.currentName.trim().slice(0, 120) : '';
    const currentCategory =
      typeof body.currentCategory === 'string' ? body.currentCategory.trim().slice(0, 64) : '';
    const mainCategory =
      typeof body.mainCategory === 'string' &&
      ALLOWED_MAIN_CATEGORIES.includes(body.mainCategory as (typeof ALLOWED_MAIN_CATEGORIES)[number])
        ? body.mainCategory
        : 'shoes';

    const parsedImage = imageDataUrl ? parseDataUrlImage(imageDataUrl) : null;
    if (!parsedImage && !hintText && !currentName) {
      res.status(400).json({
        error: 'AI বিশ্লেষণের জন্য কমপক্ষে একটি পণ্যের ছবি বা পণ্যের নাম/বিবরণ দিন।',
      });
      return;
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

      const deptLabel =
        mainCategory === 'panjabi'
          ? 'menswear Panjabi / Kabli'
          : mainCategory === 'three-piece'
            ? 'womenswear Three Piece / Salwar Kameez'
            : 'footwear / shoes';

      const promptLines = [
        `You are an expert fashion merchandising assistant for a Bangladeshi retail store named "BAPARI" specializing in Shoes, Panjabi, and Three Piece.`,
        parsedImage
          ? `Inspect the uploaded ${deptLabel} photo carefully and also consider any shop owner hints below.`
          : `Generate ${deptLabel} catalog details based on the shop owner hints below.`,
        `Main Category: ${mainCategory}`,
        currentName ? `Current Name Input: ${currentName}` : '',
        currentCategory ? `Current Category Input: ${currentCategory}` : '',
        hintText ? `Owner Hint / Instructions: ${hintText}` : '',
        'Rules:',
        '1. Write a natural, appealing Bengali product name (include brief style/fabric word if helpful, max 60 chars).',
        `2. Pick exact sub-category from: ${ALLOWED_CATEGORIES.join(', ')}.`,
        '3. Detect primary color(s) concisely (e.g., Black, Ivory, Navy Blue, Emerald, Maroon).',
        '4. If a size label is visible or mentioned in hints, extract it; otherwise suggest appropriate size range (Shoes: "39-44", Panjabi: "38-44", Three Piece: "Unstitched").',
        '5. Suggest a short 2-letter uppercase code prefix for BAPARI ("SH" for Shoes, "PJ" for Panjabi, "TP" for Three Piece).',
        '6. Write a concise, trustworthy 1-2 sentence Bengali product description highlighting style, comfort, fabric/material, and usage. NEVER mention any price or BDT.',
        '7. Suggest ideal photo studio adjustment values for recommendedEdit based on the lighting/background of the photo: brightness (-15 to 25), contrast (0 to 28), saturation (-10 to 25), warmth (-10 to 15), whiteLift (0 to 45 to brighten light/gray backgrounds toward studio white), sharpen (10 to 40), and a brief 1-sentence Bengali note reasonBn explaining the photo edit.',
      ]
        .filter(Boolean)
        .join('\n');

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (parsedImage) {
        parts.push({
          inlineData: {
            mimeType: parsedImage.mimeType,
            data: parsedImage.data,
          },
        });
      }
      parts.push({ text: promptLines });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              category: { type: Type.STRING },
              color: { type: Type.STRING },
              size: { type: Type.STRING },
              codeSuffix: { type: Type.STRING },
              description: { type: Type.STRING },
              recommendedEdit: {
                type: Type.OBJECT,
                properties: {
                  brightness: { type: Type.NUMBER },
                  contrast: { type: Type.NUMBER },
                  saturation: { type: Type.NUMBER },
                  warmth: { type: Type.NUMBER },
                  whiteLift: { type: Type.NUMBER },
                  sharpen: { type: Type.NUMBER },
                  reasonBn: { type: Type.STRING },
                },
                required: [
                  'brightness',
                  'contrast',
                  'saturation',
                  'warmth',
                  'whiteLift',
                  'sharpen',
                  'reasonBn',
                ],
              },
            },
            required: [
              'name',
              'category',
              'color',
              'size',
              'codeSuffix',
              'description',
              'recommendedEdit',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'AI থেকে কোনো উত্তর পাওয়া যায়নি। আবার চেষ্টা করুন।' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        name?: string;
        category?: string;
        color?: string;
        size?: string;
        codeSuffix?: string;
        description?: string;
        recommendedEdit?: {
          brightness?: number;
          contrast?: number;
          saturation?: number;
          warmth?: number;
          whiteLift?: number;
          sharpen?: number;
          reasonBn?: string;
        };
      };

      const fallbackCategory =
        mainCategory === 'panjabi'
          ? 'Cotton Panjabi'
          : mainCategory === 'three-piece'
            ? 'Cotton Three Piece'
            : 'Shoes';
      const fallbackSuffix =
        mainCategory === 'panjabi' ? 'PJ' : mainCategory === 'three-piece' ? 'TP' : 'SH';

      const safeCategory = ALLOWED_CATEGORIES.includes(
        parsed.category as (typeof ALLOWED_CATEGORIES)[number]
      )
        ? (parsed.category as string)
        : fallbackCategory;

      const cleanSuffix =
        (parsed.codeSuffix || fallbackSuffix)
          .toUpperCase()
          .replace(/[^A-Z]/g, '')
          .slice(0, 3) || fallbackSuffix;

      res.json({
        name: (parsed.name || currentName || '').trim().slice(0, 120),
        category: safeCategory,
        color: (parsed.color || '').trim().slice(0, 48),
        size: (parsed.size || '').trim().slice(0, 32),
        codeSuffix: cleanSuffix,
        description: (parsed.description || '').trim().slice(0, 400),
        recommendedEdit: {
          brightness: clampNumber(parsed.recommendedEdit?.brightness, -20, 25, 8),
          contrast: clampNumber(parsed.recommendedEdit?.contrast, -10, 30, 12),
          saturation: clampNumber(parsed.recommendedEdit?.saturation, -15, 25, 10),
          warmth: clampNumber(parsed.recommendedEdit?.warmth, -15, 15, 2),
          whiteLift: clampNumber(parsed.recommendedEdit?.whiteLift, 0, 45, 22),
          sharpen: clampNumber(parsed.recommendedEdit?.sharpen, 0, 40, 20),
          reasonBn: (
            parsed.recommendedEdit?.reasonBn ||
            'ছবির আলো, কনট্রাস্ট ও ব্যাকগ্রাউন্ড স্টুডিও মানে সাজানো হয়েছে।'
          )
            .trim()
            .slice(0, 160),
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
        res.status(403).json({
          error: 'Gemini API কী সঠিক নয় — Settings > Secrets প্যানেলে গিয়ে কী যাচাই করুন।',
        });
        return;
      }
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        res.status(429).json({
          error: 'AI ব্যবহারের সীমা সাময়িকভাবে পূর্ণ হয়েছে। একটু পরে আবার চেষ্টা করুন।',
        });
        return;
      }
      res.status(500).json({ error: 'AI বিশ্লেষণ সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।' });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const verificationToken = extractGoogleVerificationToken(process.env.GOOGLE_SITE_VERIFICATION);
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1y',
        setHeaders(res, filePath) {
          if (filePath.endsWith('manifest.json')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.endsWith('sw.js')) {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Service-Worker-Allowed', '/');
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        const rawHtml = fs.readFileSync(indexFile, 'utf8');
        const origin = resolvePublicOrigin(req);
        res.setHeader('Cache-Control', 'no-cache');
        res.type('text/html; charset=utf-8').send(renderHtmlWithSeo(rawHtml, origin, verificationToken));
      } else {
        res.status(404).send('Not found');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`BAPARI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
