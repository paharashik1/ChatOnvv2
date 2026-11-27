import { Check, CheckCheck, Clock } from 'lucide-react';
import type { MessageReceipt } from '../types';
import { formatExactTimestamp } from '../lib/format';

interface ReceiptTicksProps {
  receipt: MessageReceipt;
  pendingOffline?: boolean;
  isOwn: boolean;
  onClick?: () => void;
}

export function ReceiptTicks({ receipt, pendingOffline, isOwn, onClick }: ReceiptTicksProps) {
  if (!isOwn) return null;

  const isRead = Boolean(receipt.readAt || Object.keys(receipt.readBy || {}).length > 0);
  const isDelivered = Boolean(
    receipt.deliveredAt || Object.keys(receipt.deliveredBy || {}).length > 0
  );

  const label = pendingOffline
    ? 'Queued offline in local vault — will send on reconnect'
    : isRead
    ? `Seen · ${formatExactTimestamp(receipt.readAt)}`
    : isDelivered
    ? `Delivered · ${formatExactTimestamp(receipt.deliveredAt)}`
    : `Sent · ${formatExactTimestamp(receipt.sentAt)}`;

  const icon = pendingOffline ? (
    <Clock className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
  ) : isRead ? (
    <CheckCheck className="w-4 h-4 text-sky-500 dark:text-sky-400" strokeWidth={2.3} />
  ) : isDelivered ? (
    <CheckCheck className="w-4 h-4 text-slate-400 dark:text-slate-400" strokeWidth={2.1} />
  ) : (
    <Check className="w-3.5 h-3.5 text-slate-400 dark:text-slate-400" strokeWidth={2.1} />
  );

  if (!onClick) {
    return (
      <span
        title={label}
        aria-label={label}
        className="inline-flex items-center gap-0.5 shrink-0"
      >
        {icon}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={label}
      aria-label={label}
      className="inline-flex items-center gap-0.5 hover:opacity-80 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-emerald-400 rounded shrink-0"
    >
      {icon}
    </button>
  );
}
