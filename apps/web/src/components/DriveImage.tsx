import { ImageOff } from 'lucide-react';
import { useDriveImage } from '../hooks/useDriveImage';

interface DriveImageProps {
  driveFileId: string;
  alt: string;
  isDemo: boolean;
  className?: string;
  onClick?: () => void;
}

export function DriveImage({ driveFileId, alt, isDemo, className = '', onClick }: DriveImageProps) {
  const { url, loading, error } = useDriveImage(driveFileId, isDemo);

  if (loading) {
    return (
      <div
        className={`animate-pulse bg-slate-800/80 flex items-center justify-center text-slate-500 text-xs ${className}`}
      >
        이미지 불러오는 중...
      </div>
    );
  }

  if (error || !url) {
    return (
      <div
        className={`bg-slate-800/70 flex flex-col items-center justify-center gap-1 text-slate-500 text-xs ${className}`}
      >
        <ImageOff className="w-5 h-5" />
        <span>이미지 로드 실패</span>
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      onClick={onClick}
      className={className}
    />
  );
}
