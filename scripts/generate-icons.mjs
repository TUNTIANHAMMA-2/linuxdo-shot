/**
 * Zero-dependency PNG icon generator for LINUX DO Shot.
 * Renders the iconic LINUX DO circular tri-band emblem:
 *   - Top band (0% - 27%):    #1C1C1E
 *   - Middle band (27% - 73%): #F0F0F0
 *   - Bottom band (73% - 100%): #FFB003
 *   - Crisp white inner rim + subtle #E2E2E2 outer ring
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ICONS_DIR = path.resolve(__dirname, '../src/icons');
fs.mkdirSync(ICONS_DIR, { recursive: true });

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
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

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = size <= 32 ? 4 : 3; // Supersampling for crisp anti-aliased bands & circle edge

  const outerR = 0.96;
  const ringInnerR = 0.91;
  const discR = 0.85;
  const topCut = -discR * 0.46;    // ~27% from top of inner disc
  const botCut = discR * 0.46;     // ~73% from top of inner disc

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let accR = 0, accG = 0, accB = 0, accA = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const nx = ((x + (sx + 0.5) / samples) / size) * 2 - 1;
          const ny = ((y + (sy + 0.5) / samples) / size) * 2 - 1;
          const dist = Math.hypot(nx, ny);

          if (dist > outerR) continue;

          let r, g, b;
          if (dist > ringInnerR) {
            // Subtle outer hairline border (#E2E2E2)
            r = 226; g = 226; b = 226;
          } else if (dist > discR) {
            // Crisp white inner rim (#FFFFFF)
            r = 255; g = 255; b = 255;
          } else if (ny < topCut) {
            // Top charcoal cap (#1C1C1E)
            r = 28; g = 28; b = 30;
          } else if (ny > botCut) {
            // Bottom amber cap (#FFB003)
            r = 255; g = 176; b = 3;
          } else {
            // Middle light band (#F0F0F0)
            r = 240; g = 240; b = 240;
          }

          accR += r;
          accG += g;
          accB += b;
          accA += 1;
        }
      }

      const n = samples * samples;
      const idx = (y * size + x) * 4;
      if (accA > 0) {
        rgba[idx] = Math.round(clamp(accR / accA, 0, 255));
        rgba[idx + 1] = Math.round(clamp(accG / accA, 0, 255));
        rgba[idx + 2] = Math.round(clamp(accB / accA, 0, 255));
        rgba[idx + 3] = Math.round(clamp((accA / n) * 255, 0, 255));
      }
    }
  }

  return encodePNG(size, size, rgba);
}

for (const size of [16, 32, 48, 128]) {
  fs.writeFileSync(path.join(ICONS_DIR, `icon${size}.png`), renderIcon(size));
}

console.log('Generated LINUX DO tri-band icons: 16, 32, 48, 128 in src/icons/');
