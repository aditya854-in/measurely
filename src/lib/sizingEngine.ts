import type {
  FootWidth,
  MeasurementProfile,
  MetricBreakdown,
  MetricKey,
  ParsedChartPayload,
  ProductCategory,
  RegionSystem,
  SizeChartRow,
  SizeRecommendation,
  SizeScoreResult,
  StretchLevel,
  UnitSystem,
} from '../types/sizing';

const CM_PER_INCH = 2.54;

export function cmToIn(cm: number): number {
  return Math.round((cm / CM_PER_INCH) * 10) / 10;
}

export function inToCm(inches: number): number {
  return Math.round(inches * CM_PER_INCH * 10) / 10;
}

export function formatMeasure(cm: number, unit: UnitSystem): string {
  if (unit === 'in') {
    return `${cmToIn(cm).toFixed(1)} in`;
  }
  return `${(Math.round(cm * 10) / 10).toFixed(1)} cm`;
}

export function formatRange(minCm: number, maxCm: number, unit: UnitSystem): string {
  if (unit === 'in') {
    const lo = cmToIn(minCm).toFixed(1);
    const hi = cmToIn(maxCm).toFixed(1);
    return lo === hi ? `${lo}"` : `${lo}–${hi}"`;
  }
  const lo = Math.round(minCm * 10) / 10;
  const hi = Math.round(maxCm * 10) / 10;
  return lo === hi ? `${lo} cm` : `${lo}–${hi} cm`;
}

const METRIC_LABELS: Record<MetricKey, string> = {
  chest: 'Chest',
  waist: 'Waist',
  hip: 'Hip',
  shoulder: 'Shoulder',
  inseam: 'Inseam',
  footLength: 'Foot length',
};

const CATEGORY_WEIGHTS: Record<ProductCategory, Partial<Record<MetricKey, number>>> = {
  't-shirt': { chest: 0.48, shoulder: 0.30, waist: 0.22 },
  jacket: { chest: 0.45, shoulder: 0.35, waist: 0.20 },
  jeans: { waist: 0.46, hip: 0.34, inseam: 0.20 },
  running_shoes: { footLength: 1.0 },
  formal_shoes: { footLength: 1.0 },
};

const STRETCH_TIGHT_FORGIVENESS_CM: Record<StretchLevel, number> = {
  none: 0,
  low: 0.6,
  medium: 1.5,
  high: 2.6,
};

function getFitOffsetCm(
  preference: MeasurementProfile['fitPreference'],
  metric: MetricKey,
  category: ProductCategory
): number {
  if (category === 'running_shoes' || category === 'formal_shoes') {
    return 0;
  }
  if (metric === 'inseam') return 0;

  if (preference === 'slim') {
    return metric === 'shoulder' ? -0.5 : -1.5;
  }
  if (preference === 'oversized') {
    return metric === 'shoulder' ? 1.5 : 3.5;
  }
  return 0;
}

function getFootWidthOffsetCm(
  footWidth: FootWidth,
  category: ProductCategory,
  hasWideSizing: boolean
): number {
  if (category !== 'running_shoes' && category !== 'formal_shoes') return 0;
  if (hasWideSizing) return 0;
  if (footWidth === 'wide') {
    return category === 'formal_shoes' ? 0.5 : 0.4;
  }
  if (footWidth === 'narrow') {
    return -0.15;
  }
  return 0;
}

function getProfileMetricCm(profile: MeasurementProfile, key: MetricKey): number {
  switch (key) {
    case 'chest':
      return profile.chestCm;
    case 'waist':
      return profile.waistCm;
    case 'hip':
      return profile.hipCm;
    case 'shoulder':
      return profile.shoulderCm;
    case 'inseam':
      return profile.inseamCm;
    case 'footLength':
      return profile.footLengthCm;
  }
}

export function getDisplaySize(row: SizeChartRow, region: RegionSystem): string {
  return row.regions[region] || row.label;
}

