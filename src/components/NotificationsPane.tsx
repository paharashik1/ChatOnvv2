import { useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCheck,
  FileEdit,
  Laptop,
  Phone,
  Radio,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { NotificationEntry, PresenceAlertRule, UserProfile } from '../types';
import { Avatar } from './Avatar';
import { formatExactTimestamp, formatLastSeen } from '../lib/format';
import { playOnlineAlertChime } from '../lib/sound';

interface NotificationsPaneProps {
  currentUserId: string;
  users: Record<string, UserProfile>;
  alertRules: Record<string, PresenceAlertRule>;
  notifications: NotificationEntry[];
  onUpdateRule: (rule: PresenceAlertRule) => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
  onOpenChatForContact: (contactId: string) => void;
  onToggleContactPresenceTest: (contactId: string, nextOnline: boolean) => void;
}

export function NotificationsPane({
  currentUserId,
  users,
  alertRules,
  notifications,
  onUpdateRule,
  onMarkAllRead,
  onClearAll,
  onOpenChatForContact,
  onToggleContactPresenceTest,
}: NotificationsPaneProps) {
  const [subTab, setSubTab] = useState<'feed' | 'rules'>('feed');

  const contacts = Object.values(users).filter((u) => u.id !== currentUserId);
  const unreadCount = notifications.filter((n) => !n.read).length;

  const getRule = (contactId: string): PresenceAlertRule => {
    return (
      alertRules[contactId] ?? {
        contactId,
        enabled: false,
        soundEnabled: true,
        desktopEnabled: false,
        notifyOnOffline: false,
        customLabel: '',
        updatedAt: Date.now(),
      }
    );
  };

  const handleDesktopToggle = async (rule: PresenceAlertRule, nextVal: boolean) => {
    if (nextVal && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // Ignore if blocked in iframe
      }
    }
    onUpdateRule({ ...rule, desktopEnabled: nextVal });
  };

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Notifications
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Online presence monitor · {unreadCount} unread
            </p>
          </div>

          {subTab === 'feed' && notifications.length > 0 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onMarkAllRead}
                title="Mark all as read"
                className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <CheckCheck className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onClearAll}
                title="Clear notifications"
                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#18222E]">
          <button
            type="button"
            onClick={() => setSubTab('feed')}
            className={`flex-1 py-1.5 px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'feed'
                ? 'bg-white dark:bg-[#111922] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Alerts Feed ({notifications.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('rules')}
            className={`flex-1 py-1.5 px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'rules'
                ? 'bg-white dark:bg-[#111922] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Per-Contact Rules
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {subTab === 'feed' ? (
          notifications.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-3">
              <div className="w-11 h-11 rounded-full bg-slate-100 dark:bg-[#18222E] text-slate-400 flex items-center justify-center mx-auto">
                <Bell className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  No presence alerts yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Configure individual contacts under Per-Contact Rules to receive instant alerts whenever they come online.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('rules')}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors cursor-pointer"
              >
                Customize Contact Alerts
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {notifications.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onOpenChatForContact(entry.contactId)}
                  className={`w-full text-left px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-[#16202B] transition-colors flex items-start gap-3 cursor-pointer ${
                    !entry.read ? 'bg-emerald-50/40 dark:bg-emerald-950/15' : ''
                  }`}
                >
                  <Avatar
                    src={entry.contactAvatar}
                    name={entry.contactName}
                    size="sm"
                    online={entry.type === 'online'}
                    showPresence={entry.type === 'online'}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {entry.title}
                      </p>
                      {entry.type === 'online' ? (
                        <Radio className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      ) : entry.type === 'file_edit' ? (
                        <FileEdit className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                      ) : entry.type === 'call' ? (
                        <Phone className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      ) : (
                        <Laptop className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
                      {entry.detail}
                    </p>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 tabular-nums">
                      {formatExactTimestamp(entry.timestamp)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )
        ) : (
          <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
            {contacts.map((contact) => {
              const rule = getRule(contact.id);
              return (
                <div key={contact.id} className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        src={contact.avatar}
                        name={contact.name}
                        size="sm"
                        online={contact.online}
                        showPresence
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {contact.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {contact.online ? 'Online now' : formatLastSeen(contact.lastSeenAt)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onUpdateRule({ ...rule, enabled: !rule.enabled })}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer shrink-0 ${
                        rule.enabled
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-slate-100 dark:bg-[#18222E] text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      {rule.enabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
                      <span>{rule.enabled ? 'Watching' : 'Muted'}</span>
                    </button>
                  </div>

                  {rule.enabled && (
                    <div className="space-y-2.5 pt-1 text-xs">
                      <input
                        type="text"
                        value={rule.customLabel}
                        onChange={(e) => onUpdateRule({ ...rule, customLabel: e.target.value })}
                        placeholder="Custom alert label (e.g., Audit Lead, Family)..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#18222E] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      />

                      <div className="flex flex-col gap-1.5 text-slate-600 dark:text-slate-300">
                        <label className="flex items-center justify-between cursor-pointer">
                          <span>Alert chime sound</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => playOnlineAlertChime()}
                              className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                            >
                              <Volume2 className="w-3 h-3" />
                              Preview
                            </button>
                            <input
                              type="checkbox"
                              checked={rule.soundEnabled}
                              onChange={(e) =>
                                onUpdateRule({ ...rule, soundEnabled: e.target.checked })
                              }
                              className="accent-emerald-600"
                            />
                          </div>
                        </label>

                        <label className="flex items-center justify-between cursor-pointer">
                          <span>Browser desktop alert</span>
                          <input
                            type="checkbox"
                            checked={rule.desktopEnabled}
                            onChange={(e) => handleDesktopToggle(rule, e.target.checked)}
                            className="accent-emerald-600"
                          />
                        </label>

                        <label className="flex items-center justify-between cursor-pointer">
                          <span>Also log when they go offline</span>
                          <input
                            type="checkbox"
                            checked={rule.notifyOnOffline}
                            onChange={(e) =>
                              onUpdateRule({ ...rule, notifyOnOffline: e.target.checked })
                            }
                            className="accent-emerald-600"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Quick single-window live WebSocket presence trigger so user can verify alerts immediately */}
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenChatForContact(contact.id)}
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                    >
                      Open chat
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleContactPresenceTest(contact.id, !contact.online)}
                      className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      {contact.online ? 'Set Offline (Test)' : 'Simulate Online Arrival'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
