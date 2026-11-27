import { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  Clock,
  KeyRound,
  Lock,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Timer,
  UserMinus,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  EPHEMERAL_PRESETS,
  type ChatRoom,
  type EncryptedMessage,
  type PresenceAlertRule,
  type RightDrawerView,
  type UserProfile,
} from '../types';
import { Avatar } from './Avatar';
import {
  formatExactTimestamp,
  formatLastSeen,
  formatReadDelay,
  formatShortTime,
  formatTimerLabel,
} from '../lib/format';
import { previewCiphertextHex } from '../lib/crypto';

interface RightDrawerProps {
  view: RightDrawerView;
  room: ChatRoom;
  currentUserId: string;
  users: Record<string, UserProfile>;
  messages: EncryptedMessage[];
  alertRules: Record<string, PresenceAlertRule>;
  onClose: () => void;
  onChangeView: (view: RightDrawerView) => void;
  onUpdateTimer: (seconds: number | null) => void;
  onRotateKey: () => void;
  onUpdateAlertRule: (rule: PresenceAlertRule) => void;
  onStartCall: (mode: 'audio' | 'video') => void;
  onAddGroupMembers: (members: Array<{ name: string; handle: string }>) => void;
  onRemoveGroupMember: (memberId: string) => void;
}

export function RightDrawer({
  view,
  room,
  currentUserId,
  users,
  messages,
  alertRules,
  onClose,
  onChangeView,
  onUpdateTimer,
  onRotateKey,
  onUpdateAlertRule,
  onStartCall,
  onAddGroupMembers,
  onRemoveGroupMember,
}: RightDrawerProps) {
  const [memberSearch, setMemberSearch] = useState('');
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberHandle, setNewMemberHandle] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(40);
  const [keyRotatedFeedback, setKeyRotatedFeedback] = useState(false);

  const peerId = room.type === 'direct' ? room.participantIds.find((id) => id !== currentUserId) : undefined;
  const peer = peerId ? users[peerId] : undefined;

  const filteredMembers = useMemo(() => {
    const list = room.members ?? [];
    const q = memberSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (m) => m.name.toLowerCase().includes(q) || m.handle.toLowerCase().includes(q)
    );
  }, [room.members, memberSearch]);

  if (!view) return null;

  const selectedMessage =
    view.type === 'receipts'
      ? messages.find((m) => m.id === view.messageId)
      : view.type === 'crypto' && view.messageId
      ? messages.find((m) => m.id === view.messageId)
      : [...messages].reverse().find((m) => !m.shredded);

  const contactRule: PresenceAlertRule | null = peer
    ? alertRules[peer.id] ?? {
        contactId: peer.id,
        enabled: false,
        soundEnabled: true,
        desktopEnabled: false,
        notifyOnOffline: false,
        customLabel: '',
        updatedAt: Date.now(),
      }
    : null;

  const handleAddSingleMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim()) return;
    onAddGroupMembers([{ name: newMemberName.trim(), handle: newMemberHandle.trim() }]);
    setNewMemberName('');
    setNewMemberHandle('');
  };

  const handleQuickBatchAdd = () => {
    const currentCount = room.members?.length ?? 0;
    const remaining = room.memberLimit - currentCount;
    const batchSize = Math.min(25, remaining);
    if (batchSize <= 0) return;
    const batch: Array<{ name: string; handle: string }> = [];
    for (let i = 1; i <= batchSize; i++) {
      const idx = currentCount + i;
      batch.push({
        name: `Researcher #${idx}`,
        handle: `@researcher.${idx}`,
      });
    }
    onAddGroupMembers(batch);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end lg:static lg:inset-auto lg:z-auto lg:block">
      {/* Mobile backdrop dim */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px] lg:hidden"
      />
      <aside className="relative z-10 w-full max-h-[88dvh] rounded-t-3xl lg:rounded-none lg:max-h-none lg:w-[330px] xl:w-[360px] shrink-0 lg:border-l border-t lg:border-t-0 border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111922] flex flex-col lg:h-full pb-[env(safe-area-inset-bottom)] lg:pb-0 shadow-2xl lg:shadow-none">
        {/* Mobile Sheet Grab Handle */}
        <div className="pt-2.5 pb-1 flex justify-center lg:hidden">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>
        {/* Drawer Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          {view.type === 'crypto' ? (
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
          ) : view.type === 'receipts' ? (
            <CheckCheck className="w-4 h-4 text-sky-500 shrink-0" />
          ) : view.type === 'members' ? (
            <Users className="w-4 h-4 text-emerald-500 shrink-0" />
          ) : (
            <Lock className="w-4 h-4 text-emerald-500 shrink-0" />
          )}
          <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
            {view.type === 'crypto'
              ? 'Cryptographic Evidence'
              : view.type === 'receipts'
              ? 'Message Info'
              : view.type === 'members'
              ? `Members (${room.members?.length ?? 0} / ${room.memberLimit.toLocaleString()})`
              : room.type === 'group'
              ? 'Group Info'
              : 'Contact Info'}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close inspector"
          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mode switcher tabs */}
      <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1">
        <button
          type="button"
          onClick={() => onChangeView({ type: 'info' })}
          className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
            view.type === 'info'
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Overview
        </button>
        <button
          type="button"
          onClick={() => {
            const latestOwn = [...messages].reverse().find((m) => m.senderId === currentUserId);
            const fallback = messages[messages.length - 1];
            const targetId =
              view.type === 'receipts'
                ? view.messageId
                : latestOwn?.id ?? fallback?.id ?? '';
            onChangeView({ type: 'receipts', messageId: targetId });
          }}
          className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
            view.type === 'receipts'
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Msg Info
        </button>
        <button
          type="button"
          onClick={() => onChangeView({ type: 'crypto' })}
          className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
            view.type === 'crypto'
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          E2EE
        </button>
        {room.type === 'group' && (
          <button
            type="button"
            onClick={() => onChangeView({ type: 'members' })}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              view.type === 'members'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Members
          </button>
        )}
      </div>

      {/* Drawer Content */}
      <div className="flex-1 overflow-y-auto">
        {view.type === 'info' && (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            <div className="p-5 flex flex-col items-center text-center space-y-3">
              <Avatar
                src={peer?.avatar ?? room.avatar}
                name={peer?.name ?? room.name}
                size="xl"
                online={peer?.online}
                showPresence={room.type === 'direct'}
              />
              <div>
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                  {peer?.name ?? room.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {room.type === 'direct' && peer
                    ? peer.online
                      ? `${peer.handle} · Online now`
                      : `${peer.handle} · ${formatLastSeen(peer.lastSeenAt)}`
                    : `${room.members?.length ?? 0} of ${room.memberLimit.toLocaleString()} members`}
                </p>
                {(peer?.about || room.description) && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    {peer?.about ?? room.description}
                  </p>
                )}
              </div>

              {room.type === 'direct' && (
                <div className="flex items-center gap-2 pt-1 w-full">
                  <button
                    type="button"
                    onClick={() => onStartCall('audio')}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Phone className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Audio Call</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall('video')}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Video className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Video Call</span>
                  </button>
                </div>
              )}
            </div>

            {/* Ephemeral Disappearing Messages Timer */}
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Timer className="w-4 h-4 text-amber-500" />
                  Disappearing Messages
                </span>
                <span className="text-xs font-mono text-amber-600 dark:text-amber-400">
                  {formatTimerLabel(room.ephemeralTimerSeconds)}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                New messages in this chat automatically self-destruct across all devices when the timer expires.
              </p>
              <div className="grid grid-cols-4 gap-1.5 pt-1">
                {EPHEMERAL_PRESETS.map((preset) => {
                  const active = room.ephemeralTimerSeconds === preset.seconds;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onUpdateTimer(preset.seconds)}
                      className={`py-1.5 px-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 dark:bg-[#18222E] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Per-Contact Online Presence Alert */}
            {peer && contactRule && (
              <div className="p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {contactRule.enabled ? (
                      <Bell className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <BellOff className="w-4 h-4 text-slate-400" />
                    )}
                    Online Arrival Alert
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAlertRule({ ...contactRule, enabled: !contactRule.enabled })
                    }
                    className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                      contactRule.enabled
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-[#18222E] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {contactRule.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Receive an instant alert in the Notifications tab whenever {peer.name} comes online.
                </p>
                {contactRule.enabled && (
                  <div className="space-y-1.5 pt-1 text-xs text-slate-600 dark:text-slate-300">
                    <label className="flex items-center justify-between cursor-pointer">
                      <span>Play chime sound</span>
                      <input
                        type="checkbox"
                        checked={contactRule.soundEnabled}
                        onChange={(e) =>
                          onUpdateAlertRule({ ...contactRule, soundEnabled: e.target.checked })
                        }
                        className="accent-emerald-600"
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer">
                      <span>Notify when offline too</span>
                      <input
                        type="checkbox"
                        checked={contactRule.notifyOnOffline}
                        onChange={(e) =>
                          onUpdateAlertRule({ ...contactRule, notifyOnOffline: e.target.checked })
                        }
                        className="accent-emerald-600"
                      />
                    </label>
                  </div>
                )}
              </div>
            )}

            {/* Group capacity quick preview */}
            {room.type === 'group' && (
              <div className="p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Encrypted Group Capacity
                  </span>
                  <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {room.members?.length ?? 0} / {room.memberLimit.toLocaleString()}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    style={{
                      width: `${Math.min(
                        100,
                        ((room.members?.length ?? 0) / Math.max(1, room.memberLimit)) * 100
                      )}%`,
                    }}
                    className="h-full bg-emerald-500 rounded-full"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onChangeView({ type: 'members' })}
                  className="w-full py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Inspect &amp; Manage All Members
                </button>
              </div>
            )}
          </div>
        )}

        {view.type === 'receipts' && (
          <div className="p-4 space-y-4">
            {!selectedMessage ? (
              <p className="text-xs text-slate-500">
                Click any message&apos;s ticks, timestamp, or info button to inspect when it was seen.
              </p>
            ) : (() => {
              const isOwnMsg = selectedMessage.senderId === currentUserId;
              const readEntries = Object.entries(selectedMessage.receipt.readBy || {});
              const deliveredEntries = Object.entries(selectedMessage.receipt.deliveredBy || {});
              const firstReadTs =
                selectedMessage.receipt.readAt ??
                (readEntries.length > 0
                  ? Math.min(...readEntries.map(([, ts]) => ts))
                  : undefined);
              const firstDeliveredTs =
                selectedMessage.receipt.deliveredAt ??
                (deliveredEntries.length > 0
                  ? Math.min(...deliveredEntries.map(([, ts]) => ts))
                  : undefined);
              const recipients = room.participantIds.filter(
                (id) => id !== selectedMessage.senderId
              );
              const unseenRecipients = recipients.filter(
                (id) => !selectedMessage.receipt.readBy?.[id]
              );

              return (
                <>
                  {/* WhatsApp-style Message Preview Bubble */}
                  <div className="p-3.5 rounded-xl bg-slate-100/80 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{isOwnMsg ? 'Your sent message' : `From ${selectedMessage.senderName}`}</span>
                      <span className="tabular-nums">{formatShortTime(selectedMessage.createdAt)}</span>
                    </div>
                    <div
                      className={`rounded-xl px-3 py-2 text-xs leading-relaxed border ${
                        isOwnMsg
                          ? 'bg-[#DCFCE7] dark:bg-[#0D3829] border-emerald-200/80 dark:border-emerald-800/70 text-slate-900 dark:text-emerald-50'
                          : 'bg-white dark:bg-[#16202B] border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      <p className="line-clamp-4 whitespace-pre-wrap break-words">
                        {selectedMessage.shredded
                          ? 'Message self-destructed and cryptographically shredded'
                          : selectedMessage.decrypted?.kind === 'voice'
                          ? `Encrypted Voice Note (${selectedMessage.decrypted.voice?.durationSec ?? 0}s)`
                          : selectedMessage.decrypted?.kind === 'file'
                          ? `Editable File: ${selectedMessage.decrypted.file?.name}`
                          : selectedMessage.decrypted?.text ?? 'Encrypted payload'}
                      </p>
                      <div className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-80 tabular-nums">
                        <span>{formatShortTime(selectedMessage.createdAt)}</span>
                        {isOwnMsg && (
                          firstReadTs ? (
                            <CheckCheck className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" strokeWidth={2.3} />
                          ) : firstDeliveredTs ? (
                            <CheckCheck className="w-3.5 h-3.5 text-slate-400" strokeWidth={2.1} />
                          ) : (
                            <Check className="w-3.5 h-3.5 text-slate-400" strokeWidth={2.1} />
                          )
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Primary Message Status Timeline */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Message Info Timestamps
                    </h3>

                    {/* Seen / Read Card */}
                    <div
                      className={`flex items-start gap-3 p-3 rounded-lg border ${
                        firstReadTs
                          ? 'border-sky-500/35 bg-sky-500/[0.06] dark:bg-sky-500/[0.08]'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <CheckCheck
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          firstReadTs ? 'text-sky-500 dark:text-sky-400' : 'text-slate-400'
                        }`}
                        strokeWidth={2.3}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Seen (Read)
                          </p>
                          <span
                            className={`text-[11px] font-medium ${
                              firstReadTs
                                ? 'text-sky-600 dark:text-sky-400'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {firstReadTs ? 'Seen' : 'Unseen'}
                          </span>
                        </div>
                        <p className="text-xs font-mono text-slate-800 dark:text-slate-100 tabular-nums mt-0.5">
                          {firstReadTs ? formatExactTimestamp(firstReadTs) : 'Not seen yet'}
                        </p>
                        {firstReadTs && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            {formatReadDelay(selectedMessage.receipt.sentAt, firstReadTs)}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Delivered Card */}
                    <div className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      <CheckCheck className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Delivered
                        </p>
                        <p className="text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums mt-0.5">
                          {firstDeliveredTs
                            ? formatExactTimestamp(firstDeliveredTs)
                            : 'Waiting for recipient device'}
                        </p>
                      </div>
                    </div>

                    {/* Sent Card */}
                    <div className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      {selectedMessage.pendingOffline ? (
                        <Clock className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                      ) : (
                        <Check className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {selectedMessage.pendingOffline ? 'Queued Offline' : 'Sent'}
                        </p>
                        <p className="text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums mt-0.5">
                          {formatExactTimestamp(selectedMessage.receipt.sentAt)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Per-Recipient Seen Breakdown */}
                  <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                          <CheckCheck className="w-3.5 h-3.5 text-sky-500" />
                          <span>Seen by ({readEntries.length})</span>
                        </h4>
                      </div>
                      {readEntries.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          No recipient has opened this message yet.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {readEntries.map(([uid, ts]) => {
                            const u = users[uid];
                            return (
                              <div
                                key={uid}
                                className="flex items-center justify-between gap-2.5 p-2 rounded-lg bg-slate-50 dark:bg-[#16202B]"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <Avatar src={u?.avatar} name={u?.name ?? uid} size="xs" />
                                  <div className="min-w-0">
                                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                                      {u?.name ?? uid}
                                    </p>
                                    <p className="text-[11px] font-mono text-sky-600 dark:text-sky-400 tabular-nums">
                                      Seen · {formatExactTimestamp(ts)}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {unseenRecipients.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/70">
                        <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                          Not seen yet ({unseenRecipients.length})
                        </h4>
                        <div className="space-y-1.5">
                          {unseenRecipients.map((uid) => {
                            const u = users[uid];
                            const delTs = selectedMessage.receipt.deliveredBy?.[uid];
                            return (
                              <div
                                key={uid}
                                className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50/70 dark:bg-[#16202B]/60"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <Avatar src={u?.avatar} name={u?.name ?? uid} size="xs" />
                                  <div className="min-w-0">
                                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                                      {u?.name ?? uid}
                                    </p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                      {delTs
                                        ? `Delivered · ${formatExactTimestamp(delTs)}`
                                        : 'Pending delivery'}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onChangeView({ type: 'crypto', messageId: selectedMessage.id })}
                    className="w-full py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                  >
                    Inspect Message AES-256-GCM Ciphertext
                  </button>
                </>
              );
            })()}
          </div>
        )}

        {view.type === 'crypto' && (
          <div className="p-4 space-y-4">
            <div className="space-y-1">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Local-First Encryption Verification
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Every message, voice recording, and shared document is encrypted inside your browser via WebCrypto AES-256-GCM before touching the network. Inspect live wire evidence below.
              </p>
            </div>

            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1117] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">60-Digit Safety Number</span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400">
                  Key v{room.keyVersion}
                </span>
              </div>
              <p className="font-mono text-xs leading-6 tracking-wider text-slate-900 dark:text-slate-100 tabular-nums select-all">
                {room.safetyNumber}
              </p>
            </div>

            {selectedMessage && !selectedMessage.shredded && (
              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Live Wire Envelope Evidence
                </h4>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1117] space-y-2 font-mono text-[11px]">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Algorithm</span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {selectedMessage.envelope.algorithm}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Key Fingerprint</span>
                    <span className="text-slate-800 dark:text-slate-200">
                      {selectedMessage.envelope.keyFingerprint}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block mb-0.5">96-bit Random IV (Base64)</span>
                    <code className="block text-slate-800 dark:text-slate-200 break-all">
                      {selectedMessage.envelope.iv}
                    </code>
                  </div>
                  <div>
                    <span className="text-slate-500 block mb-0.5">
                      Server-Stored Ciphertext (Hex Sample)
                    </span>
                    <code className="block text-slate-600 dark:text-slate-400 break-all leading-relaxed">
                      {previewCiphertextHex(selectedMessage.envelope.ciphertext, 42)}
                    </code>
                  </div>
                </div>
              </div>
            )}

            <div className="pt-2 space-y-2">
              <button
                type="button"
                onClick={() => {
                  onRotateKey();
                  setKeyRotatedFeedback(true);
                  window.setTimeout(() => setKeyRotatedFeedback(false), 2000);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 text-white text-xs font-medium transition-colors cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Rotate Room Encryption Key</span>
              </button>
              {keyRotatedFeedback && (
                <p className="text-xs text-center text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center gap-1 w-full">
                  <RefreshCw className="w-3 h-3" />
                  New 256-bit key epoch synced across participants
                </p>
              )}
            </div>
          </div>
        )}

        {view.type === 'members' && room.type === 'group' && (
          <div className="flex flex-col h-full">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-400">Group capacity</span>
                <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {(room.members?.length ?? 0).toLocaleString()} / {room.memberLimit.toLocaleString()}
                </span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => {
                    setMemberSearch(e.target.value);
                    setVisibleLimit(40);
                  }}
                  placeholder={`Search ${room.members?.length ?? 0} members...`}
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#18222E] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              {/* Add member form */}
              <form onSubmit={handleAddSingleMember} className="space-y-1.5">
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    placeholder="Add member name..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#18222E] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={!newMemberName.trim() || (room.members?.length ?? 0) >= room.memberLimit}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">
                    Supports up to {room.memberLimit.toLocaleString()} encrypted members
                  </span>
                  <button
                    type="button"
                    onClick={handleQuickBatchAdd}
                    disabled={(room.members?.length ?? 0) >= room.memberLimit}
                    className="text-emerald-600 dark:text-emerald-400 hover:underline disabled:opacity-40 cursor-pointer"
                  >
                    + Add 25 batch
                  </button>
                </div>
              </form>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
              {filteredMembers.slice(0, visibleLimit).map((m) => (
                <div
                  key={m.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-2.5 hover:bg-slate-50 dark:hover:bg-[#16202B]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar src={m.avatar} name={m.name} size="xs" online={m.online} showPresence />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {m.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {m.handle} · {m.role} {m.keyVerified ? '· Verified' : ''}
                      </p>
                    </div>
                  </div>

                  {m.id !== currentUserId && m.role !== 'owner' && (
                    <button
                      type="button"
                      onClick={() => onRemoveGroupMember(m.id)}
                      title={`Remove ${m.name}`}
                      className="p-1 rounded text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}

              {filteredMembers.length > visibleLimit && (
                <div className="p-3 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((v) => v + 60)}
                    className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    Load more ({filteredMembers.length - visibleLimit} remaining)
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      </aside>
    </div>
  );
}