function scoreSingleMetric(
  userCm: number,
  adjustedCm: number,
  minCm: number,
  maxCm: number,
  key: MetricKey,
  stretch: StretchLevel
): { score: number; deltaCm: number; status: MetricBreakdown['status'] } {
  const isShoe = key === 'footLength';
  const forgiveness = isShoe ? 0 : STRETCH_TIGHT_FORGIVENESS_CM[stretch];
  const center = (minCm + maxCm) / 2;
  const halfSpan = Math.max((maxCm - minCm) / 2, isShoe ? 0.25 : 1.0);

  if (adjustedCm >= minCm && adjustedCm <= maxCm) {
    // Inside ideal range: 94..100 based on distance from center
    const distFromCenter = Math.abs(adjustedCm - center) / halfSpan;
    const score = Math.round(100 - distFromCenter * 6);
    return { score, deltaCm: 0, status: 'exact' };
  }

  if (adjustedCm > maxCm) {
    // Garment/shoe is smaller than user target -> tight/snug
    const rawOver = adjustedCm - maxCm;
    const effectiveOver = Math.max(0, rawOver - forgiveness);
    const penaltyRate = isShoe ? 38 : key === 'shoulder' ? 14 : 9.5;
    const score = Math.max(12, Math.round(92 - effectiveOver * penaltyRate));
    const status: MetricBreakdown['status'] =
      rawOver <= (isShoe ? 0.35 : 2.0 + forgiveness * 0.5) ? 'slightly_snug' : 'snug';
    return {
      score,
      deltaCm: Math.round(rawOver * 10) / 10,
      status,
    };
  }

  // adjustedCm < minCm -> garment/shoe is larger than user target -> loose
  const under = minCm - adjustedCm;
  const penaltyRate = isShoe ? 32 : key === 'inseam' ? 6 : 7.0;
  const score = Math.max(18, Math.round(93 - under * penaltyRate));
  const status: MetricBreakdown['status'] =
    under <= (isShoe ? 0.4 : 2.8) ? 'slightly_loose' : 'loose';
  return {
    score,
    deltaCm: -Math.round(under * 10) / 10,
    status,
  };
}

