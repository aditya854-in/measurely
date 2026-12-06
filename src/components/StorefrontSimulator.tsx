import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Loader2,
  Lock,
  Minus,
  Plus,
  Ruler,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ExtensionSettings,
  MeasurementProfile,
  ProductCategory,
  RegionSystem,
  SizeChartRow,
  StoreProduct,
} from '../types/sizing';
import {
  formatMeasure,
  formatRange,
  parseLocalSizeChart,
  recommendSize,
} from '../lib/sizingEngine';
import { ProductImage } from './ProductImage';
import { ExtensionPopup } from './ExtensionPopup';

interface CartItem {
  productId: string;
  title: string;
  brand: string;
  platformName: string;
  sizeDisplay: string;
  region: RegionSystem;
  priceLabel: string;
  priceValue: number;
  imageUrl: string;
  quantity: number;
}

interface SavedLiveUrl {
  url: string;
  hostname: string;
  title: string;
  category: ProductCategory;
}

const RECENT_URLS_KEY = 'measurely_recent_live_urls_v1';

interface StorefrontSimulatorProps {
  products: StoreProduct[];
  profiles: MeasurementProfile[];
  activeProfile: MeasurementProfile;
  settings: ExtensionSettings;
  onSelectProfile: (id: string) => void;
  onUpdateProfile: (id: string, patch: Partial<MeasurementProfile>) => void;
  onUpdateSettings: (patch: Partial<ExtensionSettings>) => void;
  onOpenProfilesTab: () => void;
  onOpenScanTab: () => void;
  onOpenInstallModal: () => void;
}

