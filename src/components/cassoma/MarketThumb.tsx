import React, { useState } from 'react';
import { BarChart3, Bitcoin } from 'lucide-react';
import { cn } from '../../domain/marketViewHelpers';

export const MarketThumb: React.FC<{
  src?: string;
  alt?: string;
  className?: string;
  isCrypto?: boolean;
  fallbackLabel?: string;
}> = ({
  src,
  alt = '',
  className = 'w-9 h-9 rounded-lg',
  isCrypto = false,
  fallbackLabel,
}) => {
  const [failed, setFailed] = useState(false);

  if (isCrypto) {
    return (
      <div
        className={cn(
          'bg-market-card-lighter border border-market-border flex items-center justify-center shrink-0',
          className
        )}
      >
        <Bitcoin className="w-5 h-5 text-[#F7931A]" />
      </div>
    );
  }

  if (!src || failed) {
    if (fallbackLabel) {
      const initials = fallbackLabel
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('');
      if (initials) {
        return (
          <div
            className={cn(
              'bg-market-card-lighter border border-market-border flex items-center justify-center shrink-0 text-[#9aa8b8] font-bold text-xs',
              className
            )}
          >
            {initials}
          </div>
        );
      }
    }
    return (
      <div
        className={cn(
          'bg-market-card-lighter border border-market-border flex items-center justify-center shrink-0 text-market-text-muted',
          className
        )}
      >
        <BarChart3 className="w-4 h-4" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className={cn('object-cover border border-market-border shrink-0', className)}
      referrerPolicy="no-referrer"
    />
  );
};
