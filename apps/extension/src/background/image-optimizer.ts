import { sha256BytesHex } from '@riverscrap/shared';

export interface OptimizedImageResult {
  blob: Blob;
  mimeType: string;
  extension: string;
  width?: number;
  height?: number;
  hash: string;
}

const MAX_IMAGE_DIM = 2000;

/**
 * 외부 이미지 URL(페이스북 로그인 세션 포함) 또는 캡처 data URL을 받아
 * 긴 변 최대 2000px의 최적화된 WebP Blob으로 변환하고 SHA-256 해시를 계산합니다.
 */
export async function fetchAndOptimizeImage(
  src: string,
  options: { highQuality?: boolean } = {},
): Promise<OptimizedImageResult> {
  const res = await fetch(src, {
    credentials: src.startsWith('data:') ? 'omit' : 'include',
  });
  if (!res.ok) {
    throw new Error(`이미지 다운로드 실패 (HTTP ${res.status})`);
  }

  const rawBlob = await res.blob();
  const quality = options.highQuality ? 0.92 : 0.85;

  // 이미 영역 캡처에서 최적화된 WebP data URL인 경우 바로 해시만 계산
  if (src.startsWith('data:image/webp')) {
    const buf = await rawBlob.arrayBuffer();
    return {
      blob: rawBlob,
      mimeType: 'image/webp',
      extension: 'webp',
      hash: await sha256BytesHex(buf, 32),
    };
  }

  try {
    const bitmap = await createImageBitmap(rawBlob);
    let targetW = bitmap.width;
    let targetH = bitmap.height;

    if (targetW > MAX_IMAGE_DIM || targetH > MAX_IMAGE_DIM) {
      const ratio = Math.min(MAX_IMAGE_DIM / targetW, MAX_IMAGE_DIM / targetH);
      targetW = Math.max(1, Math.round(targetW * ratio));
      targetH = Math.max(1, Math.round(targetH * ratio));
    }

    const canvas = new OffscreenCanvas(targetW, targetH);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      throw new Error('OffscreenCanvas 2D context unavailable');
    }

    ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    bitmap.close();

    const webpBlob = await canvas.convertToBlob({ type: 'image/webp', quality });
    const buf = await webpBlob.arrayBuffer();

    return {
      blob: webpBlob,
      mimeType: 'image/webp',
      extension: 'webp',
      width: targetW,
      height: targetH,
      hash: await sha256BytesHex(buf, 32),
    };
  } catch {
    // 디코딩 불가 포맷은 원본 그대로 안전 보존
    const buf = await rawBlob.arrayBuffer();
    const mime = rawBlob.type || 'image/jpeg';
    const ext = mime.includes('png') ? 'png' : mime.includes('gif') ? 'gif' : 'jpg';
    return {
      blob: rawBlob,
      mimeType: mime,
      extension: ext,
      hash: await sha256BytesHex(buf, 32),
    };
  }
}
