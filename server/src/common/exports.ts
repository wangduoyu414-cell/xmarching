import { Workbook } from 'exceljs';
import { Response } from 'express';
import { ApiResponse } from '@nestjs/swagger';
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const ApiXlsxResponse = () =>
  ApiResponse({
    status: 200,
    description: 'Excel workbook',
    content: { [XLSX_MIME]: { schema: { type: 'string', format: 'binary' } } },
  });
export function exportTime(value: Date | null) {
  return value
    ? new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(value)
    : '';
}
export async function workbook(headers: string[], rows: (string | number | null)[][]) {
  const book = new Workbook(),
    sheet = book.addWorksheet('Export');
  sheet.addRow(headers);
  // Values are strings/numbers, never formula or hyperlink objects supplied by clients.
  for (const row of rows) sheet.addRow(row);
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  sheet.columns.forEach((c) => {
    c.width = 22;
  });
  return Buffer.from(await book.xlsx.writeBuffer());
}
export function sendWorkbook(res: Response, type: string, buffer: Buffer) {
  const stamp = exportTime(new Date()).replace(/[- :]/g, '').slice(0, 12);
  res.setHeader('Content-Type', XLSX_MIME);
  res.setHeader('Content-Disposition', `attachment; filename="${type}-${stamp}.xlsx"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
}
