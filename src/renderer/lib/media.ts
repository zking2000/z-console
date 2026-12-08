import type { ImageAttachment } from '@shared/types';

export function getAttachmentSrc(attachment: ImageAttachment): string {
  return `zmedia://attachments/${encodeURIComponent(attachment.relativePath)}`;
}

/**
 * Reads a File/Blob from paste or drag-and-drop and optionally downscales
 * very large images while keeping error screenshot text crisp.
 */
export async function fileToImagePayload(
  file: File | Blob,
  opts: { name?: string; preserveOriginal: boolean },
): Promise<{ dataUrl: string; name: string; width?: number; height?: number }> {
  const name =
    opts.name ||
    (file instanceof File && file.name
      ? file.name
      : `pasted-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.png`);

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });

  // Measure dimensions (and optionally cap extreme resolutions if user disabled original res)
  try {
    const dims = await new Promise<{ width: number; height: number; img: HTMLImageElement }>(
      (resolve, reject) => {
        const img = new Image();
        img.onload = () =>
          resolve({ width: img.naturalWidth, height: img.naturalHeight, img });
        img.onerror = reject;
        img.src = rawDataUrl;
      },
    );

    const maxEdge = 2048;
    if (
      !opts.preserveOriginal &&
      (dims.width > maxEdge || dims.height > maxEdge)
    ) {
      const scale = maxEdge / Math.max(dims.width, dims.height);
      const targetW = Math.round(dims.width * scale);
      const targetH = Math.round(dims.height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(dims.img, 0, 0, targetW, targetH);
        const compressed = canvas.toDataURL('image/png');
        return {
          dataUrl: compressed,
          name,
          width: targetW,
          height: targetH,
        };
      }
    }

    return {
      dataUrl: rawDataUrl,
      name,
      width: dims.width,
      height: dims.height,
    };
  } catch {
    return { dataUrl: rawDataUrl, name };
  }
}
