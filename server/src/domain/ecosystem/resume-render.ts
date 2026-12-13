import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import QRCode from 'qrcode';
import { comparisonPdf } from './matching-export';
import { posterText } from './share-poster';
import { ResumeEntryDto } from './resume.dto';
import { posterQueue } from './poster-queue';
export function resumeYearLabel({ year, toYear }: Pick<ResumeEntryDto, 'year' | 'toYear'>) {
  if (!Number.isInteger(year) || year < 1900 || year > 2200) return '';
  return toYear != null && Number.isInteger(toYear) && toYear > year && toYear <= 2200
    ? `${year}–${toYear}`
    : String(year);
}
function entryTitle(item: ResumeEntryDto, title: string) {
  return [resumeYearLabel(item), title].filter(Boolean).join(' · ');
}
export async function renderResume(
  name: string,
  items: ResumeEntryDto[],
  url: string,
  format: string,
) {
  return posterQueue.run(() => render(name, items, url, format));
}

async function render(name: string, items: ResumeEntryDto[], url: string, format: string) {
  const short = (s: string, n: number) =>
    posterText(
      Array.from(s.replace(/[\x00-\x1f\x7f]/g, ' '))
        .slice(0, n)
        .join(''),
    );
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440"><rect width="1080" height="1440" fill="#f5f2e9"/><path d="M70 70H220" stroke="#d54637" stroke-width="12"/><g font-family="Noto Sans CJK SC, Hiragino Sans GB, sans-serif" fill="#17384c"><text x="70" y="155" font-size="32">XMARCHING · 联盟核验</text><text x="70" y="240" font-size="46">${short(name, 20)}</text><text x="70" y="300" font-size="27">${items.length === 1 && items[0].kind === 'ALUMNI' ? '毕业纪念 · 校友记录' : '履历与记录证明 · ' + items.length + ' 项来源记录'}</text>${items
    .slice(0, 10)
    .map(
      (item, i) =>
        `<text x="70" y="${375 + i * 66}" font-size="27">${entryTitle(item, short(item.title, 28))}</text><text x="70" y="${403 + i * 66}" font-size="19">${short(item.source.label, 40)}</text>`,
    )
    .join(
      '',
    )}<text x="70" y="1110" font-size="25">扫码核验当前状态</text><text x="70" y="1170" font-size="21">来源变更、隐私收回或撤销后失效</text><text x="70" y="1230" font-size="21">记录证明不等同于专业资格认证</text><text x="70" y="1350" font-size="20">${format === 'PDF' ? '完整条目与来源见后页' : '个人自主导出，请尊重资料隐私'}</text></g></svg>`;
  const qr = await QRCode.toBuffer(url, { width: 240, margin: 4, errorCorrectionLevel: 'M' });
  const poster = await sharp(Buffer.from(svg))
    .composite([{ input: qr, left: 770, top: 1080 }])
    .png()
    .toBuffer();
  if (format !== 'PDF') return poster;
  const pdf = await PDFDocument.create(),
    page = pdf.addPage([595.28, 793.71]),
    image = await pdf.embedPng(poster);
  page.drawImage(image, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
  const details = await PDFDocument.load(
    await comparisonPdf(
      name + ' · 履历来源',
      items.flatMap((item) => [
        entryTitle(item, item.title),
        item.source.label,
        item.source.path,
        '',
      ]),
    ),
  );
  for (const p of await pdf.copyPages(details, details.getPageIndices())) pdf.addPage(p);
  return Buffer.from(await pdf.save());
}
