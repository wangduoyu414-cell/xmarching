import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { posterText } from './share-poster';
export async function comparisonPdf(title: string, lines: string[]) {
  const wrapped = lines.flatMap((line) => {
    const chars = Array.from(line.replace(/[\x00-\x1f\x7f]/g, ' '));
    return Array.from({ length: Math.max(1, Math.ceil(chars.length / 44)) }, (_, i) =>
      chars.slice(i * 44, (i + 1) * 44).join(''),
    );
  });
  const pdf = await PDFDocument.create();
  for (let offset = 0; offset < Math.max(1, wrapped.length); offset += 32) {
    const page = pdf.addPage([595.28, 841.89]);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754"><rect width="1240" height="1754" fill="white"/><g font-family="Noto Sans CJK SC, Hiragino Sans GB, sans-serif" fill="#17384c"><text x="80" y="100" font-size="32">${posterText(title)}</text>${wrapped
      .slice(offset, offset + 32)
      .map(
        (line, i) => `<text x="80" y="${170 + i * 45}" font-size="24">${posterText(line)}</text>`,
      )
      .join(
        '',
      )}<text x="80" y="1680" font-size="20">XMARCHING · ${offset / 32 + 1} / ${Math.max(1, Math.ceil(wrapped.length / 32))}</text></g></svg>`;
    const png = await pdf.embedPng(await sharp(Buffer.from(svg)).png().toBuffer());
    page.drawImage(png, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
  }
  return Buffer.from(await pdf.save());
}
