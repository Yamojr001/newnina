import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

function createSimplePngBuffer(width, height) {
  // PNG signature
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR chunk
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // Bit depth: 8
  ihdr[9] = 6; // Color type: RGBA (6)
  ihdr[10] = 0; // Compression method
  ihdr[11] = 0; // Filter method
  ihdr[12] = 0; // Interlace method

  function makeChunk(type, data) {
    const len = data.length;
    const buf = Buffer.alloc(8 + len + 4);
    buf.writeUInt32BE(len, 0);
    buf.write(type, 4);
    data.copy(buf, 8);
    // CRC calculation
    let crc = 0xffffffff;
    const typeAndData = Buffer.concat([Buffer.from(type), data]);
    for (let i = 0; i < typeAndData.length; i++) {
      crc ^= typeAndData[i];
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    crc = (crc ^ 0xffffffff) >>> 0;
    buf.writeUInt32BE(crc, 8 + len);
    return buf;
  }

  // Create raw RGBA image data
  const rowSize = 1 + width * 4;
  const rawData = Buffer.alloc(height * rowSize);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowSize;
    rawData[rowOffset] = 0; // Filter byte 0 (None)

    for (let x = 0; x < width; x++) {
      const pixelOffset = rowOffset + 1 + x * 4;
      
      const isMargin = x < width * 0.08 || x > width * 0.92 || y < height * 0.08 || y > height * 0.92;
      const isAccent = (x > width * 0.42 && x < width * 0.58 && y > height * 0.25 && y < height * 0.75) ||
                       (y > height * 0.42 && y < height * 0.58 && x > width * 0.25 && x < width * 0.75);

      if (isMargin) {
        rawData[pixelOffset] = 9;     // R
        rawData[pixelOffset + 1] = 20; // G
        rawData[pixelOffset + 2] = 38; // B
        rawData[pixelOffset + 3] = 255;// A
      } else if (isAccent) {
        rawData[pixelOffset] = 56;    // R (#38)
        rawData[pixelOffset + 1] = 189;// G (#bd)
        rawData[pixelOffset + 2] = 248;// B (#f8)
        rawData[pixelOffset + 3] = 255;// A
      } else {
        rawData[pixelOffset] = 15;    // R
        rawData[pixelOffset + 1] = 30; // G
        rawData[pixelOffset + 2] = 55; // B
        rawData[pixelOffset + 3] = 255;// A
      }
    }
  }

  const compressedData = zlib.deflateSync(rawData);
  const ihdrChunk = makeChunk('IHDR', ihdr);
  const idatChunk = makeChunk('IDAT', compressedData);
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([sig, ihdrChunk, idatChunk, iendChunk]);
}

function main() {
  const publicDir = path.resolve('public');
  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }

  const p192 = createSimplePngBuffer(192, 192);
  fs.writeFileSync(path.join(publicDir, 'icon-192.png'), p192);

  const p512 = createSimplePngBuffer(512, 512);
  fs.writeFileSync(path.join(publicDir, 'icon-512.png'), p512);

  console.log('Successfully generated PWA icons icon-192.png and icon-512.png');
}

main();
