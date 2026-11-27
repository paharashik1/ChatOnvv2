import { useState } from 'react';
import { FilePlus2, Lock, Users, X } from 'lucide-react';
import { EPHEMERAL_PRESETS, type UserProfile } from '../types';
import { Avatar } from './Avatar';

interface NewGroupModalProps {
  currentUserId: string;
  users: Record<string, UserProfile>;
  onClose: () => void;
  onCreateGroup: (payload: {
    name: string;
    description: string;
    participantIds: string[];
    memberLimit: number;
    ephemeralTimerSeconds: number | null;
  }) => void;
}

export function NewGroupModal({
  currentUserId,
  users,
  onClose,
  onCreateGroup,
}: NewGroupModalProps) {
  const contacts = Object.values(users).filter((u) => u.id !== currentUserId);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>(contacts.map((c) => c.id));
  const [memberLimit, setMemberLimit] = useState<number>(1000);
  const [ephemeralTimerSeconds, setEphemeralTimerSeconds] = useState<number | null>(null);

  const toggleContact = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onCreateGroup({
      name: name.trim(),
      description: description.trim(),
      participantIds: selectedIds,
      memberLimit,
      ephemeralTimerSeconds,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-xl bg-white dark:bg-[#111922] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-500" />
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              New Encrypted Group
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Group Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Zero-Trust Engineering Guild"
              className="w-full px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#18222E] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Purpose and encryption guidelines..."
              className="w-full px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#18222E] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Member Capacity
              </label>
              <select
                value={memberLimit}
                onChange={(e) => setMemberLimit(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#18222E] text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              >
                <option value={500}>500 members</option>
                <option value={1000}>1,000 members</option>
                <option value={1500}>1,500 members</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Disappearing Timer
              </label>
              <select
                value={ephemeralTimerSeconds === null ? '' : String(ephemeralTimerSeconds)}
                onChange={(e) =>
                  setEphemeralTimerSeconds(e.target.value === '' ? null : Number(e.target.value))
                }
                className="w-full px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#18222E] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              >
                {EPHEMERAL_PRESETS.map((p) => (
                  <option key={p.label} value={p.seconds === null ? '' : String(p.seconds)}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Initial Participants
            </label>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {contacts.map((c) => {
                const checked = selectedIds.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className="flex items-center justify-between p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-[#18222E] cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar src={c.avatar} name={c.name} size="xs" />
                      <div>
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          {c.name}
                        </p>
                        <p className="text-[11px] text-slate-500">{c.handle}</p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleContact(c.id)}
                      className="accent-emerald-600"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F1720]">
          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
            <Lock className="w-3.5 h-3.5" />
            AES-256-GCM Room Key
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="px-4 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white cursor-pointer"
            >
              Create Group
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

interface NewEditableFileModalProps {
  onClose: () => void;
  onShareFile: (payload: { name: string; language: string; mimeType: string; content: string }) => void;
}

export function NewEditableFileModal({ onClose, onShareFile }: NewEditableFileModalProps) {
  const [name, setName] = useState('shared-notes.md');
  const [content, setContent] = useState(
    '# Shared Encrypted Note\n\n- Everyone in this chat can edit and sync new versions live.\n- All revisions are re-encrypted with AES-256-GCM before broadcast.\n'
  );

  const detectLanguage = (filename: string): { language: string; mimeType: string } => {
    const ext = filename.split('.').pop()?.toLowerCase() ?? 'txt';
    if (ext === 'md') return { language: 'markdown', mimeType: 'text/markdown' };
    if (ext === 'json') return { language: 'json', mimeType: 'application/json' };
    if (ext === 'ts' || ext === 'tsx') return { language: 'typescript', mimeType: 'text/typescript' };
    if (ext === 'js' || ext === 'jsx') return { language: 'javascript', mimeType: 'text/javascript' };
    if (ext === 'csv') return { language: 'csv', mimeType: 'text/csv' };
    return { language: 'text', mimeType: 'text/plain' };
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setContent(String(reader.result || ''));
    };
    reader.readAsText(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const { language, mimeType } = detectLanguage(name.trim());
    onShareFile({
      name: name.trim(),
      language,
      mimeType,
      content,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-xl bg-white dark:bg-[#111922] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <FilePlus2 className="w-4 h-4 text-emerald-500" />
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              Share Editable Encrypted File
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Filename (e.g., roadmap.md, config.json)"
              className="flex-1 px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#18222E] text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
            <label className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap">
              Load File
              <input
                type="file"
                accept=".txt,.md,.json,.csv,.js,.ts,.tsx,.html,.css,.yml,.yaml,.xml,.py"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>

          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={10}
            spellCheck={false}
            className="w-full p-3.5 rounded-lg font-mono text-xs leading-relaxed bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500 resize-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F1720]">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="px-4 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white cursor-pointer"
          >
            Encrypt &amp; Share File
          </button>
        </div>
      </form>
    </div>
  );
}
