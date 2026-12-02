import React, { useEffect, useState } from 'react';
import { User as UserIcon } from 'lucide-react';

interface UserAvatarProps {
  src?: string | null;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

const ICON_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-6 h-6',
  xl: 'w-8 h-8',
};

function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return '';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return Array.from(parts[0]).slice(0, 2).join('');
  }
  const first = Array.from(parts[0])[0] || '';
  const second = Array.from(parts[1])[0] || '';
  return `${first}${second}`.trim();
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  src,
  name,
  size = 'md',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const sizeCls = SIZE_CLASSES[size];
  const iconCls = ICON_CLASSES[size];
  const cleanSrc = typeof src === 'string' ? src.trim() : '';

  if (cleanSrc && !imgFailed) {
    return (
      <img
        src={cleanSrc}
        alt={name || 'Soukak member'}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeCls} rounded-full object-cover border border-slate-200 dark:border-[#334155] bg-slate-100 dark:bg-[#1E293B] shrink-0 ${className}`}
      />
    );
  }

  const initials = getInitials(name);

  return (
    <div
      aria-label={name || 'Soukak member'}
      className={`${sizeCls} rounded-full bg-[#0A2E6E] dark:bg-[#0EA5E9]/20 text-white dark:text-[#38BDF8] border border-[#0A2E6E]/20 dark:border-[#38BDF8]/35 flex items-center justify-center font-bold shrink-0 select-none ${className}`}
    >
      {initials ? (
        <span className="leading-none">{initials}</span>
      ) : (
        <UserIcon className={iconCls} aria-hidden="true" />
      )}
    </div>
  );
};
