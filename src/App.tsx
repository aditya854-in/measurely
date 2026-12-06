/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import type {
  ExtensionSettings,
  MeasurementProfile,
  SpecDecisionState,
} from './types/sizing';
import {
  DEFAULT_PROFILES,
  DEFAULT_SPEC_DECISIONS,
  STORE_PRODUCTS,
} from './data/catalog';
import { StorefrontSimulator } from './components/StorefrontSimulator';
import { ProfilesStudio } from './components/ProfilesStudio';
import { ChartParserStudio } from './components/ChartParserStudio';
import { InstallExtensionModal } from './components/InstallExtensionModal';

type AppTab = 'shop' | 'profiles' | 'scan';

const STORAGE_KEYS = {
  profiles: 'measurely_profiles_v1',
  activeProfileId: 'measurely_active_profile_v1',
  settings: 'measurely_settings_v1',
  spec: 'measurely_spec_v1',
};

const DEFAULT_SETTINGS: ExtensionSettings = {
  unit: 'cm',
  regionOverride: 'store_default',
  autoHighlight: true,
  autoPreselect: true,
  showInlineWidget: true,
  showPopup: false,
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('shop');
  const [showInstallModal, setShowInstallModal] = useState<boolean>(false);
  const [profiles, setProfiles] = useState<MeasurementProfile[]>(() =>
    readStorage(STORAGE_KEYS.profiles, DEFAULT_PROFILES)
  );
  const [activeProfileId, setActiveProfileId] = useState<string>(() =>
    readStorage(STORAGE_KEYS.activeProfileId, DEFAULT_PROFILES[0].id)
  );
  const [settings, setSettings] = useState<ExtensionSettings>(() =>
    readStorage(STORAGE_KEYS.settings, DEFAULT_SETTINGS)
  );
  const [spec] = useState<SpecDecisionState>(() =>
    readStorage(STORAGE_KEYS.spec, DEFAULT_SPEC_DECISIONS)
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.profiles, JSON.stringify(profiles));
    } catch {
      // ignore quota errors
    }
  }, [profiles]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.activeProfileId,
        JSON.stringify(activeProfileId)
      );
    } catch {
      // ignore
    }
  }, [activeProfileId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0],
    [profiles, activeProfileId]
  );

  function handleUpdateProfile(id: string, patch: Partial<MeasurementProfile>) {
    setProfiles((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch } : p))
    );
  }

  function handleAddProfile(profile: MeasurementProfile) {
    setProfiles((prev) => [...prev, profile]);
  }

  function handleDeleteProfile(id: string) {
    setProfiles((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((p) => p.id !== id);
      if (activeProfileId === id) {
        setActiveProfileId(next[0].id);
      }
      return next;
    });
  }

  function handleUpdateSettings(patch: Partial<ExtensionSettings>) {
    setSettings((prev) => ({ ...prev, ...patch }));
  }

  const navItems: Array<{ id: AppTab; label: string }> = [
    { id: 'shop', label: 'Live Shop' },
    { id: 'profiles', label: 'My Sizes' },
    { id: 'scan', label: 'Scan Chart' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#111318]">
      {/* Simple 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-xs border-b border-[#E2E5EC]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('shop')}
            className="font-display text-lg font-extrabold tracking-tight text-[#111318] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Measurely
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-[#111318] underline underline-offset-8 decoration-2 decoration-[#1D4ED8]'
                      : 'text-[#5A6270] hover:text-[#111318]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setShowInstallModal(true)}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Get Extension
          </button>
        </div>

        {/* Mobile Nav */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden flex items-center gap-6 px-4 pb-2.5 pt-2 text-xs font-medium border-t border-[#EEF0F4]"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'text-[#1D4ED8] font-semibold' : 'text-[#5A6270]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {activeTab === 'shop' && (
          <StorefrontSimulator
            products={STORE_PRODUCTS}
            profiles={profiles}
            activeProfile={activeProfile}
            settings={settings}
            onSelectProfile={setActiveProfileId}
            onUpdateProfile={handleUpdateProfile}
            onUpdateSettings={handleUpdateSettings}
            onOpenProfilesTab={() => setActiveTab('profiles')}
            onOpenScanTab={() => setActiveTab('scan')}
            onOpenInstallModal={() => setShowInstallModal(true)}
          />
        )}

        {activeTab === 'profiles' && (
          <ProfilesStudio
            profiles={profiles}
            activeProfile={activeProfile}
            unit={settings.unit}
            onChangeUnit={(u) => handleUpdateSettings({ unit: u })}
            onSelectProfile={setActiveProfileId}
            onUpdateProfile={handleUpdateProfile}
            onAddProfile={handleAddProfile}
            onDeleteProfile={handleDeleteProfile}
          />
        )}

        {activeTab === 'scan' && (
          <ChartParserStudio activeProfile={activeProfile} unit={settings.unit} />
        )}
      </main>

      <footer className="border-t border-[#E2E5EC] bg-white">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#7B8392]">
          <span>Measurely</span>
          <span>Measurements saved privately in your browser</span>
        </div>
      </footer>

      {showInstallModal && (
        <InstallExtensionModal
          profile={activeProfile}
          spec={spec}
          onClose={() => setShowInstallModal(false)}
        />
      )}
    </div>
  );
}
