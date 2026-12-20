import { sha256BytesHex } from '@riverscrap/shared';

export interface WebOptimizedImage {
  blob: Blob;
  mimeType: string;
  extension: string;
  width?: number;
  height?: number;
  hash: string;
}

const MAX_DIM = 2000;

/**
 * 클립보드나 파일에서 받은 이미지를 브라우저 Canvas에서 긴 변 최대 2000px의 WebP로 최적화합니다.
 */
export async function optimizeBrowserImage(
  rawBlob: Blob,
  quality = 0.88,
): Promise<WebOptimizedImage> {
  try {
    const url = URL.createObjectURL(rawBlob);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('이미지를 읽지 못했습니다.'));
        img.src = url;
      });

      let targetW = img.naturalWidth;
      let targetH = img.naturalHeight;
      if (targetW > MAX_DIM || targetH > MAX_DIM) {
        const ratio = Math.min(MAX_DIM / targetW, MAX_DIM / targetH);
        targetW = Math.max(1, Math.round(targetW * ratio));
        targetH = Math.max(1, Math.round(targetH * ratio));
      }

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, targetW);
      canvas.height = Math.max(1, targetH);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');

      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const webpBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/webp', quality),
      );
      if (!webpBlob) throw new Error('WebP 인코딩 실패');

      const buf = await webpBlob.arrayBuffer();
      return {
        blob: webpBlob,
        mimeType: 'image/webp',
        extension: 'webp',
        width: targetW,
        height: targetH,
        hash: await sha256BytesHex(buf, 32),
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    const buf = await rawBlob.arrayBuffer();
    const mime = rawBlob.type || 'image/png';
    const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
    return {
      blob: rawBlob,
      mimeType: mime,
      extension: ext,
      hash: await sha256BytesHex(buf, 32),
    };
  }
}
