export type UnitSystem = 'cm' | 'in';
export type RegionSystem = 'US' | 'UK' | 'EU' | 'IN';
export type FitPreference = 'slim' | 'regular' | 'oversized';
export type StretchLevel = 'none' | 'low' | 'medium' | 'high';
export type FootWidth = 'narrow' | 'standard' | 'wide';
export type BetweenSizeStrategy = 'size_up_comfort' | 'anchor_largest' | 'closest_average';
export type ProductCategory = 't-shirt' | 'jeans' | 'running_shoes' | 'formal_shoes' | 'jacket';
export type PlatformId = 'zara' | 'nike' | 'amazon' | 'myntra' | 'flipkart';

export interface RangeCm {
  min: number;
  max: number;
}

export interface MeasurementProfile {
  id: string;
  name: string;
  relation: string;
  chestCm: number;
  waistCm: number;
  hipCm: number;
  shoulderCm: number;
  inseamCm: number;
  footLengthCm: number;
  footWidth: FootWidth;
  fitPreference: FitPreference;
  betweenSizeStrategy: BetweenSizeStrategy;
  preferredRegion: RegionSystem;
}

export interface SizeChartRow {
  label: string;
  regions: Record<RegionSystem, string>;
  inStock?: boolean;
  chest?: RangeCm;
  waist?: RangeCm;
  hip?: RangeCm;
  shoulder?: RangeCm;
  inseam?: RangeCm;
  footLength?: RangeCm;
}

export interface StoreProduct {
  id: string;
  platform: PlatformId;
  platformName: string;
  url: string;
  brand: string;
  title: string;
  subtitle: string;
  priceLabel: string;
  priceValue: number;
  currency: string;
  category: ProductCategory;
  categoryLabel: string;
  fabricNote: string;
  stretchLevel: StretchLevel;
  defaultRegion: RegionSystem;
  imageUrl: string;
  colorName: string;
  colorHex: string;
  extractionMethod: 'DOM Table Scraper' | 'Modal Table Hook' | 'Structured JSON-LD' | 'Vision OCR Fallback';
  hasWideSizing: boolean;
  rating: string;
  reviewCount: number;
  sizeChart: SizeChartRow[];
}

export type MetricKey = 'chest' | 'waist' | 'hip' | 'shoulder' | 'inseam' | 'footLength';

export interface MetricBreakdown {
  key: MetricKey;
  label: string;
  userCm: number;
  adjustedUserCm: number;
  rangeMinCm: number;
  rangeMaxCm: number;
  deltaCm: number; // 0 if inside range, negative if garment is larger (loose), positive if garment is smaller (tight)
  status: 'exact' | 'slightly_snug' | 'snug' | 'slightly_loose' | 'loose';
  score: number; // 0..100
  weight: number;
}

export interface SizeScoreResult {
  row: SizeChartRow;
  displaySize: string;
  overallScore: number; // 0..100
  fitVerdict: 'Best Match' | 'Close Fit' | 'Snug Fit' | 'Relaxed Fit' | 'Not Recommended';
  metrics: MetricBreakdown[];
}

export interface SizeRecommendation {
  recommended: SizeScoreResult;
  runnerUp: SizeScoreResult | null;
  allScores: SizeScoreResult[];
  isBetweenSizes: boolean;
  splitAnchorSummary: string | null;
  widthAdjustmentNote: string | null;
  rationale: string;
  confidenceLabel: 'High confidence' | 'Moderate confidence' | 'Split measurement';
}

export interface ParsedChartPayload {
  detectedBrand?: string;
  detectedTitle?: string;
  productType: ProductCategory;
  sourceUnit: string;
  regionSystem: RegionSystem;
  measurementBasis?: string;
  stretchLevel: StretchLevel;
  notes?: string;
  rows: SizeChartRow[];
}

export interface ExtensionSettings {
  unit: UnitSystem;
  regionOverride: RegionSystem | 'store_default';
  autoHighlight: boolean;
  autoPreselect: boolean;
  showInlineWidget: boolean;
  showPopup: boolean;
}

export interface SpecDecisionState {
  // 1. Target Platforms & Data Extraction
  platforms: PlatformId[];
  universalFallback: boolean;
  extractionStrategy: 'hybrid_dom_vision' | 'dom_only' | 'central_db';
  productDetection: 'schema_nlp_hybrid' | 'url_breadcrumb' | 'llm_classifier';
  // 2. User Measurements & Input
  unitsSupported: 'cm_and_in' | 'cm_only';
  regionalConversion: boolean;
  fitAndStretchEnabled: boolean;
  // 3. Matching Logic & Edge Cases
  betweenSizeDefault: BetweenSizeStrategy;
  footWidthHandling: 'auto_half_size' | 'warn_only' | 'filter_wide_only';
  scoreDisplay: 'percentage_all_sizes' | 'single_best_only';
  // 4. UI & UX
  uiPlacement: 'both_inline_and_popup' | 'inline_only' | 'popup_only';
  autoSelectButton: 'highlight_and_optional_select' | 'highlight_only' | 'no_dom_mutation';
  multiProfiles: boolean;
  // 5. Architecture, Tech Stack & Privacy
  browserTarget: 'chrome_mv3' | 'firefox_mv3' | 'safari_web_ext';
  storageMode: 'local_chrome_storage' | 'cloud_sync';
  aiCostStrategy: 'dom_first_cached_ai' | 'always_ai' | 'offline_db_only';
}
