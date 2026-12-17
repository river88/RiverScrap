import { deflateSync } from 'node:zlib';

/**
 * 외부 네이티브 의존성 없이 순수 Node.js(zlib)로 RiverScrap 북마크 PNG 아이콘을 생성합니다.
 */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

export function generateIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const radius = size * 0.22;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter: None

    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;

      // 둥근 사각형 마스크
      const cx = Math.max(radius, Math.min(size - 1 - radius, x));
      const cy = Math.max(radius, Math.min(size - 1 - radius, y));
      const dist = Math.hypot(x - cx, y - cy);
      if (dist > radius + 0.5) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      // 배경 그라데이션 (#0ea5e9 -> #1d4ed8)
      const t = (x + y) / (size * 2);
      let r = Math.round(14 + (29 - 14) * t);
      let g = Math.round(165 + (78 - 165) * t);
      let b = Math.round(233 + (216 - 233) * t);

      // 중앙 흰색 북마크 리본 도형
      const nx = x / size;
      const ny = y / size;
      const inBookmarkX = nx >= 0.3 && nx <= 0.7;
      const inBookmarkTop = ny >= 0.22 && ny <= 0.78;
      const notchHeight = 0.14 * (1 - Math.abs(nx - 0.5) / 0.2);
      const inBookmark = inBookmarkX && inBookmarkTop && ny <= 0.78 - notchHeight;

      if (inBookmark) {
        r = 255;
        g = 255;
        b = 255;
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = deflateSync(raw);

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}
