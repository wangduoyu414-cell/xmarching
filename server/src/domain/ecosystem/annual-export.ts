import { ApiResponse } from '@nestjs/swagger';
import { Response } from 'express';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { AnnualReviewDto, YearbookDto } from './graph.dto';
import { posterText } from './share-poster';

export const ApiAnnualFile = (mime = 'application/pdf') =>
  ApiResponse({
    status: 200,
    content: { [mime]: { schema: { type: 'string', format: 'binary' } } },
  });
export function sendAnnualFile(
  res: Response,
  buffer: Buffer,
  name: string,
  mime = 'application/pdf',
) {
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
}
const wrap = (text: string, width = 34) => {
  const chars = Array.from(text.replace(/[\x00-\x1f\x7f]/g, ' '));
  return Array.from({ length: Math.max(1, Math.ceil(chars.length / width)) }, (_, i) =>
    chars.slice(i * width, (i + 1) * width).join(''),
  );
};
type Section = { title: string; lines: string[]; cover?: Buffer };
async function pageImage(section: Section, page: number, total: number) {
  const heading = wrap(section.title, 24).slice(0, 3);
  const top = section.cover ? 700 : 390;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754">
    <rect width="1240" height="1754" fill="#f5f2e9"/>
    <path d="M80 85H225" stroke="#d54637" stroke-width="12"/>
    <g font-family="Noto Sans CJK SC, Hiragino Sans GB, sans-serif" fill="#17384c">
      <text x="80" y="160" font-size="30">XMARCHING · YEAR IN REVIEW</text>
      ${heading.map((line, i) => `<text x="80" y="${250 + i * 52}" font-size="40">${posterText(line)}</text>`).join('')}
      ${section.lines.map((line, i) => `<text x="80" y="${top + i * 46}" font-size="27">${posterText(line)}</text>`).join('')}
      <path d="M80 1630H1160" stroke="#17384c" stroke-width="1"/>
      <text x="80" y="1685" font-size="22">XMARCHING</text>
      <text x="1160" y="1685" text-anchor="end" font-size="22">${page} / ${total}</text>
    </g></svg>`;
  const image = sharp(Buffer.from(svg), { density: 144 });
  if (section.cover)
    image.composite([
      {
        input: await sharp(section.cover).resize(2160, 560, { fit: 'cover' }).png().toBuffer(),
        left: 160,
        top: 760,
      },
    ]);
  return image.png().toBuffer();
}
export async function annualPdf(
  value: AnnualReviewDto | YearbookDto,
  cover?: (id: string) => Promise<Buffer | undefined>,
) {
  const sections: Section[] = [];
  const review = async (r: AnnualReviewDto) =>
    sections.push({
      title: r.title,
      lines: [
        ...(r.caption ? [r.caption, ''] : []),
        ...r.metrics.map((m) => `${m.label}  ${m.value}`),
        '',
        ...r.highlights.map((h) => h.title),
      ],
      cover: r.cover && cover ? await cover(r.cover.id) : undefined,
    });
  if ('reviews' in value) {
    sections.push({
      title: value.title,
      lines: value.metrics.map((m) => `${m.label}  ${m.value}`),
    });
    if (value.events.length)
      sections.push({
        title: `${value.year} · Events / 赛事`,
        lines: value.events.flatMap((r) => [
          r.title,
          r.startAt
            ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(
                new Date(r.startAt),
              )
            : '',
        ]),
      });
    if (value.results.length)
      sections.push({
        title: `${value.year} · Results / 成绩`,
        lines: value.results.map((r) =>
          [r.title, r.award ?? r.place, r.score].filter((v) => v != null).join(' · '),
        ),
      });
    for (const r of value.reviews) await review(r);
  } else await review(value);
  const pages: Section[] = [];
  for (const section of sections) {
    const lines = [
      ...(Array.from(section.title).length > 72 ? [section.title, ''] : []),
      ...section.lines,
    ].flatMap((line) => wrap(line));
    let offset = 0;
    do {
      const first = offset === 0,
        limit = first && section.cover ? 19 : 26;
      pages.push({
        title: section.title,
        lines: lines.slice(offset, offset + limit),
        cover: first ? section.cover : undefined,
      });
      offset += limit;
    } while (offset < lines.length);
  }
  const pdf = await PDFDocument.create();
  pdf.setTitle(value.title);
  pdf.setAuthor('XMARCHING');
  for (const [i, page] of pages.entries()) {
    const image = await pdf.embedPng(await pageImage(page, i + 1, pages.length));
    pdf.addPage([595.28, 841.89]).drawImage(image, { x: 0, y: 0, width: 595.28, height: 841.89 });
  }
  return Buffer.from(await pdf.save());
}
export async function annualPoster(review: AnnualReviewDto) {
  // Deliberately excludes names, schools, affiliations and highlight titles.
  return pageImage(
    {
      title: `${review.year} · 年度回顾`,
      lines: review.metrics.map((m) => `${m.label}  ${m.value}`),
    },
    1,
    1,
  );
}
