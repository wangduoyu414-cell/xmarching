import { PDFDocument, PDFName, StandardFonts, rgb } from 'pdf-lib';
import { BizException } from '../../common/errors/biz.exception';
import { sniffFile } from '../files/sniff';
export async function marketPdf(bytes: Uint8Array) {
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
    if (doc.getPageCount() < 1 || doc.getPageCount() > 300) throw Error('page limit');
    return doc;
  } catch {
    throw new BizException('FILE_TYPE_NOT_ALLOWED', 400, {
      reason: 'READABLE_PDF_REQUIRED_MAX_300_PAGES',
    });
  }
}
export async function watermarkMarketAsset(
  bytes: Buffer,
  mime: string,
  mark: { license: string; buyer: string; team: string; season: string },
) {
  const text = `XMARCHING ${mark.license} | BUYER ${mark.buyer} | TEAM ${mark.team} | SEASON ${mark.season}`;
  if (mime === 'application/pdf') {
    const source = await marketPdf(bytes),
      doc = await PDFDocument.create(),
      font = await doc.embedFont(StandardFonts.Helvetica);
    for (const page of await doc.copyPages(source, source.getPageIndices())) {
      page.node.delete(PDFName.of('AA'));
      page.node.delete(PDFName.of('Annots'));
      doc.addPage(page);
      const { width, height } = page.getSize(),
        size = Math.max(3, Math.min(8, (width - 24) / font.widthOfTextAtSize(text, 1)));
      // Keep the license footer outside the original score and its footnotes.
      page.setSize(width, height + 24);
      page.setCropBox(0, 0, width, height + 24);
      page.translateContent(0, 24);
      page.resetPosition();
      page.drawText(text, { x: 12, y: 6, size, font, color: rgb(0.3, 0.3, 0.3) });
      page.drawText(mark.license, {
        x: 12,
        y: height / 2,
        size: Math.min(18, (width - 24) / font.widthOfTextAtSize(mark.license, 1)),
        font,
        color: rgb(0.5, 0.5, 0.5),
        opacity: 0.25,
      });
    }
    doc.setSubject(text);
    doc.setKeywords([mark.license, mark.team, mark.season]);
    return Buffer.from(await doc.save());
  }
  if (mime === 'application/json') {
    try {
      const timeline: unknown = JSON.parse(bytes.toString('utf8'));
      if (!timeline || typeof timeline !== 'object' || Array.isArray(timeline))
        throw new Error('timeline object required');
      return Buffer.from(JSON.stringify({ ...timeline, xmarchingLicense: mark }));
    } catch {
      throw new BizException('FILE_TYPE_NOT_ALLOWED');
    }
  }
  if (mime === 'model/gltf-binary' && sniffFile(bytes, mime)) {
    const length = bytes.readUInt32LE(12),
      json = JSON.parse(bytes.subarray(20, 20 + length).toString('utf8'));
    json.asset.extras = {
      ...(typeof json.asset.extras === 'object' ? json.asset.extras : {}),
      xmarchingLicense: mark,
    };
    const encoded = Buffer.from(JSON.stringify(json)),
      padded = Buffer.alloc(Math.ceil(encoded.length / 4) * 4, 0x20);
    encoded.copy(padded);
    const tail = bytes.subarray(20 + length),
      header = Buffer.from(bytes.subarray(0, 20));
    header.writeUInt32LE(20 + padded.length + tail.length, 8);
    header.writeUInt32LE(padded.length, 12);
    return Buffer.concat([header, padded, tail]);
  }
  throw new BizException('FILE_TYPE_NOT_ALLOWED');
}