export function recommendSize(params: {
  profile: MeasurementProfile;
  sizeChart: SizeChartRow[];
  category: ProductCategory;
  stretchLevel: StretchLevel;
  region: RegionSystem;
  hasWideSizing?: boolean;
}): SizeRecommendation {
  const {
    profile,
    sizeChart,
    category,
    stretchLevel,
    region,
    hasWideSizing = false,
  } = params;

  const isFootwear = category === 'running_shoes' || category === 'formal_shoes';
  const baseWeights = CATEGORY_WEIGHTS[category] || { chest: 0.5, waist: 0.5 };
  const widthOffset = getFootWidthOffsetCm(profile.footWidth, category, hasWideSizing);

  const scoredRows: SizeScoreResult[] = sizeChart.map((row) => {
    const availableKeys = (Object.keys(METRIC_LABELS) as MetricKey[]).filter(
      (k) => row[k] !== undefined
    );

    const rawWeightSum = availableKeys.reduce(
      (sum, k) => sum + (baseWeights[k] ?? 0.25),
      0
    );

    const metrics: MetricBreakdown[] = availableKeys.map((key) => {
      const range = row[key]!;
      const weight = (baseWeights[key] ?? 0.25) / (rawWeightSum || 1);
      const userCm = getProfileMetricCm(profile, key);
      const fitOffset = getFitOffsetCm(profile.fitPreference, key, category);
      const adjustedUserCm =
        Math.round((userCm + fitOffset + (key === 'footLength' ? widthOffset : 0)) * 10) / 10;

      const { score, deltaCm, status } = scoreSingleMetric(
        userCm,
        adjustedUserCm,
        range.min,
        range.max,
        key,
        stretchLevel
      );

      return {
        key,
        label: METRIC_LABELS[key],
        userCm,
        adjustedUserCm,
        rangeMinCm: range.min,
        rangeMaxCm: range.max,
        deltaCm,
        status,
        score,
        weight,
      };
    });

    const weightedScore =
      metrics.length > 0
        ? Math.round(metrics.reduce((acc, m) => acc + m.score * m.weight, 0))
        : 50;

    let fitVerdict: SizeScoreResult['fitVerdict'] = 'Close Fit';
    if (weightedScore >= 90) {
      fitVerdict = 'Best Match';
    } else if (weightedScore >= 78) {
      const avgDelta =
        metrics.reduce((sum, m) => sum + m.deltaCm * m.weight, 0);
      fitVerdict = avgDelta > 0.6 ? 'Snug Fit' : avgDelta < -0.6 ? 'Relaxed Fit' : 'Close Fit';
    } else {
      fitVerdict = 'Not Recommended';
    }

    return {
      row,
      displaySize: getDisplaySize(row, region),
      overallScore: weightedScore,
      fitVerdict,
      metrics,
    };
  });

  // Find best size per individual metric to detect split anchors (e.g., chest = M, waist = L)
  const bestIndexByMetric = new Map<MetricKey, number>();
  const sampleMetrics = scoredRows[0]?.metrics ?? [];
  for (const m of sampleMetrics) {
    let bestIdx = 0;
    let bestScore = -1;
    scoredRows.forEach((sr, idx) => {
      const found = sr.metrics.find((x) => x.key === m.key);
      if (found && found.score > bestScore) {
        bestScore = found.score;
        bestIdx = idx;
      }
    });
    bestIndexByMetric.set(m.key, bestIdx);
  }

  const distinctAnchorIndices = Array.from(new Set(bestIndexByMetric.values())).sort(
    (a, b) => a - b
  );
  const hasSplitAnchors = !isFootwear && distinctAnchorIndices.length > 1;

  // Rank by overallScore descending
  const sortedByScore = [...scoredRows].sort((a, b) => {
    if (b.overallScore !== a.overallScore) return b.overallScore - a.overallScore;
    return sizeChart.indexOf(b.row) - sizeChart.indexOf(a.row);
  });

  let recommended = sortedByScore[0];
  let runnerUp = sortedByScore[1] ?? null;

  const isCloseScore =
    runnerUp !== null && Math.abs(recommended.overallScore - runnerUp.overallScore) <= 6;
  const isBetweenSizes = hasSplitAnchors || isCloseScore;

  // Apply Between-Size Tie-Breaking Strategy
  if (isBetweenSizes && runnerUp) {
    const recIdx = sizeChart.indexOf(recommended.row);
    const runIdx = sizeChart.indexOf(runnerUp.row);

    if (profile.betweenSizeStrategy === 'size_up_comfort') {
      const largerIdx = Math.max(recIdx, runIdx);
      if (largerIdx !== recIdx && Math.abs(recommended.overallScore - runnerUp.overallScore) <= 9) {
        runnerUp = recommended;
        recommended = scoredRows[largerIdx];
      }
    } else if (profile.betweenSizeStrategy === 'anchor_largest' && hasSplitAnchors) {
      const largestAnchorIdx = Math.max(...distinctAnchorIndices);
      if (largestAnchorIdx !== recIdx) {
        runnerUp = recommended;
        recommended = scoredRows[largestAnchorIdx];
      }
    }
    // 'closest_average' preserves highest overallScore
  }

  // Build split anchor human-readable summary
  let splitAnchorSummary: string | null = null;
  if (hasSplitAnchors) {
    const parts: string[] = [];
    bestIndexByMetric.forEach((idx, key) => {
      parts.push(`${METRIC_LABELS[key]} matches ${scoredRows[idx].displaySize}`);
    });
    splitAnchorSummary = parts.slice(0, 2).join(', while ');
  }

  // Build footwear width adjustment note
  let widthAdjustmentNote: string | null = null;
  if (isFootwear) {
    if (profile.footWidth === 'wide' && !hasWideSizing) {
      widthAdjustmentNote = `Store lists length-only sizes. Added +${widthOffset.toFixed(
        1
      )} cm comfort buffer (about +0.5 size) for wide feet.`;
    } else if (profile.footWidth === 'wide' && hasWideSizing) {
      widthAdjustmentNote = `This store offers a Wide (2E) last — select ${recommended.displaySize} Wide for optimal forefoot room.`;
    } else if (profile.footWidth === 'narrow') {
      widthAdjustmentNote =
        'Narrow foot profile detected — standard last may need snug lacing or a thin insole.';
    }
  }

  // Ensure the recommended row gets "Best Match" label if it's >= 78
  const finalScores = scoredRows.map((sr) => ({
    ...sr,
    fitVerdict:
      sr.row.label === recommended.row.label
        ? ('Best Match' as const)
        : sr.fitVerdict === 'Best Match'
          ? ('Close Fit' as const)
          : sr.fitVerdict,
  }));

  const finalRecommended = finalScores.find((s) => s.row.label === recommended.row.label)!;
  const finalRunnerUp = runnerUp
    ? finalScores.find((s) => s.row.label === runnerUp!.row.label) ?? null
    : null;

  const strategyLabel =
    profile.betweenSizeStrategy === 'size_up_comfort'
      ? 'Size up for comfort'
      : profile.betweenSizeStrategy === 'anchor_largest'
        ? 'Prioritize largest anchor'
        : 'Closest weighted average';

  let rationale = '';
  if (isFootwear) {
    rationale = `Matched your ${profile.footLengthCm.toFixed(1)} cm foot length (${profile.footWidth} width) to ${finalRecommended.displaySize} (${region}).`;
  } else if (splitAnchorSummary) {
    rationale = `${splitAnchorSummary}. Recommending ${finalRecommended.displaySize} using "${strategyLabel}", ${profile.fitPreference} fit preference, and ${stretchLevel} fabric stretch.`;
  } else {
    rationale = `Strong alignment across all measurements for a ${profile.fitPreference} fit with ${stretchLevel} fabric stretch.`;
  }

  const confidenceLabel: SizeRecommendation['confidenceLabel'] =
    finalRecommended.overallScore >= 90 && !hasSplitAnchors
      ? 'High confidence'
      : hasSplitAnchors
        ? 'Split measurement'
        : 'Moderate confidence';

  return {
    recommended: finalRecommended,
    runnerUp: finalRunnerUp,
    allScores: finalScores,
    isBetweenSizes,
    splitAnchorSummary,
    widthAdjustmentNote,
    rationale,
    confidenceLabel,
  };
}