export function StorefrontSimulator({
  products,
  profiles,
  activeProfile,
  settings,
  onSelectProfile,
  onUpdateProfile,
  onUpdateSettings,
  onOpenProfilesTab,
  onOpenScanTab,
  onOpenInstallModal,
}: StorefrontSimulatorProps) {
  const [activeProductId, setActiveProductId] = useState<string>(products[0].id);
  const [liveProduct, setLiveProduct] = useState<StoreProduct | null>(null);
  const [addressInput, setAddressInput] = useState<string>(products[0].url);
  const [fetchingUrl, setFetchingUrl] = useState<boolean>(false);
  const [urlNotice, setUrlNotice] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [selectedSizeLabel, setSelectedSizeLabel] = useState<string | null>(null);
  const [showSizeChartModal, setShowSizeChartModal] = useState<boolean>(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [showCartDrawer, setShowCartDrawer] = useState<boolean>(false);
  const [addedFeedback, setAddedFeedback] = useState<boolean>(false);
  const [recentUrls, setRecentUrls] = useState<SavedLiveUrl[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_URLS_KEY);
      return raw ? (JSON.parse(raw) as SavedLiveUrl[]) : [];
    } catch {
      return [];
    }
  });

  const addressInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(RECENT_URLS_KEY, JSON.stringify(recentUrls));
    } catch {
      // ignore
    }
  }, [recentUrls]);

  const fallbackChartForCategory = useCallback(
    (cat: ProductCategory): { chart: SizeChartRow[]; image: string; defaultRegion: RegionSystem } => {
      const template =
        products.find((p) => p.category === cat) ??
        products.find((p) => p.category === 't-shirt') ??
        products[0];
      return {
        chart: template.sizeChart,
        image: template.imageUrl,
        defaultRegion: template.defaultRegion,
      };
    },
    [products]
  );

  const loadLiveUrl = useCallback(
    async (rawUrl: string) => {
      const query = rawUrl.trim();
      if (!query) return;

      const matchingDemo = products.find((p) => p.url === query);
      if (matchingDemo) {
        setLiveProduct(null);
        setActiveProductId(matchingDemo.id);
        setAddressInput(matchingDemo.url);
        setUrlNotice(null);
        return;
      }

      setAddressInput(query);
      setFetchingUrl(true);
      setUrlNotice(null);
      try {
        const res = await fetch('/api/fetch-product', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: query }),
        });
        const data = (await res.json()) as {
          error?: string;
          url?: string;
          hostname?: string;
          brand?: string;
          title?: string;
          description?: string | null;
          imageUrl?: string | null;
          priceLabel?: string | null;
          detectedCategory?: ProductCategory;
          sizeTableHtml?: string | null;
          foundTable?: boolean;
          notice?: string | null;
        };

        if (!res.ok) {
          setUrlNotice(data.error || 'Invalid product URL.');
          return;
        }

        const finalUrl = data.url || query;
        const hostname = data.hostname || 'Live Store';
        let category: ProductCategory = data.detectedCategory || 't-shirt';
        const fallback = fallbackChartForCategory(category);
        let chartRows = fallback.chart;
        let stretch: StoreProduct['stretchLevel'] =
          category === 'formal_shoes' ? 'none' : category === 'jeans' ? 'low' : 'medium';
        let region: RegionSystem = fallback.defaultRegion;
        let method: StoreProduct['extractionMethod'] = 'Structured JSON-LD';

        if (data.foundTable && data.sizeTableHtml) {
          try {
            const parsed = parseLocalSizeChart(data.sizeTableHtml);
            chartRows = parsed.rows;
            category = parsed.productType;
            stretch = parsed.stretchLevel;
            region = parsed.regionSystem;
            method = 'DOM Table Scraper';
          } catch {
            // Keep baseline category chart if table was non-standard
          }
        }

        const catLabel =
          category === 'jeans'
            ? 'Jeans'
            : category === 'running_shoes'
              ? 'Running Shoes'
              : category === 'formal_shoes'
                ? 'Formal Shoes'
                : 'Tops / Shirt';

        const numericPrice = data.priceLabel
          ? parseFloat(data.priceLabel.replace(/[^0-9.]/g, '')) || 0
          : 0;

        const nextLive: StoreProduct = {
          id: `live-${finalUrl}`,
          platform: 'amazon',
          platformName: hostname,
          url: finalUrl,
          brand: data.brand || hostname.toUpperCase(),
          title: data.title || hostname,
          subtitle: data.description || `Live product loaded from ${hostname}`,
          priceLabel: data.priceLabel || 'Live URL',
          priceValue: numericPrice,
          currency: 'USD',
          category,
          categoryLabel: catLabel,
          fabricNote: data.foundTable
            ? 'Matched directly from page HTML size chart'
            : 'Using standard profile sizing (paste exact chart in Scan Chart)',
          stretchLevel: stretch,
          defaultRegion: region,
          imageUrl: data.imageUrl || fallback.image,
          colorName: hostname,
          colorHex: '#1D4ED8',
          extractionMethod: method,
          hasWideSizing: false,
          rating: data.foundTable ? 'Exact' : 'Est.',
          reviewCount: chartRows.length,
          sizeChart: chartRows,
        };

        setLiveProduct(nextLive);
        setAddressInput(finalUrl);
        setUrlNotice(data.notice || null);

        setRecentUrls((prev) => {
          const filtered = prev.filter((item) => item.url !== finalUrl);
          return [
            { url: finalUrl, hostname, title: nextLive.title, category },
            ...filtered,
          ].slice(0, 5);
        });
      } catch {
        setUrlNotice('Could not reach the local server to inspect that URL.');
      } finally {
        setFetchingUrl(false);
      }
    },
    [products, fallbackChartForCategory]
  );

  // Auto-load if user opens web app with ?url=... (e.g., from the Chrome extension!)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const incomingUrl = params.get('url');
    if (incomingUrl && incomingUrl.trim()) {
      void loadLiveUrl(incomingUrl.trim());
    }
  }, [loadLiveUrl]);

  const product = useMemo(() => {
    if (liveProduct) return liveProduct;
    return products.find((p) => p.id === activeProductId) ?? products[0];
  }, [liveProduct, products, activeProductId]);

  const effectiveRegion: RegionSystem =
    settings.regionOverride === 'store_default'
      ? product.defaultRegion
      : settings.regionOverride;

  const isFootwear =
    product.category === 'running_shoes' || product.category === 'formal_shoes';
  const isJeans = product.category === 'jeans';

  const recommendation = useMemo(
    () =>
      recommendSize({
        profile: activeProfile,
        sizeChart: product.sizeChart,
        category: product.category,
        stretchLevel: product.stretchLevel,
        region: effectiveRegion,
        hasWideSizing: product.hasWideSizing,
      }),
    [activeProfile, product, effectiveRegion]
  );

  useEffect(() => {
    if (settings.autoPreselect) {
      setSelectedSizeLabel(recommendation.recommended.row.label);
    }
  }, [
    product.id,
    activeProfile.id,
    settings.autoPreselect,
    recommendation.recommended.row.label,
  ]);

  const activeScoreRow = useMemo(() => {
    if (selectedSizeLabel) {
      return (
        recommendation.allScores.find((s) => s.row.label === selectedSizeLabel) ??
        recommendation.recommended
      );
    }
    return recommendation.recommended;
  }, [selectedSizeLabel, recommendation]);

  function selectDemoStore(item: StoreProduct) {
    setLiveProduct(null);
    setActiveProductId(item.id);
    setAddressInput(item.url);
    setUrlNotice(null);
  }

  function handleDeleteRecentUrl(urlToRemove: string) {
    setRecentUrls((prev) => prev.filter((item) => item.url !== urlToRemove));
    if (liveProduct && liveProduct.url === urlToRemove) {
      selectDemoStore(products[0]);
      if (window.location.search.includes('url=')) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    }
  }

  function handleClearAddressInput() {
    setAddressInput('');
    addressInputRef.current?.focus();
  }

  function handleLiveCategoryChange(newCat: ProductCategory) {
    if (!liveProduct) return;
    const fb = fallbackChartForCategory(newCat);
    const label =
      newCat === 'jeans'
        ? 'Jeans'
        : newCat === 'running_shoes'
          ? 'Running Shoes'
          : newCat === 'formal_shoes'
            ? 'Formal Shoes'
            : 'Tops / Shirt';
    setLiveProduct({
      ...liveProduct,
      category: newCat,
      categoryLabel: label,
      defaultRegion: fb.defaultRegion,
      sizeChart: fb.chart,
    });
  }

  function handleAddressSubmit(e: FormEvent) {
    e.preventDefault();
    void loadLiveUrl(addressInput);
  }

  async function handlePasteFromClipboard() {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (text) {
        setAddressInput(text);
        await loadLiveUrl(text);
        return;
      }
    } catch {
      // Clipboard read blocked in sandboxed iframe — focus input so user can Ctrl+V / Cmd+V
    }
    addressInputRef.current?.focus();
    addressInputRef.current?.select();
    setUrlNotice('Press Ctrl+V (or Cmd+V) in the address bar and hit Go to display your live URL.');
  }

  async function handleCopyLiveUrl() {
    const fullUrl = /^https?:\/\//i.test(product.url)
      ? product.url
      : `https://${product.url}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1600);
    } catch {
      addressInputRef.current?.focus();
      addressInputRef.current?.select();
    }
  }

  const totalCartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const totalCartUsd = cart.reduce(
    (sum, item) => sum + item.priceValue * item.quantity,
    0
  );

  function handleAddToCart() {
    const scoreObj = activeScoreRow;
    setSelectedSizeLabel(scoreObj.row.label);
    setCart((prev) => {
      const existing = prev.find(
        (i) =>
          i.productId === product.id &&
          i.sizeDisplay === scoreObj.displaySize &&
          i.region === effectiveRegion
      );
      if (existing) {
        return prev.map((i) =>
          i === existing ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          title: product.title,
          brand: product.brand,
          platformName: product.platformName,
          sizeDisplay: scoreObj.displaySize,
          region: effectiveRegion,
          priceLabel: product.priceLabel,
          priceValue: product.priceValue,
          imageUrl: product.imageUrl,
          quantity: 1,
        },
      ];
    });
    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 1500);
  }

  function updateCartQty(idx: number, delta: number) {
    setCart((prev) =>
      prev
        .map((item, i) =>
          i === idx ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  }

  const displayFullUrl = /^https?:\/\//i.test(product.url)
    ? product.url
    : `https://${product.url}`;

  return (
    <div className="space-y-5">
      {/* Compact Header & Store Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318]">
            Find your exact size in real time
          </h1>
          <p className="text-sm text-[#5A6270] mt-1">
            Paste any live shopping URL below or switch stores, then slide your measurements for instant size matching.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#EEF0F4] rounded-lg overflow-x-auto shrink-0">
          {products.map((item) => {
            const active = !liveProduct && item.id === product.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectDemoStore(item)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-[#111318] shadow-xs'
                    : 'text-[#5A6270] hover:text-[#111318]'
                }`}
              >
                {item.platformName} · {item.categoryLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split: Live Controls Sidebar + Interactive Shopping Browser */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: Simple Real-Time Measurement Panel */}
        <aside className="lg:col-span-3 bg-white border border-[#E2E5EC] rounded-xl p-5 space-y-5 lg:sticky lg:top-20">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2E5EC]">
            <div className="flex items-center gap-1.5 min-w-0">
              <Ruler className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              <select
                aria-label="Shopper profile"
                value={activeProfile.id}
                onChange={(e) => onSelectProfile(e.target.value)}
                className="font-display text-sm font-bold text-[#111318] bg-transparent focus:outline-none cursor-pointer truncate"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.relation})
                  </option>
                ))}
              </select>
            </div>
            <div className="inline-flex p-0.5 bg-[#EEF0F4] rounded-md shrink-0">
              {(['cm', 'in'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => onUpdateSettings({ unit: u })}
                  className={`px-2 py-0.5 text-[11px] font-mono font-medium rounded transition-colors cursor-pointer ${
                    settings.unit === u
                      ? 'bg-white text-[#111318] shadow-xs'
                      : 'text-[#5A6270]'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>

          {/* Context-aware live sliders */}
          <div className="space-y-4">
            {isFootwear ? (
              <>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label htmlFor="live-foot" className="font-medium text-[#111318]">
                      Foot length
                    </label>
                    <span className="font-mono tabular-nums font-semibold text-[#1D4ED8]">
                      {formatMeasure(activeProfile.footLengthCm, settings.unit)}
                    </span>
                  </div>
                  <input
                    id="live-foot"
                    type="range"
                    min={23.5}
                    max={29.5}
                    step={0.1}
                    value={activeProfile.footLengthCm}
                    onChange={(e) =>
                      onUpdateProfile(activeProfile.id, {
                        footLengthCm: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-[#1D4ED8] cursor-pointer"
                  />
                </div>

                <div>
                  <span className="block text-xs font-medium text-[#111318] mb-1.5">
                    Foot width
                  </span>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-[#EEF0F4] rounded-lg">
                    {(['narrow', 'standard', 'wide'] as const).map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() =>
                          onUpdateProfile(activeProfile.id, { footWidth: w })
                        }
                        className={`py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                          activeProfile.footWidth === w
                            ? 'bg-white text-[#111318] shadow-xs'
                            : 'text-[#5A6270] hover:text-[#111318]'
                        }`}
                      >
                        {w}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : isJeans ? (
              <>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label htmlFor="live-waist" className="font-medium text-[#111318]">
                      Waist
                    </label>
                    <span className="font-mono tabular-nums font-semibold text-[#1D4ED8]">
                      {formatMeasure(activeProfile.waistCm, settings.unit)}
                    </span>
                  </div>
                  <input
                    id="live-waist"
                    type="range"
                    min={68}
                    max={106}
                    step={0.5}
                    value={activeProfile.waistCm}
                    onChange={(e) =>
                      onUpdateProfile(activeProfile.id, {
                        waistCm: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-[#1D4ED8] cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label htmlFor="live-hip" className="font-medium text-[#111318]">
                      Hip
                    </label>
                    <span className="font-mono tabular-nums font-semibold text-[#1D4ED8]">
                      {formatMeasure(activeProfile.hipCm, settings.unit)}
                    </span>
                  </div>
                  <input
                    id="live-hip"
                    type="range"
                    min={84}
                    max={120}
                    step={0.5}
                    value={activeProfile.hipCm}
                    onChange={(e) =>
                      onUpdateProfile(activeProfile.id, {
                        hipCm: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-[#1D4ED8] cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label htmlFor="live-inseam" className="font-medium text-[#111318]">
                      Inseam
                    </label>
                    <span className="font-mono tabular-nums font-semibold text-[#1D4ED8]">
                      {formatMeasure(activeProfile.inseamCm, settings.unit)}
                    </span>
                  </div>
                  <input
                    id="live-inseam"
                    type="range"
                    min={72}
                    max={86}
                    step={0.5}
                    value={activeProfile.inseamCm}
                    onChange={(e) =>
                      onUpdateProfile(activeProfile.id, {
                        inseamCm: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-[#1D4ED8] cursor-pointer"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label htmlFor="live-chest" className="font-medium text-[#111318]">
                      Chest
                    </label>
                    <span className="font-mono tabular-nums font-semibold text-[#1D4ED8]">
                      {formatMeasure(activeProfile.chestCm, settings.unit)}
                    </span>
                  </div>
                  <input
                    id="live-chest"
                    type="range"
                    min={82}
                    max={120}
                    step={0.5}
                    value={activeProfile.chestCm}
                    onChange={(e) =>
                      onUpdateProfile(activeProfile.id, {
                        chestCm: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-[#1D4ED8] cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label htmlFor="live-waist-top" className="font-medium text-[#111318]">
                      Waist
                    </label>
                    <span className="font-mono tabular-nums font-semibold text-[#1D4ED8]">
                      {formatMeasure(activeProfile.waistCm, settings.unit)}
                    </span>
                  </div>
                  <input
                    id="live-waist-top"
                    type="range"
                    min={68}
                    max={106}
                    step={0.5}
                    value={activeProfile.waistCm}
                    onChange={(e) =>
                      onUpdateProfile(activeProfile.id, {
                        waistCm: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-[#1D4ED8] cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label htmlFor="live-shoulder" className="font-medium text-[#111318]">
                      Shoulder
                    </label>
                    <span className="font-mono tabular-nums font-semibold text-[#1D4ED8]">
                      {formatMeasure(activeProfile.shoulderCm, settings.unit)}
                    </span>
                  </div>
                  <input
                    id="live-shoulder"
                    type="range"
                    min={39}
                    max={52}
                    step={0.5}
                    value={activeProfile.shoulderCm}
                    onChange={(e) =>
                      onUpdateProfile(activeProfile.id, {
                        shoulderCm: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-[#1D4ED8] cursor-pointer"
                  />
                </div>
              </>
            )}

            {!isFootwear && (
              <div>
                <span className="block text-xs font-medium text-[#111318] mb-1.5">
                  How do you like it to fit?
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 bg-[#EEF0F4] rounded-lg">
                  {(['slim', 'regular', 'oversized'] as const).map((fit) => (
                    <button
                      key={fit}
                      type="button"
                      onClick={() =>
                        onUpdateProfile(activeProfile.id, { fitPreference: fit })
                      }
                      className={`py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                        activeProfile.fitPreference === fit
                          ? 'bg-white text-[#111318] shadow-xs'
                          : 'text-[#5A6270] hover:text-[#111318]'
                      }`}
                    >
                      {fit}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Instant Result Summary */}
          <div className="pt-4 border-t border-[#E2E5EC] space-y-2">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-[#5A6270]">Live match</span>
              <span className="font-mono text-xs font-semibold text-[#047857] tabular-nums">
                {recommendation.recommended.overallScore}% fit
              </span>
            </div>
            <p className="font-display text-2xl font-bold text-[#1D4ED8] tabular-nums">
              {recommendation.recommended.displaySize}{' '}
              <span className="text-sm font-medium text-[#5A6270]">
                {effectiveRegion}
              </span>
            </p>
            <p className="text-[11px] font-mono tabular-nums text-[#7B8392]">
              US {recommendation.recommended.row.regions.US} · UK{' '}
              {recommendation.recommended.row.regions.UK} · EU{' '}
              {recommendation.recommended.row.regions.EU} · IN{' '}
              {recommendation.recommended.row.regions.IN}
            </p>
            <button
              type="button"
              onClick={onOpenProfilesTab}
              className="text-xs font-medium text-[#5A6270] hover:text-[#111318] underline underline-offset-4 pt-1 cursor-pointer"
            >
              Manage saved profiles
            </button>
          </div>
        </aside>

        {/* RIGHT: Live Interactive Browser Window */}
        <div className="lg:col-span-9 space-y-3">
          <div className="relative bg-white border border-[#E2E5EC] rounded-xl overflow-hidden shadow-[0_1px_3px_rgba(17,19,24,0.04)]">
            {/* Interactive URL Address Bar with Paste & Copy */}
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#EEF0F4] border-b border-[#E2E5EC]">
              <div className="hidden sm:flex items-center gap-1.5 shrink-0" aria-hidden="true">
                <span className="w-2.5 h-2.5 rounded-full bg-[#CBD1DD]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#CBD1DD]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#CBD1DD]" />
              </div>

              <form
                onSubmit={handleAddressSubmit}
                className="flex-1 flex items-center gap-2 px-2.5 py-1 bg-white border border-[#CBD1DD] focus-within:border-[#1D4ED8] rounded-md text-xs min-w-0"
              >
                <Lock className="w-3 h-3 text-[#7B8392] shrink-0" />
                <input
                  ref={addressInputRef}
                  type="text"
                  aria-label="Paste any live shopping product URL"
                  value={addressInput}
                  onChange={(e) => setAddressInput(e.target.value)}
                  placeholder="Paste any live shopping URL (Amazon, Myntra, Zara, Nike, Flipkart)..."
                  className="flex-1 bg-transparent font-mono text-xs text-[#111318] focus:outline-none min-w-0"
                />
                {addressInput && (
                  <button
                    type="button"
                    onClick={handleClearAddressInput}
                    aria-label="Clear URL input"
                    title="Clear URL"
                    className="p-0.5 text-[#7B8392] hover:text-[#111318] rounded shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePasteFromClipboard}
                  title="Paste copied URL from clipboard"
                  className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-[#5A6270] hover:text-[#111318] hover:bg-[#EEF0F4] rounded shrink-0 cursor-pointer"
                >
                  <ClipboardPaste className="w-3 h-3" />
                  Paste
                </button>
                <button
                  type="submit"
                  disabled={fetchingUrl}
                  aria-label="Load product URL"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                >
                  {fetchingUrl ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <>
                      Go
                      <ArrowRight className="w-3 h-3" />
                    </>
                  )}
                </button>
              </form>

              {/* Copy URL + Extension Icon + Bag */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyLiveUrl}
                  title="Copy live URL"
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium bg-white border border-[#CBD1DD] text-[#111318] hover:border-[#1D4ED8] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#047857]" />
                      <span className="hidden md:inline text-[#047857]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span className="hidden md:inline">Copy URL</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onUpdateSettings({ showPopup: !settings.showPopup })}
                  aria-expanded={settings.showPopup}
                  title="Open extension toolbar popup"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    settings.showPopup
                      ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                      : 'bg-white text-[#111318] border-[#CBD1DD] hover:border-[#1D4ED8]'
                  }`}
                >
                  <Ruler className="w-3.5 h-3.5" />
                  <span className="font-mono tabular-nums">
                    {recommendation.recommended.displaySize}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowCartDrawer(true)}
                  aria-label="Open shopping bag"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-white border border-[#E2E5EC] text-[#111318] hover:border-[#CBD1DD] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span className="font-mono tabular-nums">{totalCartCount}</span>
                </button>
              </div>
            </div>

            {/* Live URL Banner when a custom shopping link is loaded */}
            {liveProduct && (
              <div className="px-4 py-2 bg-[#F7F8FA] border-b border-[#E2E5EC] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="font-medium text-[#1D4ED8] shrink-0">Live URL</span>
                  <span aria-hidden="true" className="text-[#CBD1DD]">·</span>
                  <span className="font-mono text-[11px] text-[#5A6270] truncate">
                    {displayFullUrl}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <a
                    href={displayFullUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#111318] hover:text-[#1D4ED8] whitespace-nowrap"
                  >
                    Open store
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => handleDeleteRecentUrl(liveProduct.url)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete URL
                  </button>
                </div>
              </div>
            )}

            {/* Quiet notice when store hides chart inside popup or blocks preview */}
            {urlNotice && (
              <div className="px-4 py-2 bg-[#EFF4FF] border-b border-[#1D4ED8]/15 flex flex-wrap items-center justify-between gap-2 text-xs text-[#111318]">
                <span className="leading-relaxed">{urlNotice}</span>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={onOpenScanTab}
                    className="font-semibold text-[#1D4ED8] underline underline-offset-4 cursor-pointer whitespace-nowrap"
                  >
                    Scan exact chart
                  </button>
                  <button
                    type="button"
                    onClick={onOpenInstallModal}
                    className="font-semibold text-[#111318] underline underline-offset-4 cursor-pointer whitespace-nowrap"
                  >
                    Get extension
                  </button>
                  <button
                    type="button"
                    onClick={() => setUrlNotice(null)}
                    aria-label="Dismiss notice"
                    className="text-[#5A6270] hover:text-[#111318] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Optional Floating Chrome Extension Popup */}
            {settings.showPopup && (
              <div className="absolute top-13 right-3 z-30">
                <ExtensionPopup
                  product={product}
                  profiles={profiles}
                  activeProfile={activeProfile}
                  recommendation={recommendation}
                  effectiveRegion={effectiveRegion}
                  settings={settings}
                  onSelectProfile={onSelectProfile}
                  onUpdateSettings={onUpdateSettings}
                  onOpenProfilesTab={onOpenProfilesTab}
                  onApplySize={(label) => setSelectedSizeLabel(label)}
                  onClose={() => onUpdateSettings({ showPopup: false })}
                />
              </div>
            )}

            {/* Clean 2-Column Shopping Product Page */}
            <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
              <div className="md:col-span-6 bg-[#EEF0F4] flex items-center justify-center min-h-[320px] md:min-h-[480px]">
                <ProductImage
                  key={product.imageUrl}
                  src={product.imageUrl}
                  alt={`${product.brand} ${product.title}`}
                  title={product.title}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="md:col-span-6 p-6 sm:p-7 flex flex-col justify-between border-t md:border-t-0 md:border-l border-[#E2E5EC]">
                <div className="space-y-5">
                  <div>
                    <p className="text-xs text-[#5A6270]">
                      {product.brand} · {product.categoryLabel}
                    </p>
                    <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#111318] mt-1">
                      {product.title}
                    </h2>
                    {liveProduct && (
                      <p className="text-xs text-[#5A6270] mt-1.5 line-clamp-2 leading-relaxed">
                        {product.subtitle}
                      </p>
                    )}
                    <p className="font-mono text-lg font-semibold text-[#111318] tabular-nums mt-2">
                      {product.priceLabel}
                    </p>

                    {/* Quick category switcher for live pasted URLs */}
                    {liveProduct && (
                      <div className="flex items-center gap-1.5 mt-3">
                        <span className="text-[11px] text-[#5A6270]">Item type:</span>
                        {(
                          [
                            ['t-shirt', 'Top'],
                            ['jeans', 'Jeans'],
                            ['running_shoes', 'Shoes'],
                          ] as Array<[ProductCategory, string]>
                        ).map(([cat, lbl]) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => handleLiveCategoryChange(cat)}
                            className={`px-2 py-0.5 text-[11px] font-medium rounded border cursor-pointer ${
                              liveProduct.category === cat
                                ? 'bg-[#EFF4FF] border-[#1D4ED8] text-[#1D4ED8]'
                                : 'bg-white border-[#CBD1DD] text-[#5A6270] hover:text-[#111318]'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Live Store Size Selector */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span className="text-xs font-medium text-[#111318]">
                        Size ({effectiveRegion})
                      </span>
                      <div className="flex items-center gap-2.5">
                        <div className="inline-flex items-center gap-1 text-[11px]">
                          {(['US', 'UK', 'EU', 'IN'] as RegionSystem[]).map((reg) => (
                            <button
                              key={reg}
                              type="button"
                              onClick={() => onUpdateSettings({ regionOverride: reg })}
                              className={`px-1.5 py-0.5 rounded font-mono transition-colors cursor-pointer ${
                                effectiveRegion === reg
                                  ? 'text-[#1D4ED8] font-semibold bg-[#EFF4FF]'
                                  : 'text-[#7B8392] hover:text-[#111318]'
                              }`}
                            >
                              {reg}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowSizeChartModal(true)}
                          className="text-xs text-[#5A6270] underline underline-offset-4 hover:text-[#111318] cursor-pointer whitespace-nowrap"
                        >
                          Size chart
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2">
                      {recommendation.allScores.map((item) => {
                        const isRecommended =
                          item.row.label === recommendation.recommended.row.label;
                        const isSelected = selectedSizeLabel === item.row.label;
                        const outOfStock = item.row.inStock === false;
                        const highlight = settings.autoHighlight && isRecommended;

                        return (
                          <button
                            key={item.row.label}
                            type="button"
                            disabled={outOfStock}
                            onClick={() => setSelectedSizeLabel(item.row.label)}
                            className={`py-2.5 px-2 rounded-lg border text-sm font-mono tabular-nums transition-all duration-150 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed flex flex-col items-center ${
                              isSelected && isRecommended
                                ? 'bg-[#1D4ED8] text-white border-[#1D4ED8] font-semibold'
                                : isSelected
                                  ? 'bg-[#111318] text-white border-[#111318]'
                                  : highlight
                                    ? 'bg-[#EFF4FF] text-[#1D4ED8] border-[#1D4ED8] font-semibold'
                                    : 'bg-white text-[#111318] border-[#CBD1DD] hover:border-[#111318]'
                            }`}
                          >
                            <span>{item.displaySize}</span>
                            {!outOfStock && (
                              <span
                                className={`text-[10px] mt-0.5 ${
                                  isSelected
                                    ? 'text-white/80'
                                    : highlight
                                      ? 'text-[#1D4ED8]'
                                      : 'text-[#7B8392]'
                                }`}
                              >
                                {item.overallScore}%
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Simple Injected On-Page Widget */}
                  {settings.showInlineWidget && (
                    <div className="rounded-lg bg-[#F7F8FA] border border-[#E2E5EC] p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#111318]">
                          Best size:{' '}
                          <strong className="text-[#1D4ED8] font-mono">
                            {recommendation.recommended.displaySize} ({effectiveRegion})
                          </strong>
                        </span>
                        <span className="font-mono tabular-nums text-[#047857] font-medium">
                          {recommendation.recommended.overallScore}% match
                        </span>
                      </div>
                      <p className="text-xs text-[#5A6270] leading-relaxed">
                        {recommendation.widthAdjustmentNote ||
                          recommendation.splitAnchorSummary ||
                          `Fits ${activeProfile.name} well for a ${activeProfile.fitPreference} fit.`}
                      </p>
                    </div>
                  )}
                </div>

                {/* Add to Bag Button */}
                <div className="pt-6 mt-6 border-t border-[#E2E5EC]">
                  <button
                    type="button"
                    onClick={handleAddToCart}
                    className="w-full py-3.5 px-6 rounded-lg bg-[#111318] hover:bg-[#1F2430] text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {addedFeedback ? (
                      <>
                        <Check className="w-4 h-4" />
                        Added {activeScoreRow.displaySize} to bag
                      </>
                    ) : (
                      <>
                        Add size {activeScoreRow.displaySize} ({effectiveRegion}) to bag
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Recent Live URLs Strip (shown once user loads at least one live URL) */}
          {recentUrls.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#5A6270]">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <span className="font-medium text-[#111318]">Recent links:</span>
                {recentUrls.map((item) => (
                  <span key={item.url} className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void loadLiveUrl(item.url)}
                      className="text-xs text-[#1D4ED8] hover:text-[#1E40AF] underline underline-offset-4 truncate max-w-[190px] cursor-pointer"
                    >
                      {item.hostname} · {item.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRecentUrl(item.url)}
                      aria-label={`Delete ${item.title}`}
                      title="Delete URL"
                      className="p-0.5 text-[#7B8392] hover:text-red-600 rounded cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setRecentUrls([]);
                  if (liveProduct) {
                    selectDemoStore(products[0]);
                    if (window.location.search.includes('url=')) {
                      window.history.replaceState({}, '', window.location.pathname);
                    }
                  }
                }}
                className="text-[11px] text-[#7B8392] hover:text-red-600 cursor-pointer whitespace-nowrap"
              >
                Clear all
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Size Chart Modal */}
      {showSizeChartModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onClick={() => setShowSizeChartModal(false)}
        >
          <div
            className="bg-white border border-[#E2E5EC] rounded-xl max-w-2xl w-full max-h-[85vh] overflow-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E5EC]">
              <div>
                <h3 className="font-display text-base font-bold text-[#111318]">
                  {product.platformName} Size Chart
                </h3>
                <p className="text-xs text-[#5A6270]">
                  Shown in {settings.unit} · Scored live for {activeProfile.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSizeChartModal(false)}
                aria-label="Close size chart"
                className="p-1.5 rounded-md text-[#5A6270] hover:text-[#111318] hover:bg-[#EEF0F4] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2E5EC] text-[#5A6270]">
                    <th className="py-2 pr-3 font-medium">US</th>
                    <th className="py-2 pr-3 font-medium">UK</th>
                    <th className="py-2 pr-3 font-medium">EU</th>
                    <th className="py-2 pr-3 font-medium">IN</th>
                    {recommendation.allScores[0]?.metrics.map((m) => (
                      <th key={m.key} className="py-2 pr-3 font-medium">
                        {m.label} ({settings.unit})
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
                        className={isBest ? 'bg-[#EFF4FF] font-semibold' : ''}
                      >
                        <td className="py-2.5 pr-3">{item.row.regions.US}</td>
                        <td className="py-2.5 pr-3">{item.row.regions.UK}</td>
                        <td className="py-2.5 pr-3">{item.row.regions.EU}</td>
                        <td className="py-2.5 pr-3">{item.row.regions.IN}</td>
                        {item.metrics.map((m) => (
                          <td key={m.key} className="py-2.5 pr-3">
                            {formatRange(m.rangeMinCm, m.rangeMaxCm, settings.unit)}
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
          </div>
        </div>
      )}

      {/* Slide-Over Bag Drawer */}
      {showCartDrawer && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex justify-end"
          onClick={() => setShowCartDrawer(false)}
        >
          <div
            className="w-full max-w-sm bg-white h-full flex flex-col border-l border-[#E2E5EC] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E5EC]">
              <h3 className="font-display text-base font-bold text-[#111318]">
                Bag ({totalCartCount})
              </h3>
              <button
                type="button"
                onClick={() => setShowCartDrawer(false)}
                aria-label="Close bag"
                className="p-1.5 rounded-md text-[#5A6270] hover:text-[#111318] hover:bg-[#EEF0F4] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-5">
              {cart.length === 0 ? (
                <p className="text-sm text-[#5A6270] text-center py-12">
                  Your bag is empty.
                </p>
              ) : (
                <div className="divide-y divide-[#EEF0F4]">
                  {cart.map((item, idx) => (
                    <div
                      key={`${item.productId}-${item.sizeDisplay}-${item.region}`}
                      className="py-4 flex gap-3.5"
                    >
                      <ProductImage
                        src={item.imageUrl}
                        alt={item.title}
                        title={item.title}
                        className="w-16 h-16 object-cover rounded-lg bg-[#EEF0F4] shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-[#111318] truncate">
                          {item.title}
                        </p>
                        <p className="text-xs text-[#1D4ED8] font-mono tabular-nums mt-0.5">
                          Size {item.sizeDisplay} ({item.region})
                        </p>
                        <div className="flex items-center justify-between mt-2.5">
                          <div className="inline-flex items-center border border-[#CBD1DD] rounded-md">
                            <button
                              type="button"
                              onClick={() => updateCartQty(idx, -1)}
                              aria-label="Decrease quantity"
                              className="p-1 text-[#5A6270] hover:text-[#111318] cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="px-2 text-xs font-mono tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(idx, 1)}
                              aria-label="Increase quantity"
                              className="p-1 text-[#5A6270] hover:text-[#111318] cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <span className="text-xs font-mono tabular-nums font-medium">
                            {item.priceLabel}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-5 border-t border-[#E2E5EC] space-y-3 bg-[#F7F8FA]">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-[#5A6270]">Subtotal</span>
                  <span className="font-mono font-semibold tabular-nums text-[#111318]">
                    ${totalCartUsd.toFixed(2)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="w-full py-2.5 px-4 rounded-lg border border-[#CBD1DD] bg-white text-xs font-medium text-[#111318] hover:bg-[#EEF0F4] cursor-pointer"
                >
                  Clear bag
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
