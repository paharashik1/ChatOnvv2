export function formatShortTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatExactTimestamp(ts?: number): string {
  if (!ts) return '—';
  const d = new Date(ts);
  const datePart = d.toLocaleDateString([], {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  return `${datePart}, ${timePart}`;
}

export function formatTimeWithSeconds(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatLastSeen(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `Last seen just now (${formatShortTime(ts)})`;
  if (diffSec < 3600) return `Last seen ${Math.floor(diffSec / 60)}m ago · ${formatShortTime(ts)}`;
  const d = new Date(ts);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) {
    return `Last seen today at ${formatShortTime(ts)}`;
  }
  return `Last seen ${d.toLocaleDateString([], { day: '2-digit', month: 'short' })} at ${formatShortTime(ts)}`;
}

export function formatCountdown(expiresAt: number, now: number): string {
  const remainingSec = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  if (remainingSec >= 3600) {
    const h = Math.floor(remainingSec / 3600);
    const m = Math.floor((remainingSec % 3600) / 60);
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }
  const m = Math.floor(remainingSec / 60);
  const s = remainingSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTimerLabel(seconds: number | null): string {
  if (!seconds) return 'Off';
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  return `${Math.floor(seconds / 3600)}h`;
}

export function formatReadDelay(sentAt: number, readAt: number): string {
  const diffSec = Math.max(0, Math.round((readAt - sentAt) / 1000));
  if (diffSec < 1) return 'Seen instantly';
  if (diffSec < 60) return `Seen ${diffSec}s after sending`;
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins < 60) return secs > 0 ? `Seen ${mins}m ${secs}s after sending` : `Seen ${mins}m after sending`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `Seen ${hrs}h ${remMins}m after sending` : `Seen ${hrs}h after sending`;
}
