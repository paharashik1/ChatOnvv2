import { useMemo, useState } from 'react';
import { Lock, Search, UserPlus, X } from 'lucide-react';
import type { UserProfile } from '../types';
import { Avatar } from './Avatar';

interface NewDirectChatModalProps {
  currentUserId: string;
  users: Record<string, UserProfile>;
  onClose: () => void;
  onStartDirectChat: (targetUserId: string) => void;
}

export function NewDirectChatModal({
  currentUserId,
  users,
  onClose,
  onStartDirectChat,
}: NewDirectChatModalProps) {
  const [query, setQuery] = useState('');

  const contacts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.values(users)
      .filter((u) => u.id !== currentUserId)
      .filter(
        (u) =>
          !q ||
          u.name.toLowerCase().includes(q) ||
          u.handle.toLowerCase().includes(q)
      )
      .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
  }, [currentUserId, query, users]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#111922] border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[85dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                Start Encrypted Chat
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Choose any registered ChatOn member
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name or @username..."
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-100 dark:bg-[#18222E] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60 pb-[env(safe-area-inset-bottom)]">
          {contacts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No matching users found.
            </div>
          ) : (
            contacts.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  onStartDirectChat(u.id);
                  onClose();
                }}
                className="w-full px-5 py-3.5 min-h-[60px] flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#16202B] transition-colors cursor-pointer"
              >
                <Avatar src={u.avatar} name={u.name} size="sm" online={u.online} showPresence />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {u.name}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {u.handle} · {u.about || 'ChatOn User'}
                  </p>
                </div>
                <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
