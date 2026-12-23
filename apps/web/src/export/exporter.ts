import { toBlob, toCanvas } from 'html-to-image';
import { jsPDF } from 'jspdf';
import type { ScrapItem } from '@riverscrap/shared';

export interface ExportOptions {
  includeMemo: boolean;
  includeSourceUrl: boolean;
}

export function formatScrapAsText(scrap: ScrapItem, options: ExportOptions): string {
  const parts: string[] = [];

  if (scrap.title.trim()) {
    parts.push(scrap.title.trim());
  }

  if (scrap.content.trim()) {
    parts.push(scrap.content.trim());
  }

  if (options.includeMemo && scrap.memo.trim()) {
    parts.push(`[메모]\n${scrap.memo.trim()}`);
  }

  if (options.includeSourceUrl && scrap.sourceUrl.trim()) {
    parts.push(`출처: ${scrap.sourceUrl.trim()}`);
  }

  return parts.join('\n\n');
}

function sanitizeExportFilename(title: string, ext: 'png' | 'pdf' | 'txt' | 'md'): string {
  const clean = title
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `${clean || 'RiverScrap_export'}.${ext}`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function shareOrDownloadFile(file: File): Promise<'shared' | 'downloaded'> {
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    await navigator.share({
      title: file.name,
      files: [file],
    });
    return 'shared';
  }

  triggerBlobDownload(file, file.name);
  return 'downloaded';
}

export async function exportScrapText(
  scrap: ScrapItem,
  options: ExportOptions,
  mode: 'copy' | 'share',
): Promise<'copied' | 'shared'> {
  const text = formatScrapAsText(scrap, options);

  if (mode === 'share' && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    await navigator.share({
      title: scrap.title || 'RiverScrap',
      text,
    });
    return 'shared';
  }

  await navigator.clipboard.writeText(text);
  return 'copied';
}

export function exportScrapAsTextFile(
  scrap: ScrapItem,
  options: ExportOptions,
  format: 'txt' | 'md',
): void {
  let content: string;
  if (format === 'md') {
    const parts: string[] = [];
    if (scrap.title.trim()) parts.push(`# ${scrap.title.trim()}`);
    const metaLine = [
      scrap.createdAt.slice(0, 10),
      scrap.author ? scrap.author : '',
      scrap.tags.length > 0 ? scrap.tags.map((t) => `#${t}`).join(' ') : '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (metaLine) parts.push(`> ${metaLine}`);
    if (scrap.content.trim()) parts.push(scrap.content.trim());
    if (options.includeMemo && scrap.memo.trim()) {
      parts.push(`## 메모\n\n${scrap.memo.trim()}`);
    }
    if (options.includeSourceUrl && scrap.sourceUrl.trim()) {
      parts.push(`---\n출처: ${scrap.sourceUrl.trim()}`);
    }
    content = `${parts.join('\n\n')}\n`;
  } else {
    content = `${formatScrapAsText(scrap, options)}\n`;
  }

  const mime = format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';
  const blob = new Blob([content], { type: mime });
  const filename = sanitizeExportFilename(scrap.title, format);
  triggerBlobDownload(blob, filename);
}

// iOS Safari 단일 캔버스 면적 상한(약 1,670만 px) 초과로 인한 빈 이미지/크래시 방지
const MAX_EXPORT_CANVAS_AREA = 12_000_000;
const MAX_EXPORT_CANVAS_DIM = 14_000;

function computeSafeExportPixelRatio(element: HTMLElement, preferredRatio = 2): number {
  const width = Math.max(1, element.scrollWidth || element.clientWidth || 640);
  const height = Math.max(1, element.scrollHeight || element.clientHeight || 640);
  const maxByArea = Math.sqrt(MAX_EXPORT_CANVAS_AREA / (width * height));
  const maxByDim = MAX_EXPORT_CANVAS_DIM / Math.max(width, height);
  const clamped = Math.max(0.75, Math.min(preferredRatio, maxByArea, maxByDim));
  return Math.round(clamped * 100) / 100;
}

export async function exportElementAsPng(
  element: HTMLElement,
  title: string,
  mode: 'download' | 'share' | 'copy',
): Promise<'downloaded' | 'shared' | 'copied'> {
  const pixelRatio = computeSafeExportPixelRatio(element, 2);
  const blob = await toBlob(element, {
    pixelRatio,
    backgroundColor: '#ffffff',
    cacheBust: false,
  });

  if (!blob) {
    throw new Error('이미지 변환에 실패했습니다.');
  }

  const filename = sanitizeExportFilename(title, 'png');

  if (mode === 'copy') {
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
      triggerBlobDownload(blob, filename);
      return 'downloaded';
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return 'copied';
  }

  if (mode === 'share') {
    const file = new File([blob], filename, { type: 'image/png' });
    return shareOrDownloadFile(file);
  }

  triggerBlobDownload(blob, filename);
  return 'downloaded';
}

/**
 * 공유용 카드 DOM을 고해상도 캔버스로 렌더링한 뒤 A4 페이지 단위로 분할해 PDF를 생성합니다.
 * 별도 한글 폰트 파일 없이도 한글과 첨부 이미지가 깨짐 없이 그대로 출력됩니다.
 */
export async function exportElementAsPdf(
  element: HTMLElement,
  title: string,
  mode: 'download' | 'share',
): Promise<'downloaded' | 'shared'> {
  const pixelRatio = computeSafeExportPixelRatio(element, 2);
  const canvas = await toCanvas(element, {
    pixelRatio,
    backgroundColor: '#ffffff',
    cacheBust: false,
  });

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidthMm = 210;
  const pageHeightMm = 297;
  const marginMm = 12;
  const usableWidthMm = pageWidthMm - marginMm * 2;
  const usableHeightMm = pageHeightMm - marginMm * 2;

  // 1페이지 높이에 해당하는 원본 캔버스 픽셀 계산
  const pxPerMm = canvas.width / usableWidthMm;
  const pageHeightPx = Math.floor(usableHeightMm * pxPerMm);

  let offsetY = 0;
  let pageIndex = 0;

  while (offsetY < canvas.height) {
    const sliceHeightPx = Math.min(pageHeightPx, canvas.height - offsetY);
    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = canvas.width;
    pageCanvas.height = sliceHeightPx;

    const ctx = pageCanvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context 생성에 실패했습니다.');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
    ctx.drawImage(
      canvas,
      0,
      offsetY,
      canvas.width,
      sliceHeightPx,
      0,
      0,
      canvas.width,
      sliceHeightPx,
    );

    if (pageIndex > 0) {
      pdf.addPage();
    }

    const sliceHeightMm = sliceHeightPx / pxPerMm;
    const imgData = pageCanvas.toDataURL('image/jpeg', 0.92);
    pdf.addImage(imgData, 'JPEG', marginMm, marginMm, usableWidthMm, sliceHeightMm, undefined, 'FAST');

    offsetY += sliceHeightPx;
    pageIndex += 1;
  }

  const filename = sanitizeExportFilename(title, 'pdf');
  const pdfBlob = pdf.output('blob');

  if (mode === 'share') {
    const file = new File([pdfBlob], filename, { type: 'application/pdf' });
    return shareOrDownloadFile(file);
  }

  triggerBlobDownload(pdfBlob, filename);
  return 'downloaded';
}
