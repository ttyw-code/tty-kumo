import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

/**
 * 由 favicon.svg 生成全部平台图标（ICO / ICNS / PNG）。
 * 依赖 @resvg/resvg-js（装在隔离 node workspace，通过 NODE_PATH 提供）。
 * 用法：NODE_PATH=<workspace>/node_modules node build/icons/generate.mjs
 *
 * 注意：ICO 必须写成 BMP DIB 编码，不能用 PNG 条目。electron-builder 用
 * rcedit 改 exe 图标时只是把 ICO 条目原样塞进 RT_ICON，而 Windows 的
 * RT_ICON 只认 BMP DIB（BITMAPINFOHEADER + XOR + AND mask）；PNG 条目
 * 会导致 exe 显示不出新图标。
 */
const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { Resvg } = require('@resvg/resvg-js');

const svg = readFileSync(join(here, 'favicon.svg'));

function renderPng(size) {
  return new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
}

/** 把 RGBA 像素编码成 BMP DIB（ICO 的 RT_ICON 条目格式） */
function rgbaToDib(rgba, size) {
  const rowBytes = size * 4;
  const xorBytes = rowBytes * size;
  const andRowBytes = Math.ceil(size / 32) * 4; // 1bpp，每行 4 字节对齐
  const andBytes = andRowBytes * size;
  const dib = Buffer.alloc(40 + xorBytes + andBytes);

  // BITMAPINFOHEADER
  dib.writeUInt32LE(40, 0); // biSize
  dib.writeInt32LE(size, 4); // biWidth
  dib.writeInt32LE(size * 2, 8); // biHeight = XOR + AND
  dib.writeUInt16LE(1, 12); // biPlanes
  dib.writeUInt16LE(32, 14); // biBitCount
  dib.writeUInt32LE(0, 16); // biCompression = BI_RGB
  dib.writeUInt32LE(xorBytes + andBytes, 20); // biSizeImage
  dib.writeInt32LE(0, 24); // biXPelsPerMeter
  dib.writeInt32LE(0, 28); // biYPelsPerMeter
  dib.writeUInt32LE(0, 32); // biClrUsed
  dib.writeUInt32LE(0, 36); // biClrImportant

  // XOR mask：自下而上、BGRA 顺序
  for (let y = 0; y < size; y++) {
    const srcRow = (size - 1 - y) * rowBytes;
    const dstRow = 40 + y * rowBytes;
    for (let x = 0; x < size; x++) {
      const s = srcRow + x * 4;
      const d = dstRow + x * 4;
      dib[d] = rgba[s + 2];     // B
      dib[d + 1] = rgba[s + 1]; // G
      dib[d + 2] = rgba[s];     // R
      dib[d + 3] = rgba[s + 3]; // A
    }
  }
  // AND mask 全 0：透明度已由 XOR 的 alpha 表达
  return dib;
}

/** ICO：BMP DIB 条目，按尺寸从小到大排列 */
function buildIco(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6 + count * 16);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = icon
  header.writeUInt16LE(count, 4);

  let offset = header.length;
  entries.forEach(({ size, dib }, i) => {
    const e = 6 + i * 16;
    header.writeUInt8(size >= 256 ? 0 : size, e); // width, 0 = 256
    header.writeUInt8(size >= 256 ? 0 : size, e + 1); // height
    header.writeUInt8(0, e + 2); // color count
    header.writeUInt8(0, e + 3); // reserved
    header.writeUInt16LE(1, e + 4); // color planes
    header.writeUInt16LE(32, e + 6); // bits per pixel
    header.writeUInt32LE(dib.length, e + 8); // bytes in resource
    header.writeUInt32LE(offset, e + 12); // image offset
    offset += dib.length;
  });
  return Buffer.concat([header, ...entries.map((e) => e.dib)]);
}

/** ICNS：Apple 图标容器，每个条目是 type(4) + length(4 BE) + PNG */
function buildIcns(entries) {
  const chunks = entries.map(({ type, png }) => {
    const head = Buffer.alloc(8);
    head.write(type, 0, 4, 'ascii');
    head.writeUInt32BE(8 + png.length, 4);
    return Buffer.concat([head, png]);
  });
  const total = 8 + chunks.reduce((n, c) => n + c.length, 0);
  const head = Buffer.alloc(8);
  head.write('icns', 0, 4, 'ascii');
  head.writeUInt32BE(total, 4);
  return Buffer.concat([head, ...chunks]);
}

// PNG：Linux 用，保持与原文件一致的 2048×2048
const png2048 = renderPng(2048);
writeFileSync(join(here, 'brain.png'), png2048);
writeFileSync(join(here, 'brain_backup.png'), png2048);

// ICO：Windows 窗口 + 托盘，多尺寸 BMP DIB
const icoSizes = [16, 32, 48, 64, 128, 256];
const ico = buildIco(
  icoSizes.map((size) => {
    const rendered = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render();
    return { size, dib: rgbaToDib(rendered.pixels, size) };
  }),
);
writeFileSync(join(here, 'brain.ico'), ico);

// ICNS：macOS 全套（PNG 编码条目）
const icnsMap = [
  ['ic11', 32],  // 16@2x
  ['ic12', 64],  // 32@2x
  ['ic07', 128], // 128
  ['ic13', 256], // 128@2x
  ['ic08', 256], // 256
  ['ic14', 512], // 256@2x
  ['ic09', 512], // 512
  ['ic10', 1024],// 512@2x
];
const icns = buildIcns(icnsMap.map(([type, size]) => ({ type, png: renderPng(size) })));
writeFileSync(join(here, 'brain.icns'), icns);

console.log('generated: brain.ico (BMP DIB), brain.icns, brain.png, brain_backup.png');
