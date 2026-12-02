import React, { useState } from 'react';
import { Film, ImageOff } from 'lucide-react';
import { isVideoMediaUrl } from '../constants/marketplace';
import { useAppSettings } from '../contexts/AppSettingsContext';

interface AdMediaPreviewProps {
  mediaUrl?: string;
  mediaType?: 'image' | 'video';
  alt: string;
  categoryLabel?: string;
  variant?: 'card' | 'detail';
  className?: string;
}

export const AdMediaPreview: React.FC<AdMediaPreviewProps> = ({
  mediaUrl,
  mediaType,
  alt,
  categoryLabel = '',
  variant = 'card',
  className = 'w-full h-full object-cover',
}) => {
  const { tx } = useAppSettings();
  const [failed, setFailed] = useState(false);

  if (!mediaUrl || failed) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-slate-100 to-slate-200 dark:from-[#1E293B] dark:to-[#111827] flex flex-col items-center justify-center p-4 text-slate-500 dark:text-slate-400">
        <ImageOff className="w-8 h-8 mb-2 opacity-60" />
        {categoryLabel && (
          <span className="text-xs font-medium text-center">{categoryLabel}</span>
        )}
      </div>
    );
  }

  const isVideo = isVideoMediaUrl(mediaUrl, mediaType);

  if (isVideo) {
    if (variant === 'detail') {
      return (
        <video
          src={mediaUrl}
          controls
          playsInline
          preload="metadata"
          onError={() => setFailed(true)}
          className="w-full h-full object-contain bg-black"
        />
      );
    }

    return (
      <div className="relative w-full h-full bg-black">
        <video
          src={mediaUrl}
          muted
          playsInline
          loop
          autoPlay
          preload="metadata"
          onError={() => setFailed(true)}
          className={className}
        />
        <span className="absolute top-2.5 right-2.5 z-10 px-2 py-0.5 rounded-lg bg-[#0A2E6E]/85 text-[#FF9E44] text-[10px] font-bold flex items-center gap-1">
          <Film className="w-3 h-3" />
          <span>{tx('فيديو', 'Vidéo')}</span>
        </span>
      </div>
    );
  }

  return (
    <img
      src={mediaUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