/**
 * Universal regional conversion estimate directly from a user's measurement profile
 */
export interface UniversalConversionRow {
  category: string;
  basis: string;
  us: string;
  uk: string;
  eu: string;
  inSize: string;
}

export function getUniversalProfileConversions(
  profile: MeasurementProfile
): UniversalConversionRow[] {
  // Tops by chest cm
  const c = profile.chestCm;
  const top =
    c < 90
      ? { us: 'XS', uk: 'XS (34)', eu: '44', inSize: '36 / XS' }
      : c < 96
        ? { us: 'S', uk: 'S (36)', eu: '46', inSize: '38 / S' }
        : c < 103
          ? { us: 'M', uk: 'M (38–40)', eu: '48–50', inSize: '40 / M' }
          : c < 110
            ? { us: 'L', uk: 'L (42)', eu: '52', inSize: '42 / L' }
            : c < 118
              ? { us: 'XL', uk: 'XL (44)', eu: '54', inSize: '44 / XL' }
              : { us: 'XXL', uk: 'XXL (46)', eu: '56', inSize: '46 / XXL' };

  // Bottoms by waist cm
  const wIn = Math.round(profile.waistCm / CM_PER_INCH);
  const wEu = wIn + 16;

  // Footwear by foot length cm (adjusted slightly if wide)
  const fl = profile.footLengthCm + (profile.footWidth === 'wide' ? 0.3 : 0);
  const shoeTable = [
    { max: 24.0, us: '6', uk: '5', eu: '38.5', inSize: '5' },
    { max: 24.5, us: '6.5', uk: '5.5', eu: '39', inSize: '5.5' },
    { max: 25.0, us: '7', uk: '6', eu: '40', inSize: '6' },
    { max: 25.5, us: '7.5', uk: '6.5', eu: '40.5', inSize: '6.5' },
    { max: 26.0, us: '8', uk: '7', eu: '41', inSize: '7' },
    { max: 26.5, us: '8.5', uk: '7.5', eu: '42', inSize: '7.5' },
    { max: 27.0, us: '9', uk: '8', eu: '42.5', inSize: '8' },
    { max: 27.5, us: '9.5', uk: '8.5', eu: '43', inSize: '8.5' },
    { max: 28.0, us: '10', uk: '9', eu: '44', inSize: '9' },
    { max: 28.5, us: '10.5', uk: '9.5', eu: '44.5', inSize: '9.5' },
    { max: 29.0, us: '11', uk: '10', eu: '45', inSize: '10' },
    { max: 30.0, us: '12', uk: '11', eu: '46', inSize: '11' },
  ];
  const shoe = shoeTable.find((s) => fl <= s.max) ?? shoeTable[shoeTable.length - 1];

  return [
    {
      category: 'Tops & Shirts',
      basis: `${profile.chestCm.toFixed(1)} cm chest`,
      ...top,
    },
    {
      category: 'Trousers & Denim',
      basis: `${profile.waistCm.toFixed(1)} cm waist`,
      us: `W${wIn}`,
      uk: `${wIn}"`,
      eu: `${wEu}`,
      inSize: `${wIn}`,
    },
    {
      category: 'Footwear',
      basis: `${profile.footLengthCm.toFixed(1)} cm · ${profile.footWidth}`,
      us: `US ${shoe.us}`,
      uk: `UK ${shoe.uk}`,
      eu: `EU ${shoe.eu}`,
      inSize: `IN ${shoe.inSize}`,
    },
  ];
}

