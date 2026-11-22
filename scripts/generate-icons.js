import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

function createSolidPNG(width, height, r, g, b, a = 255) {
  const bytesPerPixel = 4;
  const rawData = Buffer.alloc(height * (1 + width * bytesPerPixel));
  let offset = 0;

  for (let y = 0; y < height; y++) {
    rawData[offset++] = 0; // Filter type 0: None
    for (let x = 0; x < width; x++) {
      // Create a nice styled shield shape mathematically
      const cx = width / 2;
      const cy = height / 2;
      const dx = Math.abs(x - cx);
      const dy = y - cy;
      const distFromCenter = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);

      // Cyber shield aesthetic
      let pr = 7, pg = 11, pb = 20; // dark navy background (#070b14)

      // Outer cyan border ring
      if (Math.abs(distFromCenter - width * 0.42) < 2) {
        pr = 14; pg = 165; pb = 233; // #0ea5e9
      }
      // Inner shield region
      const inShield = y >= height * 0.2 && y <= height * 0.8 &&
        dx <= (width * 0.3) * (y < height * 0.55 ? 1 : Math.max(0, 1 - ((y - height * 0.55) / (height * 0.25))));
      
      if (inShield) {
        pr = 15; pg = 23; pb = 42; // #0f172a
        // Shield border
        const onBorder = dx >= (width * 0.28) * (y < height * 0.55 ? 1 : Math.max(0, 1 - ((y - height * 0.55) / (height * 0.25)))) ||
          y <= height * 0.21 || (y >= height * 0.78);
        if (onBorder) {
          pr = 6; pg = 182; pb = 212; // #06b6d4 cyan
        } else if (Math.abs(x - cx) < width * 0.08 && Math.abs(y - cy) < height * 0.12) {
          // Central core key
          pr = 56; pg = 189; pb = 248; // #38bdf8
        }
      }

      rawData[offset++] = pr;
      rawData[offset++] = pg;
      rawData[offset++] = pb;
      rawData[offset++] = a;
    }
  }

  const compressed = zlib.deflateSync(rawData);

  function crc32(buf) {
    let crc = 0 ^ (-1);
    for (let i = 0; i < buf.length; i++) {
      crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
    }
    return (crc ^ (-1)) >>> 0;
  }

  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }

  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type);
    const crcBuf = Buffer.alloc(4);
    const combined = Buffer.concat([typeBuf, data]);
    crcBuf.writeUInt32BE(crc32(combined), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }

  const header = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const ihdrChunk = chunk('IHDR', ihdr);
  const idatChunk = chunk('IDAT', compressed);
  const iendChunk = chunk('IEND', Buffer.alloc(0));

  return Buffer.concat([header, ihdrChunk, idatChunk, iendChunk]);
}

const publicDir = path.resolve('public');
if (!fs.existsSync(publicDir)) {
  fs.mkdirSync(publicDir, { recursive: true });
}

fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), createSolidPNG(192, 192));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), createSolidPNG(512, 512));
fs.writeFileSync(path.join(publicDir, 'pwa-maskable-512x512.png'), createSolidPNG(512, 512));
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), createSolidPNG(180, 180));
console.log('Successfully generated all PWA PNG icons!');
