import { useEffect, useState } from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import type { ImageAttachment } from '@shared/types';
import { formatBytes } from '@shared/utils';
import { getAttachmentSrc } from '@renderer/lib/media';

interface ImageLightboxProps {
  image: ImageAttachment | null;
  onClose: () => void;
}

export function ImageLightbox({ image, onClose }: ImageLightboxProps) {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    setZoom(1);
  }, [image?.id]);

  useEffect(() => {
    if (!image) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [image, onClose]);

  if (!image) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/85 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between border-b border-white/10 px-5 py-3 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 text-[13px]">
          <span className="font-medium">{image.name}</span>
          {image.width && image.height && (
            <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] text-white/75">
              {image.width} × {image.height}
            </span>
          )}
          <span className="text-[12px] text-white/60">{formatBytes(image.size)}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
            className="rounded-md bg-white/10 p-1.5 hover:bg-white/20"
            title="缩小"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="w-12 text-center font-mono text-[12px]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
            className="rounded-md bg-white/10 p-1.5 hover:bg-white/20"
            title="放大"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="ml-2 rounded-md bg-white/10 p-1.5 hover:bg-white/20"
            title="关闭 (Esc)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center overflow-auto p-6">
        <img
          src={getAttachmentSrc(image)}
          alt={image.name}
          onClick={(e) => e.stopPropagation()}
          style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
          className="max-h-full max-w-full rounded-lg shadow-2xl transition-transform duration-150"
        />
      </div>
    </div>
  );
}