/**
 * Deterministic local HTML / Tab / CSV table parser (zero API cost fast path)
 */
function parseRangeNumber(raw: string, isInches: boolean, isShoe: boolean): { min: number; max: number } | undefined {
  const cleaned = raw.replace(/cm|in|inches|"|'/gi, '').trim();
  const rangeMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)/i);
  if (rangeMatch) {
    let lo = parseFloat(rangeMatch[1]);
    let hi = parseFloat(rangeMatch[2]);
    if (isInches) {
      lo = inToCm(lo);
      hi = inToCm(hi);
    }
    return { min: Math.min(lo, hi), max: Math.max(lo, hi) };
  }
  const singleMatch = cleaned.match(/(\d+(?:\.\d+)?)/);
  if (singleMatch) {
    let val = parseFloat(singleMatch[1]);
    if (isInches) val = inToCm(val);
    const pad = isShoe ? 0.25 : 1.5;
    return {
      min: Math.round((val - pad) * 10) / 10,
      max: Math.round((val + pad) * 10) / 10,
    };
  }
  return undefined;
}

export function parseLocalSizeChart(input: string): ParsedChartPayload {
  const trimmed = input.trim();
  let matrix: string[][] = [];

  if (trimmed.includes('<tr') && trimmed.includes('<t')) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(trimmed, 'text/html');
    const trs = Array.from(doc.querySelectorAll('tr'));
    matrix = trs
      .map((tr) =>
        Array.from(tr.querySelectorAll('th, td')).map((cell) =>
          (cell.textContent || '').replace(/\s+/g, ' ').trim()
        )
      )
      .filter((r) => r.length >= 2);
  } else {
    matrix = trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        if (line.includes('|')) return line.split('|').map((s) => s.trim()).filter(Boolean);
        if (line.includes('\t')) return line.split('\t').map((s) => s.trim());
        if (line.includes(',')) return line.split(',').map((s) => s.trim());
        return line.split(/\s{2,}/).map((s) => s.trim());
      })
      .filter((r) => r.length >= 2 && !r.every((c) => /^[-:]+$/.test(c)));
  }

  if (matrix.length < 2) {
    throw new Error(
      'Local DOM parser needs a structured HTML <table> or delimited rows. Switch to Gemini AI Vision/Text for unstructured text or screenshots.'
    );
  }

  const headers = matrix[0].map((h) => h.toLowerCase());
  const fullHeaderText = headers.join(' ');
  const isInches =
    /\b(in|inch|inches)\b|"/.test(fullHeaderText) && !/\bcm\b/.test(fullHeaderText);

  const colIndex = {
    size: headers.findIndex((h) => /size|label|us|uk|eu/.test(h)),
    us: headers.findIndex((h) => /\bus\b/.test(h)),
    uk: headers.findIndex((h) => /\buk\b/.test(h)),
    eu: headers.findIndex((h) => /\beu\b/.test(h)),
    inCol: headers.findIndex((h) => /\b(in|india)\b/.test(h) && !/inch|inseam/.test(h)),
    chest: headers.findIndex((h) => /chest|bust/.test(h)),
    waist: headers.findIndex((h) => /waist/.test(h)),
    hip: headers.findIndex((h) => /hip|seat/.test(h)),
    shoulder: headers.findIndex((h) => /shoulder/.test(h)),
    inseam: headers.findIndex((h) => /inseam|inside leg/.test(h)),
    footLength: headers.findIndex((h) => /foot|heel|mondo|jp|cm\b|length/.test(h)),
  };

  if (colIndex.size === -1) colIndex.size = 0;

  const isShoe =
    colIndex.footLength !== -1 && colIndex.chest === -1 && colIndex.waist === -1;
  const isJeans = colIndex.waist !== -1 && colIndex.chest === -1;
  const productType: ProductCategory = isShoe
    ? 'running_shoes'
    : isJeans
      ? 'jeans'
      : 't-shirt';

  const rows: SizeChartRow[] = matrix.slice(1).map((cols) => {
    const label = cols[colIndex.size] || cols[0];
    const row: SizeChartRow = {
      label,
      inStock: true,
      regions: {
        US: colIndex.us !== -1 && cols[colIndex.us] ? cols[colIndex.us] : label,
        UK: colIndex.uk !== -1 && cols[colIndex.uk] ? cols[colIndex.uk] : label,
        EU: colIndex.eu !== -1 && cols[colIndex.eu] ? cols[colIndex.eu] : label,
        IN: colIndex.inCol !== -1 && cols[colIndex.inCol] ? cols[colIndex.inCol] : label,
      },
    };

    if (colIndex.chest !== -1 && cols[colIndex.chest]) {
      row.chest = parseRangeNumber(cols[colIndex.chest], isInches, false);
    }
    if (colIndex.waist !== -1 && cols[colIndex.waist]) {
      row.waist = parseRangeNumber(cols[colIndex.waist], isInches, false);
    }
    if (colIndex.hip !== -1 && cols[colIndex.hip]) {
      row.hip = parseRangeNumber(cols[colIndex.hip], isInches, false);
    }
    if (colIndex.shoulder !== -1 && cols[colIndex.shoulder]) {
      row.shoulder = parseRangeNumber(cols[colIndex.shoulder], isInches, false);
    }
    if (colIndex.inseam !== -1 && cols[colIndex.inseam]) {
      row.inseam = parseRangeNumber(cols[colIndex.inseam], isInches, false);
    }
    if (isShoe && colIndex.footLength !== -1 && cols[colIndex.footLength]) {
      row.footLength = parseRangeNumber(cols[colIndex.footLength], isInches, true);
    }

    return row;
  }).filter((r) => r.chest || r.waist || r.hip || r.shoulder || r.inseam || r.footLength);

  if (rows.length === 0) {
    throw new Error(
      'Could not detect numeric measurement columns locally. Try the Gemini AI parser for messy or non-standard charts.'
    );
  }

  return {
    detectedBrand: 'Local DOM Extract',
    detectedTitle: isShoe ? 'Footwear Size Table' : isJeans ? 'Denim / Trouser Chart' : 'Tops Size Table',
    productType,
    sourceUnit: isInches ? 'in (converted to cm)' : 'cm',
    regionSystem: 'US',
    measurementBasis: 'body',
    stretchLevel: isShoe ? 'none' : isJeans ? 'low' : 'medium',
    notes: 'Parsed deterministically in-browser with zero network latency or API usage.',
    rows,
  };
}
