import React from 'react';
import { BadgeCheck } from 'lucide-react';
import { useAppSettings } from '../contexts/AppSettingsContext';

interface BlueVerifiedBadgeProps {
  size?: 'sm' | 'md';
  withLabel?: boolean;
  labelClassName?: string;
}

export const BlueVerifiedBadge: React.FC<BlueVerifiedBadgeProps> = ({
  size = 'sm',
  withLabel = false,
  labelClassName = 'text-[#0369A1] dark:text-sky-400',
}) => {
  const { tx } = useAppSettings();
  const iconSize = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const titleText = tx('حساب موثق بالشارة الزرقاء', 'Compte vérifié (badge bleu)');

  return (
    <span
      title={titleText}
      aria-label={titleText}
      className="inline-flex items-center gap-1 text-[#1D9BF0] shrink-0"
    >
      <BadgeCheck className={`${iconSize} fill-[#1D9BF0] text-white shrink-0`} />
      {withLabel && (
        <span className={`text-[11px] font-bold ${labelClassName}`}>
          {tx('موثق', 'Vérifié')}
        </span>
      )}
    </span>
  );
};
