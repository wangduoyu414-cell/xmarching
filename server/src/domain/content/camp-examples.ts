import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsInt,
  IsOptional,
  Length,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { lockConfiguration } from '../site/configuration';
import { Audit, AuditActor } from '../../common/audit';
import { Db } from '../../infra/prisma';
import { Injectable } from '@nestjs/common';
const position = 'learn.camps.examples';
export class ExampleEntryDto {
  @ApiProperty() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) articleId!: string;
  @ApiPropertyOptional() @IsOptional() @Length(2, 16) locale?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/(Z|[+-]\d\d:\d\d)$/)
  startAt?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/(Z|[+-]\d\d:\d\d)$/)
  endAt?: string;
}
export class ExamplesInputDto {
  @ApiProperty() @IsInt() @Min(0) version!: number;
  @ApiProperty({ type: [ExampleEntryDto] })
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique((item: ExampleEntryDto) => item?.articleId)
  @ValidateNested({ each: true })
  @Type(() => ExampleEntryDto)
  entries!: ExampleEntryDto[];
}
class ExampleViewDto extends ExampleEntryDto {
  @ApiProperty() title!: string;
  @ApiProperty() eligible!: boolean;
}
export class ExamplesViewDto {
  @ApiProperty() configured!: boolean;
  @ApiProperty() version!: number;
  @ApiProperty({ type: [ExampleViewDto] }) entries!: ExampleViewDto[];
}
export function campSlot(query: {
  placement?: string;
  tag?: string;
  channel?: string;
  pageSize: number;
  category?: string;
  season?: number;
}) {
  return (
    query.placement === position ||
    (!query.category &&
      !query.season &&
      query.channel === 'NEWS' &&
      query.tag === '学习营示例' &&
      query.pageSize === 3)
  );
}
async function eligible(tx: Prisma.TransactionClient, ids?: string[]) {
  const categories = await tx.articleCategory.findMany({
    where: { channel: 'NEWS', enabled: true },
    select: { code: true },
  });
  return tx.article.findMany({
    where: {
      status: 'PUBLISHED',
      deletedAt: null,
      publishedAt: { lte: new Date() },
      activity: { equals: Prisma.AnyNull },
      categoryCode: { in: categories.map((c) => c.code) },
      ...(ids ? { id: { in: ids } } : { tags: { array_contains: ['学习营示例'] } }),
    },
    orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }, { id: 'desc' }],
    take: 20,
  });
}
export async function exampleRows(tx: Prisma.TransactionClient, lang: string) {
  const slot = await tx.contentPlacement.findUnique({ where: { key: position } });
  if (!slot) return (await eligible(tx)).slice(0, 3);
  const now = Date.now();
  const entries = (slot.entries as unknown as ExampleEntryDto[]).filter(
    (e) =>
      (!e.locale || e.locale === lang) &&
      (!e.startAt || Date.parse(e.startAt) <= now) &&
      (!e.endAt || Date.parse(e.endAt) > now),
  );
  if (!entries.length) return [];
  const rows = await eligible(
    tx,
    entries.map((e) => e.articleId),
  );
  const byId = new Map(rows.map((row) => [row.id, row]));
  return entries.flatMap((e) => byId.get(e.articleId) ?? []).slice(0, 3);
}
@Injectable()
export class CampExamples {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
  ) {}
  async view(tx: Prisma.TransactionClient = this.db.client) {
    const slot = await tx.contentPlacement.findUnique({ where: { key: position } });
    const entries = slot?.entries as unknown as ExampleEntryDto[] | undefined;
    const rows = await eligible(
      tx,
      entries?.map((e) => e.articleId),
    );
    const items = entries ?? rows.map((row) => ({ articleId: row.id }));
    return {
      configured: !!slot,
      version: slot?.version ?? 0,
      entries: items.map((entry) => {
        const row = rows.find((r) => r.id === entry.articleId);
        return {
          ...entry,
          title: row
            ? ((row.title as Record<string, string>)['zh-CN'] ?? row.slug)
            : entry.articleId,
          eligible: !!row,
        };
      }),
    };
  }
  async update(input: ExamplesInputDto, actor: AuditActor) {
    return this.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        const previous = await tx.contentPlacement.findUnique({ where: { key: position } });
        if ((previous?.version ?? 0) !== input.version) throw new BizException('VERSION_CONFLICT');
        const locales = await tx.locale.findMany({
          where: { enabled: true },
          select: { code: true },
        });
        for (const entry of input.entries) {
          if (
            (entry.locale && !locales.some((l) => l.code === entry.locale)) ||
            (entry.startAt && entry.endAt && Date.parse(entry.endAt) <= Date.parse(entry.startAt))
          )
            throw new BizException('VALIDATION_FAILED');
        }
        const ids = input.entries.map((e) => e.articleId);
        if ((await eligible(tx, ids)).length !== ids.length)
          throw new BizException('INVALID_STATE_TRANSITION');
        const data = {
          updatedBy: actor.adminId,
          entries: JSON.parse(JSON.stringify(input.entries)) as Prisma.InputJsonArray,
          version: input.version + 1,
        };
        await tx.contentPlacement.upsert({
          where: { key: position },
          create: { key: position, ...data },
          update: data,
        });
        await this.audit.write(
          {
            ...actor,
            resourceType: 'content-placement',
            resourceId: position,
            action: 'placement.save',
            before: previous ?? undefined,
            after: data,
          },
          tx,
        );
        return this.view(tx);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}
