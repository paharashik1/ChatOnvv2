import { Download, FileCode2, FileText, Pencil } from 'lucide-react';
import type { EditableFileData } from '../types';
import { formatFileSize, formatShortTime } from '../lib/format';

interface EditableFileCardProps {
  file: EditableFileData;
  isOwn: boolean;
  onEdit: () => void;
}

export function EditableFileCard({ file, isOwn, onEdit }: EditableFileCardProps) {
  const isCode = ['json', 'typescript', 'javascript', 'html', 'css', 'python'].includes(
    file.language
  );

  const handleDownload = () => {
    const blob = new Blob([file.content], { type: file.mimeType || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-[280px] sm:w-[320px] space-y-2.5">
      <div className="flex items-start gap-2.5">
        <div
          className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
            isOwn
              ? 'bg-emerald-700/15 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
              : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
          }`}
        >
          {isCode ? <FileCode2 className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold truncate">{file.name}</p>
          <p className="text-[11px] opacity-75 tabular-nums truncate">
            v{file.version} · {formatFileSize(file.sizeBytes)} · Edited by {file.lastEditedByName} ·{' '}
            {formatShortTime(file.lastEditedAt)}
          </p>
        </div>
      </div>

      <pre
        className={`text-[11px] leading-relaxed font-mono p-2.5 rounded-lg max-h-24 overflow-hidden whitespace-pre-wrap break-words ${
          isOwn
            ? 'bg-emerald-950/10 dark:bg-black/25 text-emerald-950/85 dark:text-emerald-100/85'
            : 'bg-slate-900/[0.04] dark:bg-black/25 text-slate-700 dark:text-slate-300'
        }`}
      >
        {file.content.slice(0, 220)}
        {file.content.length > 220 ? '…' : ''}
      </pre>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onEdit}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            isOwn
              ? 'bg-emerald-700 hover:bg-emerald-800 text-white dark:bg-emerald-600 dark:hover:bg-emerald-500'
              : 'bg-slate-900 hover:bg-slate-800 text-white dark:bg-emerald-600 dark:hover:bg-emerald-500'
          }`}
        >
          <Pencil className="w-3.5 h-3.5" />
          <span>Edit &amp; Sync File</span>
        </button>

        <button
          type="button"
          onClick={handleDownload}
          title="Download decrypted file"
          className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
            isOwn
              ? 'border-emerald-700/20 hover:bg-emerald-700/10 dark:border-emerald-400/20 dark:hover:bg-emerald-400/10'
              : 'border-slate-300 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-800'
          }`}
        >
          <Download className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
