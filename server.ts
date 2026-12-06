import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface CachedEntry {
  data: unknown;
  cachedAt: number;
}

const parseCache = new Map<string, CachedEntry>();
const CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes

const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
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

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  function decodeHtmlEntities(str: string): string {
    return str
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function extractMetaContent(html: string, keys: string[]): string | null {
    for (const key of keys) {
      const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const r1 = new RegExp(
        `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
        'i'
      );
      const m1 = html.match(r1);
      if (m1?.[1]) return decodeHtmlEntities(m1[1]);
      const r2 = new RegExp(
        `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
        'i'
      );
      const m2 = html.match(r2);
      if (m2?.[1]) return decodeHtmlEntities(m2[1]);
    }
    return null;
  }

  function titleFromUrlSlug(parsedUrl: URL): string {
    const segments = parsedUrl.pathname
      .split('/')
      .map((s) => s.trim())
      .filter(
        (s) =>
          s.length > 2 &&
          !/^(dp|gp|product|products|p|t|buy|en|us|in|uk|item|itm|s|c|\d+)$/i.test(s) &&
          !/^B0[A-Z0-9]{8}$/i.test(s)
      );
    const best = segments.sort((a, b) => b.length - a.length)[0];
    if (!best) return `${parsedUrl.hostname.replace(/^www\./, '')} product`;
    return decodeURIComponent(best)
      .replace(/\.(html?|php|aspx?)$/i, '')
      .replace(/[-_+]+/g, ' ')
      .replace(/\bp\d{6,}\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b\w/g, (ch) => ch.toUpperCase())
      .slice(0, 100);
  }

  function detectCategoryFromText(text: string): 't-shirt' | 'jeans' | 'running_shoes' | 'formal_shoes' {
    const h = text.toLowerCase();
    if (/oxford|derby|loafer|brogue|formal shoe|dress shoe|moccasin/.test(h)) return 'formal_shoes';
    if (/shoe|sneaker|runner|running|trainer|footwear|boot|sandal|slipper|jordan|pegasus|air max/.test(h)) {
      return 'running_shoes';
    }
    if (/jean|denim|trouser|chino|pant|jogger|short|cargo|legging/.test(h)) return 'jeans';
    return 't-shirt';
  }

  app.post('/api/fetch-product', async (req, res) => {
    try {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      if (!rawUrl) {
        return res.status(400).json({ error: 'Enter a product page URL.' });
      }
      const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(normalizedUrl);
      } catch {
        return res.status(400).json({ error: 'Invalid URL format.' });
      }
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        return res.status(400).json({ error: 'Only http and https URLs are supported.' });
      }
      const host = parsedUrl.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host.endsWith('.local') ||
        host === '::1' ||
        /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
      ) {
        return res.status(400).json({ error: 'Private or local addresses are not allowed.' });
      }

      const hostname = parsedUrl.hostname.replace(/^www\./, '');
      const fallbackTitle = titleFromUrlSlug(parsedUrl);
      const fallbackCategory = detectCategoryFromText(`${fallbackTitle} ${parsedUrl.pathname}`);

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      let html = '';
      let blockedReason: string | null = null;
      try {
        const response = await fetch(parsedUrl.toString(), {
          signal: controller.signal,
          redirect: 'follow',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        });
        if (!response.ok) {
          blockedReason = `Store returned HTTP ${response.status} to remote preview; showing link & profile-based sizing.`;
        } else {
          const text = await response.text();
          html = text.slice(0, 450000);
        }
      } catch (err: unknown) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        blockedReason = isAbort
          ? 'Store preview timed out; showing link & profile-based sizing.'
          : 'Store blocks remote preview fetches; showing link & profile-based sizing.';
      } finally {
        clearTimeout(timeout);
      }

      if (!html) {
        return res.json({
          url: parsedUrl.toString(),
          hostname,
          brand: hostname.split('.')[0].toUpperCase(),
          title: fallbackTitle,
          description: 'Live product link loaded from URL. Open Scan Chart or use the Chrome extension for brand-specific size tables.',
          imageUrl: null,
          priceLabel: null,
          detectedCategory: fallbackCategory,
          sizeTableHtml: null,
          foundTable: false,
          fetchStatus: 'url_only',
          notice: blockedReason,
        });
      }

      // Extract JSON-LD Product block if available
      let ldTitle: string | null = null;
      let ldBrand: string | null = null;
      let ldImage: string | null = null;
      let ldPrice: string | null = null;
      const ldBlocks = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
      for (const block of ldBlocks.slice(0, 8)) {
        const inner = block.replace(/^<script[^>]*>|<\/script>$/gi, '').trim();
        try {
          const json = JSON.parse(inner) as Record<string, unknown> | Array<Record<string, unknown>>;
          const items = Array.isArray(json) ? json : [json];
          const prod = items.find((x) => {
            const t = x?.['@type'];
            return t === 'Product' || (Array.isArray(t) && t.includes('Product'));
          });
          if (prod) {
            if (typeof prod.name === 'string') ldTitle = decodeHtmlEntities(prod.name);
            const brandVal = prod.brand as string | { name?: string } | undefined;
            if (typeof brandVal === 'string') ldBrand = decodeHtmlEntities(brandVal);
            else if (brandVal && typeof brandVal.name === 'string') ldBrand = decodeHtmlEntities(brandVal.name);
            const imgVal = prod.image;
            if (typeof imgVal === 'string') ldImage = imgVal;
            else if (Array.isArray(imgVal) && typeof imgVal[0] === 'string') ldImage = imgVal[0];
            const offers = (Array.isArray(prod.offers) ? prod.offers[0] : prod.offers) as
              | { price?: string | number; priceCurrency?: string }
              | undefined;
            if (offers?.price !== undefined) {
              const cur = offers.priceCurrency || '';
              const sym = cur === 'USD' ? '$' : cur === 'INR' ? '₹' : cur === 'GBP' ? '£' : cur === 'EUR' ? '€' : cur ? `${cur} ` : '';
              ldPrice = `${sym}${offers.price}`;
            }
            break;
          }
        } catch {
          // ignore malformed JSON-LD
        }
      }

      const rawTitleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
      const ogTitle = extractMetaContent(html, ['og:title', 'twitter:title']);
      const title = (ldTitle || ogTitle || (rawTitleTag ? decodeHtmlEntities(rawTitleTag) : '') || fallbackTitle).slice(0, 120);

      const description =
        extractMetaContent(html, ['og:description', 'description', 'twitter:description'])?.slice(0, 180) || null;

      let imageUrl = ldImage || extractMetaContent(html, ['og:image', 'og:image:secure_url', 'twitter:image']) || null;
      if (imageUrl && imageUrl.startsWith('//')) {
        imageUrl = `${parsedUrl.protocol}${imageUrl}`;
      } else if (imageUrl && imageUrl.startsWith('/')) {
        imageUrl = `${parsedUrl.origin}${imageUrl}`;
      }
      if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
        imageUrl = null;
      }

      const metaPrice = extractMetaContent(html, ['product:price:amount', 'og:price:amount']);
      const metaCurrency = extractMetaContent(html, ['product:price:currency', 'og:price:currency']);
      const priceLabel =
        ldPrice ||
        (metaPrice
          ? `${metaCurrency === 'INR' ? '₹' : metaCurrency === 'EUR' ? '€' : metaCurrency === 'GBP' ? '£' : metaCurrency === 'USD' ? '$' : metaCurrency ? `${metaCurrency} ` : ''}${metaPrice}`
          : null);

      const tableMatches = html.match(/<table[\s\S]*?<\/table>/gi) || [];
      const sizeTableHtml =
        tableMatches.find((t) =>
          /chest|bust|waist|hip|shoulder|inseam|foot|heel|mondo/i.test(t)
        ) || null;

      const detectedCategory = detectCategoryFromText(`${title} ${parsedUrl.pathname}`);

      return res.json({
        url: parsedUrl.toString(),
        hostname,
        brand: (ldBrand || hostname.split('.')[0]).toUpperCase(),
        title,
        description,
        imageUrl,
        priceLabel,
        detectedCategory,
        sizeTableHtml,
        foundTable: Boolean(sizeTableHtml),
        fetchStatus: sizeTableHtml ? 'full_with_table' : 'metadata_only',
        notice: sizeTableHtml
          ? null
          : 'Loaded live product details. Size chart opens inside a store popup — showing real-time estimated sizing.',
      });
    } catch {
      return res.status(400).json({ error: 'Could not process that URL. Check the format and try again.' });
    }
  });

  app.post('/api/parse-size-chart', async (req, res) => {
    try {
      const { textInput, imageBase64, imageMimeType, brandHint } = req.body as {
        textInput?: string;
        imageBase64?: string;
        imageMimeType?: string;
        brandHint?: string;
      };

      const cleanedText = typeof textInput === 'string' ? textInput.trim() : '';
      const hasImage = typeof imageBase64 === 'string' && imageBase64.length > 0;

      if (!cleanedText && !hasImage) {
        return res.status(400).json({
          error: 'Provide either HTML/text size chart content or upload a size chart image.',
        });
      }

      if (cleanedText.length > 40000) {
        return res.status(400).json({
          error: 'Input text exceeds the 40,000 character limit.',
        });
      }

      if (hasImage) {
        const mime = (imageMimeType || '').toLowerCase();
        if (!ALLOWED_IMAGE_MIME.has(mime)) {
          return res.status(400).json({
            error: 'Unsupported image format. Upload a PNG, JPEG, or WebP size chart image.',
          });
        }
      }

      const hash = crypto
        .createHash('sha256')
        .update(`${cleanedText}|${imageMimeType || ''}|${imageBase64 || ''}|${brandHint || ''}`)
        .digest('hex');

      const cached = parseCache.get(hash);
      if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
        return res.json({
          ...(cached.data as Record<string, unknown>),
          cached: true,
        });
      }

      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error:
            'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets, or switch to the Local HTML Table parser.',
        });
      }

      const instruction = `You are a precision apparel & footwear sizing chart extraction engine.
Extract every size row from the provided HTML table, raw text, or size-chart image.
Convert all numeric body/garment/foot measurements to centimeters (cm) as ranges (min and max).
If a chart only lists a single number (e.g. Chest 96 cm), set min = 94.5 and max = 97.5 (or for foot length, min = val - 0.3, max = val + 0.3).
If values are in inches (detect from headers like "in", '"', "inches", or typical magnitudes like chest 36-44, waist 28-38, foot 9-12), multiply by 2.54 and round to 1 decimal place.
Classify productType as one of: "t-shirt", "jeans", "running_shoes", "formal_shoes", "jacket".
Detect stretchLevel as one of: "none", "low", "medium", "high" based on any fabric notes (default "low" for denim/leather, "medium" for cotton knit, "none" for formal shoes).
Detect regionSystem as one of: "US", "UK", "EU", "IN".
Detect measurementBasis as "body" (user body measurements) or "garment" (flat garment measurements).
Only include measurement keys that actually appear in the chart. Leave absent measurements null/omitted.`;

      const parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [];

      if (hasImage && imageBase64) {
        parts.push({
          inlineData: {
            mimeType: (imageMimeType || 'image/png').toLowerCase(),
            data: imageBase64,
          },
        });
      }

      parts.push({
        text: `${brandHint ? `Brand/Store hint: ${brandHint}\n` : ''}${
          cleanedText
            ? `Extract the structured size chart from the following content:\n\n${cleanedText}`
            : 'Extract the structured size chart from the attached image.'
        }`,
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction: instruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedBrand: { type: Type.STRING },
              detectedTitle: { type: Type.STRING },
              productType: { type: Type.STRING },
              sourceUnit: { type: Type.STRING },
              regionSystem: { type: Type.STRING },
              measurementBasis: { type: Type.STRING },
              stretchLevel: { type: Type.STRING },
              notes: { type: Type.STRING },
              rows: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    us: { type: Type.STRING },
                    uk: { type: Type.STRING },
                    eu: { type: Type.STRING },
                    inSize: { type: Type.STRING },
                    chestMin: { type: Type.NUMBER },
                    chestMax: { type: Type.NUMBER },
                    waistMin: { type: Type.NUMBER },
                    waistMax: { type: Type.NUMBER },
                    hipMin: { type: Type.NUMBER },
                    hipMax: { type: Type.NUMBER },
                    shoulderMin: { type: Type.NUMBER },
                    shoulderMax: { type: Type.NUMBER },
                    inseamMin: { type: Type.NUMBER },
                    inseamMax: { type: Type.NUMBER },
                    footLengthMin: { type: Type.NUMBER },
                    footLengthMax: { type: Type.NUMBER },
                  },
                  required: ['label'],
                },
              },
            },
            required: ['productType', 'sourceUnit', 'regionSystem', 'rows'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(502).json({
          error: 'The AI parser returned an empty response. Please try a clearer image or table.',
        });
      }

      const parsed = JSON.parse(rawText);
      const payload = {
        parsed,
        cached: false,
        engine: 'gemini-4-hydrogen',
      };

      parseCache.set(hash, { data: payload, cachedAt: Date.now() });

      return res.json(payload);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unexpected error parsing size chart.';
      const status =
        message.includes('API_KEY_INVALID') || message.includes('400')
          ? 400
          : message.includes('PERMISSION_DENIED') || message.includes('403')
          ? 403
          : message.includes('RESOURCE_EXHAUSTED') || message.includes('429')
          ? 429
          : 500;
      console.error('[parse-size-chart]', err);
      return res.status(status).json({ error: message });
    }
  });

  if (!isProduction) {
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
    console.log(`Measurely server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
