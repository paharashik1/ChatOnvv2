import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Share,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  label?: string;
}

export function PWAInstallButton({ compact = false, label }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, swReady, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Automatically suppress when already running as an installed standalone mobile/desktop app
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const buttonText =
    label ?? (isInstallable ? 'Install App' : isIOS ? 'Add to Home' : 'Install App');

  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={handleClick}
          title={isInstallable ? 'Install ChatOn App' : 'Install ChatOn on Phone or Desktop'}
          aria-label="Install ChatOn App"
          className="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 md:w-10 md:h-10 rounded-xl flex items-center justify-center text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/12 transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4" />
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 min-h-[38px] md:min-h-0 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{buttonText}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#111922] border-t sm:border border-slate-200 dark:border-slate-800 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto sm:hidden" />

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor" aria-hidden="true">
                    <path d="M5 4h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7.2L7.2 21.2A.75.75 0 0 1 6 20.6V18H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z" />
                    <circle cx="8.5" cy="11" r="1.35" fill="#059669" />
                    <circle cx="12" cy="11" r="1.35" fill="#059669" />
                    <circle cx="15.5" cy="11" r="1.35" fill="#059669" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                    {isIOS ? 'Install ChatOn on iPhone / iPad' : 'Install ChatOn App'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Standalone fullscreen app · Offline encrypted vault
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* PWA Readiness Summary */}
            <div className="rounded-xl bg-slate-50 dark:bg-[#16202B] border border-slate-200 dark:border-slate-800 p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-300">Web App Manifest</span>
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Ready (ChatOn)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-300">Offline Service Worker</span>
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {swReady ? 'Active' : 'Enabled'}
                </span>
              </div>
            </div>

            {isInIframe && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
                Browsers only show the native <strong>Install App</strong> popup outside preview frames. Open ChatOn in a full browser tab below, then tap <strong>Install App</strong>.
              </div>
            )}

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-mono text-[11px] flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Tap the{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-slate-100">
                      <Share className="w-3.5 h-3.5 text-sky-500" />
                      Share
                    </span>{' '}
                    button in Safari&apos;s bottom toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-mono text-[11px] flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Scroll down and tap <strong className="text-slate-900 dark:text-slate-100">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-mono text-[11px] flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span>
                    Tap <strong className="text-slate-900 dark:text-slate-100">Add</strong> to launch ChatOn directly from your home screen with offline caching.
                  </span>
                </li>
              </ol>
            ) : isAndroid ? (
              <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-mono text-[11px] flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Open ChatOn in <strong className="text-slate-900 dark:text-slate-100">Chrome on Android</strong> using the button below.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-mono text-[11px] flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Tap the <strong className="text-slate-900 dark:text-slate-100">Install App</strong> button in the header or Chrome&apos;s <strong className="text-slate-900 dark:text-slate-100">⋮ Menu → Install app</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-mono text-[11px] flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Open ChatOn in a standalone <strong className="text-slate-900 dark:text-slate-100">Chrome / Edge</strong> tab on your phone or computer.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-mono text-[11px] flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Click <strong className="text-slate-900 dark:text-slate-100">Install App</strong> in the app header (or the install icon in the browser address bar) to install ChatOn to your Home Screen or Desktop.
                  </span>
                </li>
              </ol>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
              {isInIframe && (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Open Full App to Install</span>
                </a>
              )}
              <button
                type="button"
                onClick={handleCopyUrl}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                  isInIframe
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                {copiedUrl ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedUrl ? 'Link Copied' : 'Copy Install Link'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
