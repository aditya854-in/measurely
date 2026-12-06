import { useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { ImageUp, Loader2, Trash2 } from 'lucide-react';
import type {
  MeasurementProfile,
  ParsedChartPayload,
  ProductCategory,
  RegionSystem,
  SizeChartRow,
  StretchLevel,
  UnitSystem,
} from '../types/sizing';
import { SAMPLE_PARSER_INPUTS } from '../data/catalog';
import { formatRange, parseLocalSizeChart, recommendSize } from '../lib/sizingEngine';

interface ChartParserStudioProps {
  activeProfile: MeasurementProfile;
  unit: UnitSystem;
}

type ParserEngine = 'gemini' | 'local';

interface RawAiRow {
  label: string;
  us?: string;
  uk?: string;
  eu?: string;
  inSize?: string;
  chestMin?: number;
  chestMax?: number;
  waistMin?: number;
  waistMax?: number;
  hipMin?: number;
  hipMax?: number;
  shoulderMin?: number;
  shoulderMax?: number;
  inseamMin?: number;
  inseamMax?: number;
  footLengthMin?: number;
  footLengthMax?: number;
}

function normalizeAiPayload(raw: {
  detectedBrand?: string;
  detectedTitle?: string;
  productType?: string;
  sourceUnit?: string;
  regionSystem?: string;
  measurementBasis?: string;
  stretchLevel?: string;
  notes?: string;
  rows?: RawAiRow[];
}): ParsedChartPayload {
  const validCategories: ProductCategory[] = [
    't-shirt',
    'jeans',
    'running_shoes',
    'formal_shoes',
    'jacket',
  ];
  const productType = validCategories.includes(raw.productType as ProductCategory)
    ? (raw.productType as ProductCategory)
    : 't-shirt';

  const validRegions: RegionSystem[] = ['US', 'UK', 'EU', 'IN'];
  const regionSystem = validRegions.includes(raw.regionSystem as RegionSystem)
    ? (raw.regionSystem as RegionSystem)
    : 'US';

  const validStretch: StretchLevel[] = ['none', 'low', 'medium', 'high'];
  const stretchLevel = validStretch.includes(raw.stretchLevel as StretchLevel)
    ? (raw.stretchLevel as StretchLevel)
    : 'medium';

  const rows: SizeChartRow[] = (raw.rows || []).map((r) => {
    const row: SizeChartRow = {
      label: r.label,
      inStock: true,
      regions: {
        US: r.us || r.label,
        UK: r.uk || r.label,
        EU: r.eu || r.label,
        IN: r.inSize || r.label,
      },
    };
    if (typeof r.chestMin === 'number' && typeof r.chestMax === 'number') {
      row.chest = { min: r.chestMin, max: r.chestMax };
    }
    if (typeof r.waistMin === 'number' && typeof r.waistMax === 'number') {
      row.waist = { min: r.waistMin, max: r.waistMax };
    }
    if (typeof r.hipMin === 'number' && typeof r.hipMax === 'number') {
      row.hip = { min: r.hipMin, max: r.hipMax };
    }
    if (typeof r.shoulderMin === 'number' && typeof r.shoulderMax === 'number') {
      row.shoulder = { min: r.shoulderMin, max: r.shoulderMax };
    }
    if (typeof r.inseamMin === 'number' && typeof r.inseamMax === 'number') {
      row.inseam = { min: r.inseamMin, max: r.inseamMax };
    }
    if (typeof r.footLengthMin === 'number' && typeof r.footLengthMax === 'number') {
      row.footLength = { min: r.footLengthMin, max: r.footLengthMax };
    }
    return row;
  });

  return {
    detectedBrand: raw.detectedBrand,
    detectedTitle: raw.detectedTitle,
    productType,
    sourceUnit: raw.sourceUnit || 'cm',
    regionSystem,
    measurementBasis: raw.measurementBasis,
    stretchLevel,
    notes: raw.notes,
    rows,
  };
}

export function ChartParserStudio({ activeProfile, unit }: ChartParserStudioProps) {
  const [engine, setEngine] = useState<ParserEngine>('local');
  const [brandHint, setBrandHint] = useState<string>('Zara');
  const [textInput, setTextInput] = useState<string>(SAMPLE_PARSER_INPUTS[0].content);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [parsedResult, setParsedResult] = useState<ParsedChartPayload | null>(() => {
    try {
      return parseLocalSizeChart(SAMPLE_PARSER_INPUTS[0].content);
    } catch {
      return null;
    }
  });
  const [metaNote, setMetaNote] = useState<string>('Local DOM parser · 0 ms · No API call');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const recommendation = useMemo(() => {
    if (!parsedResult || parsedResult.rows.length === 0) return null;
    return recommendSize({
      profile: activeProfile,
      sizeChart: parsedResult.rows,
      category: parsedResult.productType,
      stretchLevel: parsedResult.stretchLevel,
      region: parsedResult.regionSystem,
      hasWideSizing: false,
    });
  }, [parsedResult, activeProfile]);

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorMsg('Please upload a PNG, JPEG, or WebP size chart image.');
      return;
    }
    setErrorMsg(null);
    setEngine('gemini');
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setImagePreview(dataUrl);
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx !== -1) {
        setImageBase64(dataUrl.slice(commaIdx + 1));
        setImageMimeType(file.type);
      }
    };
    reader.readAsDataURL(file);
  }

  function clearImage() {
    setImagePreview(null);
    setImageBase64(null);
    setImageMimeType(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function loadSample(sampleId: string) {
    const found = SAMPLE_PARSER_INPUTS.find((s) => s.id === sampleId);
    if (!found) return;
    clearImage();
    setBrandHint(found.brand);
    setTextInput(found.content);
    setErrorMsg(null);
    if (sampleId === 'flipkart-shoes') {
      setEngine('gemini');
    }
  }

  async function handleExtract() {
    setErrorMsg(null);
    const t0 = performance.now();

    if (engine === 'local') {
      if (imageBase64) {
        setErrorMsg(
          'Static image charts require the AI Vision & Text parser. Switch engine to AI Vision.'
        );
        return;
      }
      try {
        const res = parseLocalSizeChart(textInput);
        const ms = Math.max(1, Math.round(performance.now() - t0));
        setParsedResult(res);
        setMetaNote(`Local DOM parser · ${ms} ms · Zero API cost`);
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : 'Local parsing failed.');
      }
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch('/api/parse-size-chart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          textInput,
          imageBase64: imageBase64 ?? undefined,
          imageMimeType: imageMimeType ?? undefined,
          brandHint,
        }),
      });
      const data = (await response.json()) as {
        error?: string;
        cached?: boolean;
        parsed?: Parameters<typeof normalizeAiPayload>[0];
      };
      if (!response.ok || !data.parsed) {
        throw new Error(data.error || `Parser returned HTTP ${response.status}`);
      }
      const normalized = normalizeAiPayload(data.parsed);
      const ms = Math.round(performance.now() - t0);
      setParsedResult(normalized);
      setMetaNote(
        data.cached
          ? `AI Vision parser · ${ms} ms · Served from SHA-256 cache`
          : `AI Vision parser · ${ms} ms · Normalized to cm`
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to parse size chart with AI.'
      );
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#111318]">
            Size Chart Parser
          </h1>
          <p className="text-[15px] text-[#5A6270] mt-1.5 max-w-2xl">
            Test the hybrid extraction pipeline: run fast deterministic DOM parsing for clean HTML tables, or switch to multimodal AI vision to extract unstructured text and static screenshot charts.
          </p>
        </div>

        <div className="inline-flex p-1 bg-[#EEF0F4] rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setEngine('local')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              engine === 'local'
                ? 'bg-white text-[#111318] shadow-xs'
                : 'text-[#5A6270] hover:text-[#111318]'
            }`}
          >
            Local DOM Table
          </button>
          <button
            type="button"
            onClick={() => setEngine('gemini')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              engine === 'gemini'
                ? 'bg-white text-[#111318] shadow-xs'
                : 'text-[#5A6270] hover:text-[#111318]'
            }`}
          >
            AI Vision & Text
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Input Workbench */}
        <div className="lg:col-span-6 bg-white border border-[#E2E5EC] rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#5A6270]">Load sample</span>
            <div className="flex flex-wrap items-center gap-2">
              {SAMPLE_PARSER_INPUTS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => loadSample(sample.id)}
                  className="text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF] underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="brand-hint" className="block text-xs font-medium text-[#111318] mb-1">
              Brand / Store hint (optional)
            </label>
            <input
              id="brand-hint"
              type="text"
              value={brandHint}
              onChange={(e) => setBrandHint(e.target.value)}
              placeholder="e.g., Zara, Nike, Myntra"
              className="w-full px-3 py-2 text-sm border border-[#CBD1DD] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <div>
            <label htmlFor="chart-raw-input" className="block text-xs font-medium text-[#111318] mb-1">
              Paste HTML table, CSV, or raw size guide text
            </label>
            <textarea
              id="chart-raw-input"
              rows={9}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Paste <table>...</table> HTML or copied size guide text here"
              className="w-full p-3 text-xs font-mono bg-[#F7F8FA] border border-[#CBD1DD] rounded-lg focus:outline-none focus:bg-white focus:border-[#1D4ED8] resize-y"
            />
          </div>

          {/* Static Image Upload Dropzone */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              className="hidden"
              id="chart-image-upload"
            />
            {imagePreview ? (
              <div className="relative border border-[#CBD1DD] rounded-lg p-3 bg-[#F7F8FA] flex items-center gap-3">
                <img
                  src={imagePreview}
                  alt="Uploaded size chart preview"
                  className="w-16 h-16 object-cover rounded border border-[#E2E5EC]"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-[#111318] truncate">
                    Size chart screenshot attached
                  </p>
                  <p className="text-[11px] text-[#5A6270]">
                    Ready for AI Vision extraction
                  </p>
                </div>
                <button
                  type="button"
                  onClick={clearImage}
                  aria-label="Remove uploaded image"
                  className="p-1.5 text-[#5A6270] hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <label
                htmlFor="chart-image-upload"
                className="flex items-center justify-center gap-2 px-4 py-3 border border-dashed border-[#CBD1DD] rounded-lg text-xs text-[#5A6270] hover:border-[#1D4ED8] hover:text-[#111318] transition-colors cursor-pointer"
              >
                <ImageUp className="w-4 h-4" />
                <span>Or upload a static size chart image (PNG, JPG, WebP)</span>
              </label>
            )}
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5 leading-relaxed"
            >
              {errorMsg}
            </p>
          )}

          <button
            type="button"
            disabled={isLoading}
            onClick={handleExtract}
            className="w-full py-2.5 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
            {isLoading
              ? 'Extracting size chart...'
              : engine === 'local'
                ? 'Parse locally & score sizes'
                : 'Extract with AI Vision & score sizes'}
          </button>
        </div>

        {/* Right: Normalized Output + Instant Fit Scoring */}
        <div className="lg:col-span-6 bg-white border border-[#E2E5EC] rounded-xl p-6 space-y-5">
          {!parsedResult || !recommendation ? (
            <p className="text-sm text-[#5A6270] py-16 text-center">
              Run the parser on a sample table or your own size chart to inspect normalized measurements and instant fit scores.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[#E2E5EC]">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#111318]">
                    {parsedResult.detectedTitle || 'Extracted Size Chart'}
                  </h2>
                  <p className="text-xs text-[#5A6270] mt-0.5 font-mono tabular-nums">
                    {parsedResult.productType.replace('_', ' ')} · {parsedResult.stretchLevel} stretch · source {parsedResult.sourceUnit}
                  </p>
                </div>
                <span className="text-[11px] font-mono text-[#7B8392]">{metaNote}</span>
              </div>

              {/* Instant Recommendation Banner */}
              <div className="p-4 rounded-lg bg-[#EFF4FF] border border-[#1D4ED8]/15 flex items-baseline justify-between gap-4">
                <div>
                  <p className="text-xs text-[#5A6270]">
                    Best size for {activeProfile.name} ({activeProfile.fitPreference} fit)
                  </p>
                  <p className="font-display text-2xl font-bold text-[#1D4ED8] mt-0.5 tabular-nums">
                    {recommendation.recommended.displaySize} ({parsedResult.regionSystem})
                  </p>
                  <p className="text-xs text-[#374151] mt-1 leading-relaxed">
                    {recommendation.rationale}
                  </p>
                </div>
                <span className="font-mono text-lg font-bold text-[#111318] tabular-nums shrink-0">
                  {recommendation.recommended.overallScore}%
                </span>
              </div>

              {/* Extracted Rows Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E5EC] text-[#5A6270]">
                      <th className="py-2 pr-3 font-medium">Size</th>
                      <th className="py-2 pr-3 font-medium">EU</th>
                      {recommendation.allScores[0]?.metrics.map((m) => (
                        <th key={m.key} className="py-2 pr-3 font-medium">
                          {m.label} ({unit})
                        </th>
                      ))}
                      <th className="py-2 text-right font-medium">Match</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF0F4] font-mono tabular-nums">
                    {recommendation.allScores.map((item) => {
                      const isBest =
                        item.row.label === recommendation.recommended.row.label;
                      return (
                        <tr
                          key={item.row.label}
                          className={isBest ? 'bg-[#EFF4FF]/70 font-semibold' : ''}
                        >
                          <td className="py-2.5 pr-3 text-[#111318]">{item.displaySize}</td>
                          <td className="py-2.5 pr-3 text-[#5A6270]">
                            {item.row.regions.EU}
                          </td>
                          {item.metrics.map((m) => (
                            <td key={m.key} className="py-2.5 pr-3 text-[#111318]">
                              {formatRange(m.rangeMinCm, m.rangeMaxCm, unit)}
                            </td>
                          ))}
                          <td
                            className={`py-2.5 text-right ${
                              isBest ? 'text-[#1D4ED8]' : 'text-[#5A6270]'
                            }`}
                          >
                            {item.overallScore}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {parsedResult.notes && (
                <p className="text-xs text-[#7B8392] pt-2 border-t border-[#E2E5EC]">
                  {parsedResult.notes}
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
