import { PDFDocument } from 'pdf-lib';
import { marketShares } from '../src/domain/ecosystem/market-orders';
import { closedMarketMonth } from '../src/domain/ecosystem/market-royalties';
import { marketPdf, watermarkMarketAsset } from '../src/domain/ecosystem/market-watermark';

test('shares use net receipts and round minor units once', () => {
  expect(marketShares(10000, 100, 7000)).toEqual({ fees: 100, creatorAmount: 6930 });
  expect(marketShares(101, 50, 7500)).toEqual({ fees: 1, creatorAmount: 75 });
});
test('monthly accounting closes at Beijing midnight, including year boundaries', () => {
  const boundary = new Date('2026-12-31T16:00:00Z');
  expect(closedMarketMonth('2026-12', boundary)).toEqual({
    start: new Date('2026-11-30T16:00:00Z'),
    end: boundary,
  });
  expect(() => closedMarketMonth('2026-12', new Date(+boundary - 1))).toThrow();
});
test('watermarks preserve PDF content and put license identity into PDF and GLB', async () => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]).drawText('Sample score');
  const mark = { license: 'XM-TEST', buyer: 'BUYER', team: 'TEAM', season: '2026' };
  const pdf = await PDFDocument.load(
    await watermarkMarketAsset(Buffer.from(await doc.save()), 'application/pdf', mark),
  );
  expect(pdf.getPageCount()).toBe(1);
  expect(pdf.getPage(0).getHeight()).toBe(866);
  expect(pdf.getSubject()).toContain('BUYER BUYER | TEAM TEAM | SEASON 2026');
  const json = Buffer.from(
      JSON.stringify({ asset: { version: '2.0' }, scenes: [{ nodes: [] }], scene: 0 }),
    ),
    padded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32);
  json.copy(padded);
  const header = Buffer.alloc(20);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + padded.length, 8);
  header.writeUInt32LE(padded.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  const glb = await watermarkMarketAsset(
    Buffer.concat([header, padded]),
    'model/gltf-binary',
    mark,
  );
  expect(glb.readUInt32LE(8)).toBe(glb.length);
  expect(
    JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()).asset.extras
      .xmarchingLicense,
  ).toEqual(mark);
  await expect(marketPdf(Buffer.from('invalid'))).rejects.toThrow();
});
