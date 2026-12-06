import { useState } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import type {
  BetweenSizeStrategy,
  FitPreference,
  FootWidth,
  MeasurementProfile,
  RegionSystem,
  UnitSystem,
} from '../types/sizing';
import {
  cmToIn,
  getUniversalProfileConversions,
  inToCm,
} from '../lib/sizingEngine';

interface ProfilesStudioProps {
  profiles: MeasurementProfile[];
  activeProfile: MeasurementProfile;
  unit: UnitSystem;
  onChangeUnit: (unit: UnitSystem) => void;
  onSelectProfile: (id: string) => void;
  onUpdateProfile: (id: string, patch: Partial<MeasurementProfile>) => void;
  onAddProfile: (profile: MeasurementProfile) => void;
  onDeleteProfile: (id: string) => void;
}

type FocusedField =
  | 'shoulderCm'
  | 'chestCm'
  | 'waistCm'
  | 'hipCm'
  | 'inseamCm'
  | 'footLengthCm'
  | 'footWidth';

const FIELD_GUIDES: Record<FocusedField, { label: string; tip: string }> = {
  shoulderCm: {
    label: 'Shoulder width',
    tip: 'Measure straight across the upper back from one shoulder bone edge to the other.',
  },
  chestCm: {
    label: 'Chest circumference',
    tip: 'Wrap the tape horizontally around the fullest part of your chest under your arms.',
  },
  waistCm: {
    label: 'Natural waist',
    tip: 'Measure around your narrowest torso point above the hip bone without pulling tight.',
  },
  hipCm: {
    label: 'Seat / Hip',
    tip: 'Stand with feet together and measure around the widest part of your hips.',
  },
  inseamCm: {
    label: 'Inseam length',
    tip: 'Measure along the inner leg from the top crotch seam down to the ankle bone.',
  },
  footLengthCm: {
    label: 'Foot length (Heel to toe)',
    tip: 'Stand on paper with heel against a wall and measure to the tip of your longest toe.',
  },
  footWidth: {
    label: 'Forefoot width',
    tip: 'Used to automatically add a +0.5 size comfort buffer when stores only list shoe length.',
  },
};

