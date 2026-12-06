const OPTIMIZABLE_HOSTS = new Set(['gsjjxdcbjrkpsjjootte.supabase.co']);

export function isOptimizableImageUrl(src?: string | null): boolean {
  if (typeof src !== 'string') return false;
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && OPTIMIZABLE_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

export async function optimizePhotoFile(
  file: File,
  options: { maxDimension?: number; quality?: number } = {}
): Promise<File> {
  const { maxDimension = 1280, quality = 0.82 } = options;
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return file;
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    return file;
  }
  // Skip tiny files that are already lightweight
  if (file.size <= 160 * 1024 && file.type === 'image/webp') {
    return file;
  }

  let objectUrl: string | null = null;
  try {
    let sourceWidth = 0;
    let sourceHeight = 0;
    let drawSource: CanvasImageSource;
    let bitmap: ImageBitmap | null = null;

    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      sourceWidth = bitmap.width;
      sourceHeight = bitmap.height;
      drawSource = bitmap;
    } else {
      objectUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new window.Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = objectUrl!;
      });
      sourceWidth = img.naturalWidth || img.width;
      sourceHeight = img.naturalHeight || img.height;
      drawSource = img;
    }

    if (!sourceWidth || !sourceHeight) {
      bitmap?.close?.();
      return file;
    }

    const scale = Math.min(1, maxDimension / Math.max(sourceWidth, sourceHeight));
    const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
    const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

    // If dimensions are already within limit and file size is modest, keep original
    if (scale === 1 && file.size <= 350 * 1024) {
      bitmap?.close?.();
      return file;
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap?.close?.();
      return file;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(drawSource, 0, 0, targetWidth, targetHeight);
    bitmap?.close?.();

    const targetMime = file.type === 'image/png' && scale === 1 ? 'image/webp' : 'image/webp';
    const blob = await new Promise<Blob | null>(resolve => {
      canvas.toBlob(result => resolve(result), targetMime, quality);
    });

    const finalBlob =
      blob ??
      (await new Promise<Blob | null>(resolve => {
        canvas.toBlob(result => resolve(result), 'image/jpeg', quality);
      }));

    if (!finalBlob || (scale === 1 && finalBlob.size >= file.size)) {
      return file;
    }

    const ext = finalBlob.type === 'image/webp' ? 'webp' : 'jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
    return new File([finalBlob], `${baseName}.${ext}`, {
      type: finalBlob.type || 'image/jpeg',
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}
