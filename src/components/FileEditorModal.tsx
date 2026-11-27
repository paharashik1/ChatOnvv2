import { useState } from 'react';
import { Check, Clock, Download, FileCode2, History, Lock, Save, X } from 'lucide-react';
import type { EditableFileData } from '../types';
import { formatExactTimestamp, formatFileSize } from '../lib/format';

interface FileEditorModalProps {
  file: EditableFileData;
  onClose: () => void;
  onSave: (updatedContent: string, changeSummary: string) => Promise<void>;
}

export function FileEditorModal({ file, onClose, onSave }: FileEditorModalProps) {
  const [draft, setDraft] = useState(file.content);
  const [summary, setSummary] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const hasChanges = draft !== file.content;
  const byteSize = new TextEncoder().encode(draft).length;

  const handleSave = async () => {
    if (!hasChanges || saving) return;
    setSaving(true);
    try {
      await onSave(draft, summary.trim() || `Updated ${file.name}`);
      setSummary('');
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([draft], { type: file.mimeType || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-4xl h-[82vh] flex flex-col rounded-xl bg-white dark:bg-[#111922] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <FileCode2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {file.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                Version {file.version} · {formatFileSize(byteSize)} · Encrypted AES-256-GCM · Last edited by {file.lastEditedByName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                showHistory
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>History ({file.history.length})</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Download file"
            >
              <Download className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close file editor"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Editor body + optional version history */}
        <div className="flex-1 flex min-h-0">
          <div className="flex-1 flex flex-col min-w-0">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              spellCheck={false}
              className="flex-1 w-full p-5 font-mono text-[13px] leading-relaxed bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 focus:outline-none resize-none"
              placeholder="Write or edit encrypted shared file content..."
            />
          </div>

          {showHistory && (
            <aside className="w-72 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111922] p-4 overflow-y-auto shrink-0">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                Revision History
              </h3>
              <div className="space-y-3">
                {[...file.history].reverse().map((entry) => (
                  <div
                    key={entry.version}
                    className="pb-3 border-b border-slate-100 dark:border-slate-800/80 last:border-b-0"
                  >
                    <div className="flex items-center justify-between text-xs font-medium text-slate-900 dark:text-slate-100">
                      <span>v{entry.version} · {entry.editedByName}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      {entry.summary}
                    </p>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 inline-flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3" />
                      {formatExactTimestamp(entry.editedAt)}
                    </p>
                  </div>
                ))}
              </div>
            </aside>
          )}
        </div>

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111922]">
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <input
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Optional edit note (e.g., Added WebRTC audit check)..."
              className="flex-1 text-xs px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#18222E] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <Check className="w-3.5 h-3.5" />
                Re-encrypted &amp; synced
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!hasChanges || saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Encrypting...' : 'Save & Sync Version'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
