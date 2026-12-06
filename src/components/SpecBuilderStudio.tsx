import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileJson } from 'lucide-react';
import type { PlatformId, SpecDecisionState } from '../types/sizing';
import { buildExtensionFiles, downloadExtensionZip } from '../lib/extensionGenerator';

interface SpecBuilderStudioProps {
  spec: SpecDecisionState;
  onUpdateSpec: (patch: Partial<SpecDecisionState>) => void;
}

const ALL_PLATFORMS: Array<{ id: PlatformId; label: string }> = [
  { id: 'amazon', label: 'Amazon' },
  { id: 'myntra', label: 'Myntra' },
  { id: 'flipkart', label: 'Flipkart' },
  { id: 'zara', label: 'Zara' },
  { id: 'nike', label: 'Nike' },
];

export function SpecBuilderStudio({ spec, onUpdateSpec }: SpecBuilderStudioProps) {
  const files = useMemo(() => buildExtensionFiles(spec), [spec]);
  const [selectedFilePath, setSelectedFilePath] = useState<string>('manifest.json');
  const [copied, setCopied] = useState<boolean>(false);
  const [downloading, setDownloading] = useState<boolean>(false);

  const activeFile = useMemo(
    () => files.find((f) => f.path === selectedFilePath) ?? files[0],
    [files, selectedFilePath]
  );

  function togglePlatform(id: PlatformId) {
    const exists = spec.platforms.includes(id);
    if (exists && spec.platforms.length === 1 && !spec.universalFallback) return;
    onUpdateSpec({
      platforms: exists
        ? spec.platforms.filter((p) => p !== id)
        : [...spec.platforms, id],
    });
  }

  async function handleCopyFile() {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // Ignore clipboard permission errors in sandboxed iframes
    }
  }

  function handleExportJson() {
    const blob = new Blob([JSON.stringify(spec, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'measurely-architecture-spec.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleDownloadZip() {
    setDownloading(true);
    try {
      await downloadExtensionZip(spec);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#111318]">
            Extension Spec & Manifest V3 Export
          </h1>
          <p className="text-[15px] text-[#5A6270] mt-1.5 max-w-2xl">
            Configure all 15 architecture decisions from your project brief. Every change updates the generated Manifest V3 source files in real time.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#CBD1DD] bg-white hover:bg-[#EEF0F4] text-xs font-medium text-[#111318] transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileJson className="w-3.5 h-3.5" />
            Export spec JSON
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadZip}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {downloading ? 'Packaging...' : 'Download .zip extension'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: 5 Categories of Clarifying Questions */}
        <div className="lg:col-span-6 space-y-5">
          {/* 01. Target Platforms and Data Extraction */}
          <section className="bg-white border border-[#E2E5EC] rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#111318]">
              01. Target Platforms & Data Extraction
            </h2>

            <div>
              <p className="text-xs font-medium text-[#5A6270] mb-2">
                Initial supported e-commerce sites & universal mode
              </p>
              <div className="flex flex-wrap gap-1.5">
                {ALL_PLATFORMS.map((p) => {
                  const active = spec.platforms.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => togglePlatform(p.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#EFF4FF] border-[#1D4ED8] text-[#1D4ED8]'
                          : 'bg-white border-[#CBD1DD] text-[#5A6270] hover:text-[#111318]'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSpec({ universalFallback: !spec.universalFallback })
                  }
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                    spec.universalFallback
                      ? 'bg-[#111318] border-[#111318] text-white'
                      : 'bg-white border-[#CBD1DD] text-[#5A6270] hover:text-[#111318]'
                  }`}
                >
                  + Universal fallback
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-medium text-[#5A6270] mb-1">
                  Size chart extraction
                </label>
                <select
                  value={spec.extractionStrategy}
                  onChange={(e) =>
                    onUpdateSpec({
                      extractionStrategy: e.target
                        .value as SpecDecisionState['extractionStrategy'],
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD1DD] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                >
                  <option value="hybrid_dom_vision">
                    Hybrid DOM scrapers + AI Vision OCR
                  </option>
                  <option value="dom_only">DOM table scrapers only</option>
                  <option value="central_db">Centralized brand database</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A6270] mb-1">
                  Product type detection
                </label>
                <select
                  value={spec.productDetection}
                  onChange={(e) =>
                    onUpdateSpec({
                      productDetection: e.target
                        .value as SpecDecisionState['productDetection'],
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD1DD] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                >
                  <option value="schema_nlp_hybrid">
                    JSON-LD schema + title/breadcrumb NLP
                  </option>
                  <option value="url_breadcrumb">URL & breadcrumb rules only</option>
                  <option value="llm_classifier">LLM page classifier</option>
                </select>
              </div>
            </div>
          </section>

          {/* 02. User Measurements and Input */}
          <section className="bg-white border border-[#E2E5EC] rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#111318]">
              02. User Measurements & Input
            </h2>
            <p className="text-xs text-[#5A6270] leading-relaxed">
              Captures chest, waist, hip, shoulder, inseam, foot length, and foot width with automatic cm ↔ in conversion and US / UK / EU / IN normalization.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5A6270] mb-1">
                  Supported units
                </label>
                <select
                  value={spec.unitsSupported}
                  onChange={(e) =>
                    onUpdateSpec({
                      unitsSupported: e.target
                        .value as SpecDecisionState['unitsSupported'],
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD1DD] rounded-lg"
                >
                  <option value="cm_and_in">Centimeters & Inches (auto-convert)</option>
                  <option value="cm_only">Centimeters only</option>
                </select>
              </div>
              <div className="flex flex-col justify-end gap-2 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={spec.regionalConversion}
                    onChange={(e) =>
                      onUpdateSpec({ regionalConversion: e.target.checked })
                    }
                    className="accent-[#1D4ED8]"
                  />
                  <span>Auto-convert US / UK / EU / IN</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={spec.fitAndStretchEnabled}
                    onChange={(e) =>
                      onUpdateSpec({ fitAndStretchEnabled: e.target.checked })
                    }
                    className="accent-[#1D4ED8]"
                  />
                  <span>Fit preference + fabric stretch offset</span>
                </label>
              </div>
            </div>
          </section>

          {/* 03. Matching Logic and Edge Cases */}
          <section className="bg-white border border-[#E2E5EC] rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#111318]">
              03. Matching Logic & Edge Cases
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5A6270] mb-1">
                  Between two sizes
                </label>
                <select
                  value={spec.betweenSizeDefault}
                  onChange={(e) =>
                    onUpdateSpec({
                      betweenSizeDefault: e.target
                        .value as SpecDecisionState['betweenSizeDefault'],
                    })
                  }
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#CBD1DD] rounded-lg"
                >
                  <option value="size_up_comfort">Size up for comfort</option>
                  <option value="anchor_largest">Largest body anchor</option>
                  <option value="closest_average">Closest weighted avg</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A6270] mb-1">
                  Wide foot fallback
                </label>
                <select
                  value={spec.footWidthHandling}
                  onChange={(e) =>
                    onUpdateSpec({
                      footWidthHandling: e.target
                        .value as SpecDecisionState['footWidthHandling'],
                    })
                  }
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#CBD1DD] rounded-lg"
                >
                  <option value="auto_half_size">+0.5 size auto-buffer</option>
                  <option value="warn_only">Show warning only</option>
                  <option value="filter_wide_only">Require Wide (2E) last</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A6270] mb-1">
                  Score output
                </label>
                <select
                  value={spec.scoreDisplay}
                  onChange={(e) =>
                    onUpdateSpec({
                      scoreDisplay: e.target
                        .value as SpecDecisionState['scoreDisplay'],
                    })
                  }
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#CBD1DD] rounded-lg"
                >
                  <option value="percentage_all_sizes">% match per size</option>
                  <option value="single_best_only">Single closest size</option>
                </select>
              </div>
            </div>
          </section>

          {/* 04. User Interface and Experience */}
          <section className="bg-white border border-[#E2E5EC] rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#111318]">
              04. User Interface & Experience
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5A6270] mb-1">
                  Recommendation surface
                </label>
                <select
                  value={spec.uiPlacement}
                  onChange={(e) =>
                    onUpdateSpec({
                      uiPlacement: e.target
                        .value as SpecDecisionState['uiPlacement'],
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD1DD] rounded-lg"
                >
                  <option value="both_inline_and_popup">
                    Inline PDP widget + Toolbar popup
                  </option>
                  <option value="inline_only">Inline PDP widget only</option>
                  <option value="popup_only">Toolbar popup only</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A6270] mb-1">
                  Size button interaction
                </label>
                <select
                  value={spec.autoSelectButton}
                  onChange={(e) =>
                    onUpdateSpec({
                      autoSelectButton: e.target
                        .value as SpecDecisionState['autoSelectButton'],
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD1DD] rounded-lg"
                >
                  <option value="highlight_and_optional_select">
                    Highlight + optional pre-select
                  </option>
                  <option value="highlight_only">Highlight only (no click)</option>
                  <option value="no_dom_mutation">Read-only (no button edits)</option>
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={spec.multiProfiles}
                onChange={(e) => onUpdateSpec({ multiProfiles: e.target.checked })}
                className="accent-[#1D4ED8]"
              />
              <span>Enable multiple saved profiles (self, family, gifting)</span>
            </label>
          </section>

          {/* 05. Architecture, Tech Stack, and Privacy */}
          <section className="bg-white border border-[#E2E5EC] rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#111318]">
              05. Architecture, Tech Stack & Privacy
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5A6270] mb-1">
                  Target browser
                </label>
                <select
                  value={spec.browserTarget}
                  onChange={(e) =>
                    onUpdateSpec({
                      browserTarget: e.target
                        .value as SpecDecisionState['browserTarget'],
                    })
                  }
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#CBD1DD] rounded-lg"
                >
                  <option value="chrome_mv3">Chrome / Edge / Brave (MV3)</option>
                  <option value="firefox_mv3">Firefox (MV3)</option>
                  <option value="safari_web_ext">Safari Web Extension</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A6270] mb-1">
                  Profile storage
                </label>
                <select
                  value={spec.storageMode}
                  onChange={(e) =>
                    onUpdateSpec({
                      storageMode: e.target
                        .value as SpecDecisionState['storageMode'],
                    })
                  }
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#CBD1DD] rounded-lg"
                >
                  <option value="local_chrome_storage">
                    chrome.storage.local (Private)
                  </option>
                  <option value="cloud_sync">Cloud sync with account</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A6270] mb-1">
                  AI cost & latency
                </label>
                <select
                  value={spec.aiCostStrategy}
                  onChange={(e) =>
                    onUpdateSpec({
                      aiCostStrategy: e.target
                        .value as SpecDecisionState['aiCostStrategy'],
                    })
                  }
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#CBD1DD] rounded-lg"
                >
                  <option value="dom_first_cached_ai">
                    DOM-first + SHA-256 AI cache
                  </option>
                  <option value="always_ai">Always parse via LLM API</option>
                  <option value="offline_db_only">Offline brand DB only</option>
                </select>
              </div>
            </div>
          </section>
        </div>

        {/* Right: Live Manifest V3 File Inspector */}
        <div className="lg:col-span-6 bg-[#111318] text-[#EEF0F4] rounded-xl border border-[#232732] overflow-hidden lg:sticky lg:top-20">
          <div className="flex items-center gap-1 px-3 py-2.5 bg-[#181B22] border-b border-[#232732] overflow-x-auto">
            {files.map((f) => {
              const active = f.path === activeFile.path;
              return (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => setSelectedFilePath(f.path)}
                  className={`px-2.5 py-1.5 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#262B36] text-white font-medium'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {f.path}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[#232732] text-xs text-[#94A3B8]">
            <span className="truncate">{activeFile.summary}</span>
            <button
              type="button"
              onClick={handleCopyFile}
              className="inline-flex items-center gap-1 text-xs text-white/80 hover:text-white shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          <pre className="p-4 text-[12px] leading-relaxed font-mono overflow-auto max-h-[600px] text-[#E2E8F0]">
            <code>{activeFile.content}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
