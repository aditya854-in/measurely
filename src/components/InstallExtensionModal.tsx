import { useState } from 'react';
import { Check, Download, FolderOpen, X } from 'lucide-react';
import type { MeasurementProfile, SpecDecisionState } from '../types/sizing';
import { buildExtensionFiles, downloadExtensionZip } from '../lib/extensionGenerator';

interface InstallExtensionModalProps {
  profile: MeasurementProfile;
  spec: SpecDecisionState;
  onClose: () => void;
}

export function InstallExtensionModal({
  profile,
  spec,
  onClose,
}: InstallExtensionModalProps) {
  const [downloaded, setDownloaded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [showFiles, setShowFiles] = useState(false);

  const files = buildExtensionFiles(spec, profile);

  async function handleDownload() {
    setDownloading(true);
    try {
      await downloadExtensionZip(spec, profile);
      setDownloaded(true);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Install Measurely browser extension"
        className="bg-white border border-[#E2E5EC] rounded-xl max-w-lg w-full max-h-[90vh] overflow-auto p-6 shadow-2xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#111318]">
              Install on Chrome, Edge, or Brave
            </h2>
            <p className="text-xs text-[#5A6270] mt-1">
              Pre-loaded with <strong className="text-[#111318]">{profile.name}</strong>’s measurements.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install dialog"
            className="p-1 text-[#5A6270] hover:text-[#111318] rounded-md hover:bg-[#EEF0F4] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ol className="space-y-3 text-sm text-[#111318]">
          <li className="flex gap-3">
            <span className="font-mono text-xs font-bold text-[#1D4ED8] pt-0.5">01.</span>
            <span>
              Click <strong>Download Extension (.zip)</strong> below.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="font-mono text-xs font-bold text-[#1D4ED8] pt-0.5">02.</span>
            <span>
              <strong>Extract the .zip first</strong> — right-click the downloaded file and click{' '}
              <strong>Extract All…</strong> (Windows) or double-click it (Mac). Chrome will not accept a{' '}
              <code className="font-mono text-xs bg-[#EEF0F4] px-1 py-0.5 rounded">.zip</code> file directly.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="font-mono text-xs font-bold text-[#1D4ED8] pt-0.5">03.</span>
            <span>
              Open <code className="font-mono text-xs bg-[#EEF0F4] px-1.5 py-0.5 rounded">chrome://extensions</code> and turn on{' '}
              <strong>Developer mode</strong> (top right).
            </span>
          </li>
          <li className="flex gap-3">
            <span className="font-mono text-xs font-bold text-[#1D4ED8] pt-0.5">04.</span>
            <span>
              If an older Measurely extension is already loaded, click <strong>Remove</strong> on it first. Then click{' '}
              <strong>Load unpacked</strong>, select the <strong>unzipped folder</strong> containing{' '}
              <code className="font-mono text-xs bg-[#EEF0F4] px-1 py-0.5 rounded">manifest.json</code>, and click{' '}
              <strong>Select Folder</strong>.
            </span>
          </li>
        </ol>

        <button
          type="button"
          disabled={downloading}
          onClick={handleDownload}
          className="w-full py-3 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          {downloaded ? (
            <>
              <Check className="w-4 h-4" />
              Downloaded measurely-live-extension.zip
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              {downloading ? 'Building zip...' : 'Download Extension (.zip)'}
            </>
          )}
        </button>

        {/* Common popup troubleshooting */}
        <div className="rounded-lg bg-[#F7F8FA] border border-[#E2E5EC] p-3.5 text-xs text-[#5A6270] space-y-1.5">
          <p className="font-medium text-[#111318] flex items-center gap-1.5">
            <FolderOpen className="w-3.5 h-3.5 text-[#1D4ED8]" />
            Seeing a popup message when picking the folder?
          </p>
          <p>
            <strong>Can’t click a file / folder looks empty:</strong> That is normal — Chrome’s folder picker hides individual files. Just highlight the unzipped folder and click <strong>Select Folder</strong>.
          </p>
          <p>
            <strong>“Manifest file is missing or unreadable”:</strong> Open the unzipped folder once; if there is an inner folder inside it, select the folder that directly holds <code className="font-mono text-[11px]">manifest.json</code>.
          </p>
        </div>

        {/* Optional inspect what's inside */}
        <div className="text-center">
          <button
            type="button"
            onClick={() => setShowFiles((v) => !v)}
            className="text-xs text-[#5A6270] hover:text-[#111318] underline underline-offset-4 cursor-pointer"
          >
            {showFiles ? 'Hide zip contents' : `View files inside zip (${files.length})`}
          </button>
          {showFiles && (
            <p className="mt-2 font-mono text-[11px] text-[#7B8392]">
              {files.map((f) => f.path).join(' · ')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
