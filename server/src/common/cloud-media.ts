import { ApiHeader, ApiResponse } from '@nestjs/swagger';
import { applyDecorators } from '@nestjs/common';
import { Response } from 'express';
export const ApiCloudMedia = () =>
  applyDecorators(
    ApiHeader({
      name: 'Range',
      required: false,
      description: 'Single byte range, for example bytes=0-65535.',
    }),
    ...[200, 206].map((status) =>
      ApiResponse({
        status,
        content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } },
      }),
    ),
  );
export function sendCloudMedia(
  res: Response,
  m: { mime: string; data: Buffer; size: number; start: number; end: number; partial: boolean },
) {
  res.status(m.partial ? 206 : 200);
  res.setHeader('Content-Type', m.mime);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Length', m.data.length);
  if (m.partial) res.setHeader('Content-Range', `bytes ${m.start}-${m.end}/${m.size}`);
  res.send(m.data);
}