export function ProfilesStudio({
  profiles,
  activeProfile,
  unit,
  onChangeUnit,
  onSelectProfile,
  onUpdateProfile,
  onAddProfile,
  onDeleteProfile,
}: ProfilesStudioProps) {
  const [focusedField, setFocusedField] = useState<FocusedField>('chestCm');

  const conversions = getUniversalProfileConversions(activeProfile);

  function displayValue(cm: number): string {
    return unit === 'in' ? cmToIn(cm).toString() : (Math.round(cm * 10) / 10).toString();
  }

  function handleNumericChange(
    key: 'chestCm' | 'waistCm' | 'hipCm' | 'shoulderCm' | 'inseamCm' | 'footLengthCm',
    raw: string
  ) {
    const num = parseFloat(raw);
    if (Number.isNaN(num) || num <= 0) return;
    const cmVal = unit === 'in' ? inToCm(num) : Math.round(num * 10) / 10;
    onUpdateProfile(activeProfile.id, { [key]: cmVal });
  }

  function handleCreateNew() {
    const id = `profile-${Date.now()}`;
    onAddProfile({
      id,
      name: `Profile ${profiles.length + 1}`,
      relation: 'Gift / Family',
      chestCm: 96,
      waistCm: 82,
      hipCm: 97,
      shoulderCm: 44.5,
      inseamCm: 79,
      footLengthCm: 26.5,
      footWidth: 'standard',
      fitPreference: 'regular',
      betweenSizeStrategy: 'size_up_comfort',
      preferredRegion: 'US',
    });
    onSelectProfile(id);
  }

  function handleDuplicate() {
    const id = `profile-${Date.now()}`;
    onAddProfile({
      ...activeProfile,
      id,
      name: `${activeProfile.name} (Copy)`,
    });
    onSelectProfile(id);
  }

  const measureFields: Array<{
    key: 'chestCm' | 'waistCm' | 'hipCm' | 'shoulderCm' | 'inseamCm' | 'footLengthCm';
    label: string;
    step: string;
    minCm: number;
    maxCm: number;
  }> = [
    { key: 'chestCm', label: 'Chest', step: '0.5', minCm: 65, maxCm: 150 },
    { key: 'waistCm', label: 'Waist', step: '0.5', minCm: 55, maxCm: 140 },
    { key: 'hipCm', label: 'Hip', step: '0.5', minCm: 70, maxCm: 155 },
    { key: 'shoulderCm', label: 'Shoulder', step: '0.5', minCm: 34, maxCm: 60 },
    { key: 'inseamCm', label: 'Inseam', step: '0.5', minCm: 60, maxCm: 98 },
    { key: 'footLengthCm', label: 'Foot length', step: '0.1', minCm: 20, maxCm: 33 },
  ];

  return (
    <div className="space-y-8">
      {/* Section Heading */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#111318]">
            Measurement Profiles
          </h1>
          <p className="text-[15px] text-[#5A6270] mt-1.5 max-w-2xl">
            Saved privately in local browser storage for yourself, family members, or gifting. Switch between centimeters and inches at any time.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="inline-flex p-1 bg-[#EEF0F4] rounded-lg">
            {(['cm', 'in'] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => onChangeUnit(u)}
                className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  unit === u
                    ? 'bg-white text-[#111318] shadow-xs'
                    : 'text-[#5A6270] hover:text-[#111318]'
                }`}
              >
                {u === 'cm' ? 'Centimeters (cm)' : 'Inches (in)'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCreateNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New profile
          </button>
        </div>
      </div>

      {/* Main 12-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Saved Profiles List */}
        <div className="lg:col-span-3 space-y-2">
          <p className="text-xs font-medium text-[#5A6270] px-1 mb-2">
            Saved locally ({profiles.length})
          </p>
          {profiles.map((p) => {
            const active = p.id === activeProfile.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectProfile(p.id)}
                className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-white border-[#1D4ED8] shadow-[0_1px_3px_rgba(17,19,24,0.05)]'
                    : 'bg-white/60 border-[#E2E5EC] hover:bg-white hover:border-[#CBD1DD]'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-display text-sm font-bold text-[#111318] truncate">
                    {p.name}
                  </span>
                  <span className="text-[11px] font-mono text-[#5A6270] shrink-0">
                    {p.preferredRegion}
                  </span>
                </div>
                <p className="text-xs text-[#5A6270] mt-0.5 capitalize">
                  {p.relation} · {p.fitPreference} fit
                </p>
                <p className="text-[11px] font-mono tabular-nums text-[#7B8392] mt-2">
                  Chest {displayValue(p.chestCm)}{unit} · Foot {displayValue(p.footLengthCm)}{unit}
                </p>
              </button>
            );
          })}
        </div>

        {/* Profile Editor Form */}
        <div className="lg:col-span-6 bg-white border border-[#E2E5EC] rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between gap-4 pb-5 border-b border-[#E2E5EC]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
              <div>
                <label htmlFor="profile-name" className="block text-xs font-medium text-[#5A6270] mb-1">
                  Profile name
                </label>
                <input
                  id="profile-name"
                  type="text"
                  value={activeProfile.name}
                  onChange={(e) =>
                    onUpdateProfile(activeProfile.id, { name: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm font-medium border border-[#CBD1DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                />
              </div>
              <div>
                <label htmlFor="profile-relation" className="block text-xs font-medium text-[#5A6270] mb-1">
                  Label / Relation
                </label>
                <input
                  id="profile-relation"
                  type="text"
                  value={activeProfile.relation}
                  onChange={(e) =>
                    onUpdateProfile(activeProfile.id, { relation: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-[#CBD1DD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                />
              </div>
            </div>

            <div className="flex items-center gap-1 pt-5 shrink-0">
              <button
                type="button"
                onClick={handleDuplicate}
                title="Duplicate profile"
                aria-label="Duplicate profile"
                className="p-2 rounded-lg text-[#5A6270] hover:text-[#111318] hover:bg-[#EEF0F4] cursor-pointer"
              >
                <Copy className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={profiles.length <= 1}
                onClick={() => onDeleteProfile(activeProfile.id)}
                title="Delete profile"
                aria-label="Delete profile"
                className="p-2 rounded-lg text-[#5A6270] hover:text-red-600 hover:bg-red-50 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Numeric Body & Foot Measurements */}
          <div>
            <h2 className="font-display text-sm font-bold text-[#111318] mb-3">
              Body & Foot Measurements ({unit})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {measureFields.map((f) => {
                const isFocused = focusedField === f.key;
                const valCm = activeProfile[f.key];
                return (
                  <div
                    key={f.key}
                    onClick={() => setFocusedField(f.key)}
                    className={`p-3.5 rounded-lg border transition-colors ${
                      isFocused
                        ? 'border-[#1D4ED8] bg-[#EFF4FF]/40'
                        : 'border-[#E2E5EC] bg-[#F7F8FA]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor={`field-${f.key}`}
                        className="text-xs font-medium text-[#111318]"
                      >
                        {f.label}
                      </label>
                      <span className="text-[11px] font-mono tabular-nums text-[#7B8392]">
                        {unit === 'cm'
                          ? `${cmToIn(valCm).toFixed(1)} in`
                          : `${valCm.toFixed(1)} cm`}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        id={`field-${f.key}`}
                        type="number"
                        step={f.step}
                        value={displayValue(valCm)}
                        onFocus={() => setFocusedField(f.key)}
                        onChange={(e) => handleNumericChange(f.key, e.target.value)}
                        className="w-24 px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-[#CBD1DD] rounded-md focus:outline-none focus:border-[#1D4ED8]"
                      />
                      <input
                        type="range"
                        aria-label={`${f.label} slider`}
                        min={f.minCm}
                        max={f.maxCm}
                        step={f.key === 'footLengthCm' ? 0.1 : 0.5}
                        value={valCm}
                        onFocus={() => setFocusedField(f.key)}
                        onChange={(e) =>
                          onUpdateProfile(activeProfile.id, {
                            [f.key]: parseFloat(e.target.value),
                          })
                        }
                        className="flex-1 accent-[#1D4ED8] cursor-pointer"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Preferences: Foot Width, Fit Preference, Between-Size Rule, Default Region */}
          <div className="pt-5 border-t border-[#E2E5EC] grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div onClick={() => setFocusedField('footWidth')}>
              <span className="block text-xs font-medium text-[#111318] mb-2">
                Foot width
              </span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#EEF0F4] rounded-lg">
                {(['narrow', 'standard', 'wide'] as FootWidth[]).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => onUpdateProfile(activeProfile.id, { footWidth: w })}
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

            <div>
              <span className="block text-xs font-medium text-[#111318] mb-2">
                Fit preference
              </span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#EEF0F4] rounded-lg">
                {(['slim', 'regular', 'oversized'] as FitPreference[]).map((fit) => (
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

            <div>
              <label
                htmlFor="between-size-rule"
                className="block text-xs font-medium text-[#111318] mb-2"
              >
                Between-size tie-breaker
              </label>
              <select
                id="between-size-rule"
                value={activeProfile.betweenSizeStrategy}
                onChange={(e) =>
                  onUpdateProfile(activeProfile.id, {
                    betweenSizeStrategy: e.target.value as BetweenSizeStrategy,
                  })
                }
                className="w-full px-3 py-2 text-xs bg-white border border-[#CBD1DD] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              >
                <option value="size_up_comfort">Size up for comfort (Recommended)</option>
                <option value="anchor_largest">Prioritize largest body anchor</option>
                <option value="closest_average">Closest weighted average score</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="preferred-region"
                className="block text-xs font-medium text-[#111318] mb-2"
              >
                Preferred regional standard
              </label>
              <div className="grid grid-cols-4 gap-1 p-1 bg-[#EEF0F4] rounded-lg">
                {(['US', 'UK', 'EU', 'IN'] as RegionSystem[]).map((reg) => (
                  <button
                    key={reg}
                    type="button"
                    onClick={() =>
                      onUpdateProfile(activeProfile.id, { preferredRegion: reg })
                    }
                    className={`py-1.5 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer ${
                      activeProfile.preferredRegion === reg
                        ? 'bg-white text-[#111318] shadow-xs'
                        : 'text-[#5A6270] hover:text-[#111318]'
                    }`}
                  >
                    {reg}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Interactive Tailoring Guide SVG */}
        <div className="lg:col-span-3 bg-white border border-[#E2E5EC] rounded-xl p-6 space-y-4">
          <p className="text-xs font-medium text-[#5A6270]">Tape-measure guide</p>
          <div className="flex justify-center py-2">
            <svg
              viewBox="0 0 180 300"
              className="w-40 h-auto"
              aria-label="Body and foot measurement guide"
            >
              {/* Minimalist Tailoring Silhouette */}
              <circle cx="90" cy="30" r="16" fill="#EEF0F4" stroke="#94A3B8" strokeWidth="1.5" />
              <path
                d="M54 64 C54 54, 70 50, 90 50 C110 50, 126 54, 126 64 L132 135 L118 135 L114 84 L112 145 L118 258 L98 258 L90 172 L82 258 L62 258 L68 145 L66 84 L62 135 L48 135 Z"
                fill="#EEF0F4"
                stroke="#94A3B8"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              {/* Foot outline */}
              <rect
                x="60"
                y="264"
                width="24"
                height="12"
                rx="6"
                fill="#EEF0F4"
                stroke="#94A3B8"
                strokeWidth="1.5"
              />
              <rect
                x="96"
                y="264"
                width="24"
                height="12"
                rx="6"
                fill="#EEF0F4"
                stroke="#94A3B8"
                strokeWidth="1.5"
              />

              {/* Highlight Lines */}
              <line
                x1="50"
                y1="62"
                x2="130"
                y2="62"
                stroke={focusedField === 'shoulderCm' ? '#1D4ED8' : '#CBD1DD'}
                strokeWidth={focusedField === 'shoulderCm' ? 3 : 1.5}
                strokeDasharray={focusedField === 'shoulderCm' ? '' : '3 3'}
              />
              <line
                x1="64"
                y1="92"
                x2="116"
                y2="92"
                stroke={focusedField === 'chestCm' ? '#1D4ED8' : '#CBD1DD'}
                strokeWidth={focusedField === 'chestCm' ? 3 : 1.5}
                strokeDasharray={focusedField === 'chestCm' ? '' : '3 3'}
              />
              <line
                x1="66"
                y1="122"
                x2="114"
                y2="122"
                stroke={focusedField === 'waistCm' ? '#1D4ED8' : '#CBD1DD'}
                strokeWidth={focusedField === 'waistCm' ? 3 : 1.5}
                strokeDasharray={focusedField === 'waistCm' ? '' : '3 3'}
              />
              <line
                x1="64"
                y1="152"
                x2="116"
                y2="152"
                stroke={focusedField === 'hipCm' ? '#1D4ED8' : '#CBD1DD'}
                strokeWidth={focusedField === 'hipCm' ? 3 : 1.5}
                strokeDasharray={focusedField === 'hipCm' ? '' : '3 3'}
              />
              <line
                x1="90"
                y1="172"
                x2="90"
                y2="256"
                stroke={focusedField === 'inseamCm' ? '#1D4ED8' : '#CBD1DD'}
                strokeWidth={focusedField === 'inseamCm' ? 3 : 1.5}
                strokeDasharray={focusedField === 'inseamCm' ? '' : '3 3'}
              />
              <line
                x1="56"
                y1="284"
                x2="124"
                y2="284"
                stroke={
                  focusedField === 'footLengthCm' || focusedField === 'footWidth'
                    ? '#1D4ED8'
                    : '#CBD1DD'
                }
                strokeWidth={
                  focusedField === 'footLengthCm' || focusedField === 'footWidth' ? 3 : 1.5
                }
              />
            </svg>
          </div>

          <div className="pt-3 border-t border-[#E2E5EC]">
            <p className="text-xs font-semibold text-[#1D4ED8]">
              {FIELD_GUIDES[focusedField].label}
            </p>
            <p className="text-xs text-[#5A6270] mt-1 leading-relaxed">
              {FIELD_GUIDES[focusedField].tip}
            </p>
          </div>
        </div>
      </div>

      {/* Universal Regional Conversion Table */}
      <div className="bg-white border border-[#E2E5EC] rounded-xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 mb-5">
          <h2 className="font-display text-lg font-bold text-[#111318]">
            Regional Size Reference for {activeProfile.name}
          </h2>
          <p className="text-xs text-[#5A6270]">
            Baseline equivalence across US, UK, EU, and India before brand-specific chart adjustments
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E2E5EC] text-xs text-[#5A6270]">
                <th className="py-2.5 pr-4 font-medium">Category</th>
                <th className="py-2.5 pr-4 font-medium">Anchor measurement</th>
                <th className="py-2.5 pr-4 font-medium">US</th>
                <th className="py-2.5 pr-4 font-medium">UK</th>
                <th className="py-2.5 pr-4 font-medium">EU</th>
                <th className="py-2.5 font-medium">India (IN)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF0F4]">
              {conversions.map((row) => (
                <tr key={row.category}>
                  <td className="py-3.5 pr-4 font-medium text-[#111318]">{row.category}</td>
                  <td className="py-3.5 pr-4 text-xs text-[#5A6270] font-mono tabular-nums">
                    {row.basis}
                  </td>
                  <td className="py-3.5 pr-4 font-mono tabular-nums font-semibold text-[#111318]">
                    {row.us}
                  </td>
                  <td className="py-3.5 pr-4 font-mono tabular-nums text-[#111318]">{row.uk}</td>
                  <td className="py-3.5 pr-4 font-mono tabular-nums text-[#111318]">{row.eu}</td>
                  <td className="py-3.5 font-mono tabular-nums text-[#111318]">{row.inSize}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
