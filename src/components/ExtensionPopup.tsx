import { Check, ChevronRight, Ruler, X } from 'lucide-react';
import type {
  ExtensionSettings,
  MeasurementProfile,
  RegionSystem,
  SizeRecommendation,
  StoreProduct,
} from '../types/sizing';
import { formatMeasure } from '../lib/sizingEngine';

interface ExtensionPopupProps {
  product: StoreProduct;
  profiles: MeasurementProfile[];
  activeProfile: MeasurementProfile;
  recommendation: SizeRecommendation;
  effectiveRegion: RegionSystem;
  settings: ExtensionSettings;
  onSelectProfile: (id: string) => void;
  onUpdateSettings: (patch: Partial<ExtensionSettings>) => void;
  onOpenProfilesTab: () => void;
  onApplySize: (label: string) => void;
  onClose: () => void;
}

const REGIONS: Array<RegionSystem | 'store_default'> = ['store_default', 'US', 'UK', 'EU', 'IN'];

export function ExtensionPopup({
  product,
  profiles,
  activeProfile,
  recommendation,
  effectiveRegion,
  settings,
  onSelectProfile,
  onUpdateSettings,
  onOpenProfilesTab,
  onApplySize,
  onClose,
}: ExtensionPopupProps) {
  const { recommended, allScores, widthAdjustmentNote, splitAnchorSummary } = recommendation;

  return (
    <div
      role="dialog"
      aria-label="Measurely browser extension popup"
      className="w-[348px] max-w-[calc(100vw-2rem)] bg-white border border-[#CBD1DD] rounded-xl shadow-[0_20px_50px_rgba(17,19,24,0.16)] overflow-hidden text-[#111318]"
    >
      {/* Popup Top Bar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#E2E5EC] bg-[#F7F8FA]">
        <div className="flex items-center gap-2 min-w-0">
          <Ruler className="w-4 h-4 text-[#1D4ED8] shrink-0" />
          <span className="font-display text-sm font-bold tracking-tight whitespace-nowrap">
            Measurely
          </span>
          <span className="text-xs text-[#7B8392]" aria-hidden="true">·</span>
          <span className="text-xs text-[#5A6270] truncate">{product.platformName}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close extension popup"
          className="p-1 text-[#5A6270] hover:text-[#111318] rounded-md hover:bg-[#EEF0F4] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* Profile Switcher */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="popup-profile-select" className="text-xs font-medium text-[#5A6270]">
              Active profile
            </label>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProfilesTab();
              }}
              className="inline-flex items-center gap-0.5 text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF] cursor-pointer whitespace-nowrap"
            >
              Edit sizes
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <select
            id="popup-profile-select"
            value={activeProfile.id}
            onChange={(e) => onSelectProfile(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-[#CBD1DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.relation}) — {p.fitPreference} fit
              </option>
            ))}
          </select>
        </div>

        {/* Detected Item & Best Match */}
        <div className="p-3.5 bg-[#EFF4FF] rounded-lg border border-[#1D4ED8]/15">
          <div className="flex items-center justify-between text-xs text-[#5A6270] mb-1">
            <span>{product.categoryLabel} · {product.extractionMethod}</span>
            <span className="font-mono tabular-nums font-semibold text-[#1D4ED8]">
              {recommended.overallScore}% match
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <p className="font-display text-2xl font-bold tracking-tight text-[#111318] tabular-nums">
                {recommended.displaySize}{' '}
                <span className="text-sm font-medium text-[#5A6270]">{effectiveRegion}</span>
              </p>
              <p className="text-xs text-[#5A6270] mt-0.5 font-mono tabular-nums">
                US {recommended.row.regions.US} / UK {recommended.row.regions.UK} / EU {recommended.row.regions.EU} / IN {recommended.row.regions.IN}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onApplySize(recommended.row.label)}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Select size
            </button>
          </div>
          {(splitAnchorSummary || widthAdjustmentNote) && (
            <p className="text-xs text-[#374151] mt-2.5 pt-2.5 border-t border-[#1D4ED8]/15 leading-relaxed">
              {widthAdjustmentNote || splitAnchorSummary}
            </p>
          )}
        </div>

        {/* All Available Sizes Ranked Bars */}
        <div>
          <p className="text-xs font-medium text-[#5A6270] mb-2">
            Match across available sizes ({effectiveRegion})
          </p>
          <div className="space-y-1.5">
            {allScores.map((item) => {
              const isBest = item.row.label === recommended.row.label;
              return (
                <button
                  key={item.row.label}
                  type="button"
                  disabled={item.row.inStock === false}
                  onClick={() => onApplySize(item.row.label)}
                  className="w-full flex items-center gap-2.5 text-left py-1 px-1.5 rounded hover:bg-[#F7F8FA] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <span
                    className={`w-12 text-xs font-mono tabular-nums shrink-0 ${
                      isBest ? 'font-bold text-[#1D4ED8]' : 'text-[#111318]'
                    }`}
                  >
                    {item.displaySize}
                  </span>
                  <div className="flex-1 h-1.5 bg-[#EEF0F4] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-transform duration-200 origin-left ${
                        isBest ? 'bg-[#1D4ED8]' : 'bg-[#94A3B8]'
                      }`}
                      style={{ transform: `scaleX(${Math.max(0.06, item.overallScore / 100)})` }}
                    />
                  </div>
                  <span className="w-9 text-right text-xs font-mono tabular-nums text-[#5A6270]">
                    {item.overallScore}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Units & Region */}
        <div className="pt-3 border-t border-[#E2E5EC] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#5A6270]">Units</span>
            <div className="inline-flex p-0.5 bg-[#EEF0F4] rounded-md">
              {(['cm', 'in'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => onUpdateSettings({ unit: u })}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    settings.unit === u
                      ? 'bg-white text-[#111318] shadow-xs'
                      : 'text-[#5A6270] hover:text-[#111318]'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#5A6270] shrink-0">Region</span>
            <div className="inline-flex p-0.5 bg-[#EEF0F4] rounded-md">
              {REGIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onUpdateSettings({ regionOverride: r })}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    settings.regionOverride === r
                      ? 'bg-white text-[#111318] shadow-xs'
                      : 'text-[#5A6270] hover:text-[#111318]'
                  }`}
                >
                  {r === 'store_default' ? 'Auto' : r}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* On-Page Behavior Toggles */}
        <div className="pt-3 border-t border-[#E2E5EC] space-y-2 text-xs">
          <button
            type="button"
            onClick={() => onUpdateSettings({ showInlineWidget: !settings.showInlineWidget })}
            className="w-full flex items-center justify-between py-1 text-left cursor-pointer"
          >
            <span className="text-[#111318]">Inject widget next to size buttons</span>
            <span
              className={`w-4 h-4 rounded flex items-center justify-center border ${
                settings.showInlineWidget
                  ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                  : 'border-[#CBD1DD] bg-white'
              }`}
            >
              {settings.showInlineWidget && <Check className="w-3 h-3" />}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ autoHighlight: !settings.autoHighlight })}
            className="w-full flex items-center justify-between py-1 text-left cursor-pointer"
          >
            <span className="text-[#111318]">Highlight recommended size button</span>
            <span
              className={`w-4 h-4 rounded flex items-center justify-center border ${
                settings.autoHighlight
                  ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                  : 'border-[#CBD1DD] bg-white'
              }`}
            >
              {settings.autoHighlight && <Check className="w-3 h-3" />}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ autoPreselect: !settings.autoPreselect })}
            className="w-full flex items-center justify-between py-1 text-left cursor-pointer"
          >
            <span className="text-[#111318]">Auto pre-select size on page load</span>
            <span
              className={`w-4 h-4 rounded flex items-center justify-center border ${
                settings.autoPreselect
                  ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                  : 'border-[#CBD1DD] bg-white'
              }`}
            >
              {settings.autoPreselect && <Check className="w-3 h-3" />}
            </span>
          </button>
        </div>

        {/* Local Privacy Footer */}
        <p className="text-[11px] text-[#7B8392] pt-2 border-t border-[#E2E5EC] font-mono tabular-nums">
          Stored locally · Chest {formatMeasure(activeProfile.chestCm, settings.unit)} · Foot{' '}
          {formatMeasure(activeProfile.footLengthCm, settings.unit)}
        </p>
      </div>
    </div>
  );
}
