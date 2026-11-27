import { useState } from 'react';
import {
  Check,
  Copy,
  Database,
  KeyRound,
  Laptop,
  Link2,
  RefreshCw,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { LinkedDevice } from '../types';
import { formatExactTimestamp } from '../lib/format';

interface DevicesPaneProps {
  currentDeviceId: string;
  currentUserId: string;
  devices: LinkedDevice[];
  pairingCode: { code: string; expiresAt: number } | null;
  pairError: string | null;
  offlineMode: boolean;
  vaultStats: { cachedRooms: number; cachedMessages: number; pendingOutbox: number };
  onGeneratePairingCode: () => void;
  onClaimPairingCode: (code: string, label: string) => void;
  onRevokeDevice: (deviceId: string) => void;
  onToggleOfflineMode: (nextOffline: boolean) => void;
  onClearVault: () => void;
}

export function DevicesPane({
  currentDeviceId,
  currentUserId,
  devices,
  pairingCode,
  pairError,
  offlineMode,
  vaultStats,
  onGeneratePairingCode,
  onClaimPairingCode,
  onRevokeDevice,
  onToggleOfflineMode,
  onClearVault,
}: DevicesPaneProps) {
  const [claimCode, setClaimCode] = useState('');
  const [deviceLabel, setDeviceLabel] = useState('Secondary Desktop');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const syncUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?user=${encodeURIComponent(currentUserId)}&device=Companion`
      : '';

  const copyCode = async () => {
    if (!pairingCode) return;
    try {
      await navigator.clipboard.writeText(pairingCode.code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // Ignore clipboard error
    }
  };

  const copySyncUrl = async () => {
    try {
      await navigator.clipboard.writeText(syncUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1600);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800">
        <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
          Devices &amp; Offline Vault
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Multi-device E2EE sync · IndexedDB cache
        </p>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
        {/* Offline Caching & Outbox Queue */}
        <section className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-500" />
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Offline Message Vault
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onToggleOfflineMode(!offlineMode)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                offlineMode
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                  : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20'
              }`}
            >
              {offlineMode ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
              <span>{offlineMode ? 'Offline Mode On' : 'Connected Live'}</span>
            </button>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Encrypted messages and rooms are cached locally in IndexedDB. Toggle Offline Mode to compose messages while disconnected — they queue with a clock icon and auto-sync when back online.
          </p>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-[#18222E]">
              <p className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {vaultStats.cachedRooms}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Cached Chats</p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-[#18222E]">
              <p className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {vaultStats.cachedMessages}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Encrypted Msgs</p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-[#18222E]">
              <p
                className={`text-base font-mono font-semibold tabular-nums ${
                  vaultStats.pendingOutbox > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {vaultStats.pendingOutbox}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Queued Outbox</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClearVault}
            className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Purge Local IndexedDB Cache</span>
          </button>
        </section>

        {/* Multi-Device Pairing */}
        <section className="p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-emerald-500" />
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Link a Companion Device
            </h3>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={onGeneratePairingCode}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Generate 6-Digit Pairing Code</span>
            </button>

            {pairingCode && (
              <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    One-time sync code
                  </span>
                  <button
                    type="button"
                    onClick={copyCode}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedCode ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="text-2xl font-mono font-semibold tracking-[0.28em] text-center tabular-nums text-slate-900 dark:text-slate-100">
                  {pairingCode.code}
                </p>
                <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 tabular-nums">
                  Valid until {formatExactTimestamp(pairingCode.expiresAt)}
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={copySyncUrl}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedLink ? 'Companion Tab URL Copied' : 'Copy Companion Sync URL'}</span>
            </button>
          </div>

          <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800/70 space-y-2">
            <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Or pair this browser using a 6-digit code
            </p>
            <div className="flex gap-1.5">
              <input
                type="text"
                maxLength={6}
                value={claimCode}
                onChange={(e) => setClaimCode(e.target.value.replace(/\D/g, ''))}
                placeholder="123456"
                className="w-24 px-2.5 py-1.5 rounded-lg font-mono text-xs tracking-widest bg-slate-100 dark:bg-[#18222E] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
              <input
                type="text"
                value={deviceLabel}
                onChange={(e) => setDeviceLabel(e.target.value)}
                placeholder="Device name"
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-[#18222E] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
              <button
                type="button"
                disabled={claimCode.length !== 6}
                onClick={() => {
                  onClaimPairingCode(claimCode, deviceLabel);
                  setClaimCode('');
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium disabled:opacity-40 cursor-pointer shrink-0"
              >
                Pair
              </button>
            </div>
            {pairError && <p className="text-[11px] text-rose-500">{pairError}</p>}
          </div>
        </section>

        {/* Active Linked Devices List */}
        <section className="p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Synced Sessions ({devices.length})
            </h3>
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
              <RefreshCw className="w-3 h-3" />
              Real-time WS
            </span>
          </div>

          <div className="space-y-2">
            {devices.map((dev) => {
              const isCurrent = dev.deviceId === currentDeviceId;
              return (
                <div
                  key={dev.deviceId}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#16202B] flex items-start justify-between gap-2.5"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                      <Laptop className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {dev.label} {isCurrent ? '· This device' : ''}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {dev.platform} · {dev.online ? 'Active now' : 'Offline'}
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums mt-0.5">
                        Synced {formatExactTimestamp(dev.lastActiveAt)}
                      </p>
                    </div>
                  </div>

                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() => onRevokeDevice(dev.deviceId)}
                      className="text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer shrink-0"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
