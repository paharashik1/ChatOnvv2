import { useState } from 'react';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  showPresence?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

const DOT_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-2 h-2 border',
  sm: 'w-2.5 h-2.5 border-[1.5px]',
  md: 'w-3 h-3 border-2',
  lg: 'w-3.5 h-3.5 border-2',
  xl: 'w-4 h-4 border-2',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

export function Avatar({
  src,
  name,
  size = 'md',
  online = false,
  showPresence = false,
  className = '',
}: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const resolvedSrc = src?.startsWith('/src/assets/') ? `.${src}` : src;

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {resolvedSrc && !failed ? (
        <img
          src={resolvedSrc}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`${SIZE_CLASSES[size]} rounded-full object-cover bg-slate-200 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80`}
        />
      ) : (
        <div
          aria-label={name}
          className={`${SIZE_CLASSES[size]} rounded-full flex items-center justify-center font-display font-semibold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300/70 dark:border-slate-700/80`}
        >
          {getInitials(name)}
        </div>
      )}
      {showPresence && online && (
        <span
          title="Online now"
          className={`absolute -bottom-0.5 -right-0.5 ${DOT_CLASSES[size]} rounded-full bg-emerald-500 border-white dark:border-[#111922]`}
        />
      )}
    </div>
  );
}
