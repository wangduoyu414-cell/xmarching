import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Response } from 'express';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Env } from '../config/env';
import { Db } from '../infra/prisma';
import { Public } from '../common/security';
import { BizException } from '../common/errors/biz.exception';
import { verifyMockVideo } from '../domain/review/mock-video';
// Development-only media transport; application JSON contracts do not wrap stream bytes.
@ApiExcludeController()
@Public()
@Controller('api/internal/mock-video')
export class MockVideoController {
  constructor(
    private readonly env: Env,
    private readonly db: Db,
  ) {}
  @Get(':videoId/:asset')
  async media(
    @Param('videoId') id: string,
    @Param('asset') asset: string,
    @Query('expires') expires: string,
    @Query('signature') signature: string,
    @Res() res: Response,
  ) {
    if (
      !['index.m3u8', 'segment-0.ts', 'segment-1.ts'].includes(asset) ||
      !verifyMockVideo(this.env, id, Number(expires), signature ?? '')
    )
      throw new BizException('UNAUTHENTICATED');
    const work = await this.db.client.work.findFirst({
      where: { deletedAt: null, video: { path: '$.videoId', equals: id } },
    });
    const lesson = await this.db.client.lesson.findFirst({
      where: { deletedAt: null, video: { path: '$.videoId', equals: id } },
    });
    const homework = await this.db.client.homeworkSubmission.findFirst({
      where: {
        videoId: id,
        vodProvider: 'MOCK',
        mediaStatus: 'READY',
        retainUntil: { gt: new Date() },
      },
      select: { id: true },
    });
    const readyWork = Boolean(work && (work.video as { status: string }).status === 'READY');
    const readyLesson = Boolean(lesson && (lesson.video as { status: string }).status === 'READY');
    if (!readyWork && !readyLesson && !homework) throw new BizException('NOT_FOUND');
    const content = await readFile(join(process.cwd(), 'assets', 'mock-video', asset));
    res.setHeader('Cache-Control', 'private, no-store');
    if (asset === 'index.m3u8')
      return res
        .type('application/vnd.apple.mpegurl')
        .send(
          content
            .toString('utf8')
            .replace(
              /segment-\d\.ts/g,
              (file) => `${file}?expires=${expires}&signature=${signature}`,
            ),
        );
    return res.type('video/mp2t').send(content);
  }
}
