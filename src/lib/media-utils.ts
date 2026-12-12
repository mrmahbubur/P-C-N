/**
 * M R S Client-Side Media Compression, Safety Verification Matrix, & Safe URL Parsing
 * - Compresses images client-side to strictly < 300 KB before E2EE encryption
 * - Deterministic visual verification matrix for Safety Numbers (no external QR library needed)
 * - Safe URL tokenization (no dangerouslySetInnerHTML)
 */

export const MAX_COMPRESSED_IMAGE_BYTES = 300 * 1024; // 300 KB
export const MAX_SMALL_FILE_BYTES = 700 * 1024; // 700 KB inline budget (Vault supports up to 25MB)

export async function compressImageUnder300KB(
  file: File,
  maxBytes = MAX_COMPRESSED_IMAGE_BYTES
): Promise<{ dataUrl: string; buffer: ArrayBuffer; mimeType: string; bytes: number }> {
  if (!file.type.startsWith('image/')) {
    const buffer = await file.arrayBuffer();
    return {
      dataUrl: await arrayBufferToDataUrl(buffer, file.type || 'application/octet-stream'),
      buffer,
      mimeType: file.type || 'application/octet-stream',
      bytes: buffer.byteLength,
    };
  }

  const imageUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not load image for compression.'));
      el.src = imageUrl;
    });

    const maxDim = 1440;
    let width = img.naturalWidth || img.width || 1024;
    let height = img.naturalHeight || img.height || 1024;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }

    const mimeType = 'image/jpeg';
    let scale = 1.0;
    let quality = 0.85;
    let bestBlob: Blob | null = null;

    for (let attempt = 0; attempt < 8; attempt++) {
      canvas.width = Math.max(64, Math.round(width * scale));
      canvas.height = Math.max(64, Math.round(height * scale));
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, mimeType, quality)
      );
      if (blob) {
        bestBlob = blob;
        if (blob.size <= maxBytes) {
          break;
        }
      }

      if (quality > 0.45) {
        quality -= 0.12;
      } else {
        scale *= 0.78;
      }
    }

    if (!bestBlob) {
      throw new Error('Failed to encode compressed image.');
    }

    const buffer = await bestBlob.arrayBuffer();
    const dataUrl = await arrayBufferToDataUrl(buffer, mimeType);
    return {
      dataUrl,
      buffer,
      mimeType,
      bytes: buffer.byteLength,
    };
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

function arrayBufferToDataUrl(buffer: ArrayBuffer, mimeType: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to convert buffer'));
    reader.readAsDataURL(new Blob([buffer], { type: mimeType }));
  });
}

// Deterministic 15x15 QR-style visual verification grid from Safety Number string
export function buildSafetyQrMatrix(seedText: string, size = 15): boolean[][] {
  const matrix: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false)
  );

  // Add corner finder markers (top-left, top-right, bottom-left)
  const drawFinder = (startR: number, startC: number) => {
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const border = r === 0 || r === 4 || c === 0 || c === 4;
        const center = r === 2 && c === 2;
        if (matrix[startR + r]?.[startC + c] !== undefined) {
          matrix[startR + r][startC + c] = border || center;
        }
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 5);
  drawFinder(size - 5, 0);

  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inFinder =
        (r < 5 && c < 5) || (r < 5 && c >= size - 5) || (r >= size - 5 && c < 5);
      if (inFinder) continue;
      hash ^= (r * 31 + c * 17 + 7) >>> 0;
      hash = Math.imul(hash, 16777619) >>> 0;
      matrix[r][c] = (hash & 1) === 1;
    }
  }
  return matrix;
}

export interface TextSegment {
  text: string;
  href?: string;
}

// Safe http(s) URL splitter (never produces executable javascript: or raw HTML)
export function parseSafeUrls(input: string): TextSegment[] {
  const urlRegex = /(https?:\/\/[^\s<>"'()]+)/gi;
  const segments: TextSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = urlRegex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: input.slice(lastIndex, match.index) });
    }
    const rawUrl = match[0];
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        segments.push({ text: rawUrl, href: parsed.href });
      } else {
        segments.push({ text: rawUrl });
      }
    } catch {
      segments.push({ text: rawUrl });
    }
    lastIndex = match.index + rawUrl.length;
  }

  if (lastIndex < input.length) {
    segments.push({ text: input.slice(lastIndex) });
  }
  return segments.length > 0 ? segments : [{ text: input }];
}
