import { Injectable } from '@nestjs/common';
import { Workbook } from 'exceljs';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Providers } from '../../infra/providers';
import { Prisma, EventResult } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { sha256 } from '../../common/crypto';
import { validateLText, resolveText } from '../../common/i18n';
import { flattenErrors } from '../../common/http';
import { workbook } from '../../common/exports';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { Jobs } from '../../jobs/jobs';
import { PublicReview } from '../review/public-review';
import { ResultInputDto, ReplaceResultsDto, ResultCaptionInputDto } from './result.dto';
class ImportRowError extends Error {}
const COLUMNS = [
  'divisionCode',
  'teamId',
  'place',
  'totalScore',
  'captionsJson',
  'award',
  'awardLabel',
];
/** Workbooks made from the earlier five-column template stay importable. */
const REQUIRED_COLUMNS = 5;
@Injectable()
export class Results {
  constructor(
    private readonly db: Db,
    private readonly providers: Providers,
    private readonly files: Files,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
    private readonly review: PublicReview,
  ) {}
  private async event(id: string, tx: Prisma.TransactionClient = this.db.client, lock = false) {
    if (lock) await tx.$queryRaw`SELECT id FROM events WHERE id=${id} FOR UPDATE`;
    const row = await tx.event.findFirst({ where: { id, deletedAt: null } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  private view(row: EventResult) {
    return { ...row, divisionCode: row.divisionCode || null, totalScore: Number(row.totalScore) };
  }
  async list(id: string) {
    const event = await this.event(id);
    return this.snapshot(event.id, this.db.client);
  }
  private async snapshot(id: string, tx: Prisma.TransactionClient) {
    return (
      await tx.eventResult.findMany({
        where: { eventId: id },
        orderBy: [{ divisionCode: 'asc' }, { place: 'asc' }, { sort: 'asc' }, { id: 'asc' }],
      })
    ).map((r) => this.view(r));
  }
  private async validate(input: ResultInputDto, eventId: string, tx: Prisma.TransactionClient) {
    const event = await this.event(eventId, tx),
      divisions = event.divisions as { code: string; name: unknown }[],
      division = divisions.find(
        (d) => d.code.toLowerCase() === (input.divisionCode ?? '').toLowerCase(),
      );
    if (input.divisionCode && !division)
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'divisionCode', message: 'Unknown event division' },
      ]);
    const team = await tx.team.findFirst({ where: { id: input.teamId, deletedAt: null } });
    if (!team)
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'teamId', message: 'Team not found' },
      ]);
    const previous =
      input.showId === undefined
        ? await tx.eventResult.findUnique({
            where: {
              eventId_divisionCode_teamId: {
                eventId,
                divisionCode: division?.code ?? '',
                teamId: team.id,
              },
            },
          })
        : null;
    const registration =
      input.showId === undefined && !previous?.showId
        ? await tx.registration.findFirst({
            where: {
              targetType: 'EVENT',
              targetId: eventId,
              teamId: team.id,
              showId: { not: null },
              status: { in: ['AWAITING_PAYMENT', 'CONFIRMED'] },
            },
            orderBy: { approvedAt: 'desc' },
          })
        : null;
    const showId =
      input.showId === undefined
        ? (previous?.showId ?? registration?.showId ?? null)
        : input.showId;
    if (
      showId &&
      !(await tx.show.findFirst({
        where: {
          id: showId,
          teamId: team.id,
          seasonId: event.seasonId,
          deletedAt: null,
          mergedIntoId: null,
        },
      }))
    )
      throw new BizException('VALIDATION_FAILED');
    const locales = await tx.locale.findMany();
    for (const caption of input.captions)
      validateLText(caption.name, locales, true, 'captions.' + caption.code + '.name');
    if (input.awardLabel) validateLText(input.awardLabel, locales, false, 'awardLabel');
    return {
      ...input,
      showId,
      divisionCode: division?.code ?? '',
      teamId: team.id,
      award: input.award ?? null,
      awardLabel: (input.awardLabel && Object.values(input.awardLabel).some(Boolean)
        ? input.awardLabel
        : Prisma.DbNull) as Prisma.InputJsonValue | typeof Prisma.DbNull,
      captions: input.captions as unknown as Prisma.InputJsonValue,
    };
  }
  private async changed(slug: string) {
    await this.jobs.revalidate([
      'rankings',
      'teams',
      'works',
      'votes',
      'home',
      'events',
      'event:' + slug,
    ]);
  }
  async replace(id: string, input: ReplaceResultsDto, actor: AuditActor) {
    const event = await this.db.client.$transaction(
      async (tx) => {
        const event = await this.event(id, tx, true),
          keys = new Set<string>(),
          items = [];
        if (
          input.expectedRevision &&
          input.expectedRevision !== sha256(JSON.stringify(await this.snapshot(id, tx)))
        )
          throw new BizException('VERSION_CONFLICT');
        for (const item of input.items) {
          const normalized = await this.validate(item, event.id, tx),
            key = normalized.divisionCode.toLowerCase() + ':' + normalized.teamId;
          if (keys.has(key))
            throw new BizException('VALIDATION_FAILED', 400, [
              { field: 'items', message: 'Duplicate team in division' },
            ]);
          keys.add(key);
          items.push(normalized);
        }
        await tx.eventResult.deleteMany({ where: { eventId: event.id } });
        if (items.length)
          await tx.eventResult.createMany({
            data: items.map((item, sort) => ({
              ...item,
              id: ulid(),
              eventId: event.id,
              published: input.published,
              sort,
            })),
          });
        await tx.event.update({
          where: { id: event.id },
          data: {
            version: { increment: 1 },
            updatedBy: actor.adminId,
            ...(input.published && items.length && !event.resultsPublishedAt
              ? { resultsPublishedAt: new Date() }
              : {}),
          },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'event_results.replace',
            resourceType: 'event_results',
            resourceId: event.id,
            after: { published: input.published, items },
          },
          tx,
        );
        return event;
      },
      { isolationLevel: 'ReadCommitted', timeout: 60000 },
    );
    await this.changed(event.slug);
    return this.list(event.id);
  }
  async template() {
    return workbook(COLUMNS, []);
  }
  async import(id: string, fileId: string, p: Principal, actor: AuditActor) {
    const event = await this.event(id),
      file = await this.files.reference(this.db.client, p, fileId, ['RESULT_IMPORT']);
    if (file.bucket !== 'PRIVATE' || file.size > 5 * 1024 * 1024)
      throw new BizException('FILE_NOT_READY');
    const bytes = await this.providers.storage.readRange(
        file.bucket,
        file.objectKey,
        0,
        file.size - 1,
      ),
      book = new Workbook();
    try {
      await book.xlsx.load(bytes as unknown as Parameters<typeof book.xlsx.load>[0]);
    } catch {
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'fileId', message: 'Invalid Excel workbook' },
      ]);
    }
    const sheet = book.worksheets[0];
    const headers = COLUMNS.map((_c, i) => sheet?.getRow(1).getCell(i + 1).value ?? null);
    if (
      !sheet ||
      COLUMNS.slice(0, REQUIRED_COLUMNS).some((c, i) => headers[i] !== c) ||
      COLUMNS.slice(REQUIRED_COLUMNS).some(
        (c, i) => ![c, null, ''].includes(headers[i + REQUIRED_COLUMNS] as string),
      )
    )
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'fileId', message: 'Use the result import template headers' },
      ]);
    if (sheet.rowCount > 5001) throw new BizException('EXPORT_TOO_LARGE');
    const result = { imported: 0, errors: [] as { row: number; message: string }[] },
      seen = new Set<string>(),
      defaultLocale = (await this.db.client.locale.findFirstOrThrow({ where: { isDefault: true } }))
        .code;
    for (let n = 2; n <= sheet.rowCount; n++) {
      const row = sheet.getRow(n);
      if (!row.hasValues) continue;
      try {
        const values = COLUMNS.map((_c, i) => row.getCell(i + 1).value);
        if (values.some((v) => v !== null && typeof v !== 'string' && typeof v !== 'number'))
          throw new ImportRowError('Formula, hyperlink and rich text cells are not supported');
        const input = plainToInstance(ResultInputDto, {
          divisionCode: values[0] === null ? '' : String(values[0]),
          teamId: String(values[1] ?? ''),
          place: typeof values[2] === 'number' ? values[2] : Number(values[2]),
          totalScore:
            values[3] === null || String(values[3]).trim() === '' ? NaN : Number(values[3]),
          captions: values[4] ? JSON.parse(String(values[4])) : [],
          award:
            values[5] === null || String(values[5]).trim() === ''
              ? null
              : String(values[5]).trim().toUpperCase(),
          awardLabel:
            values[6] === null || String(values[6]).trim() === ''
              ? null
              : String(values[6]).trim().startsWith('{')
                ? JSON.parse(String(values[6]))
                : { [defaultLocale]: String(values[6]).trim() },
        });
        const errors = validateSync(input, { whitelist: true, forbidNonWhitelisted: true });
        if (errors.length)
          throw new ImportRowError(
            flattenErrors(errors)
              .map((e) => e.field + ': ' + e.message)
              .join('; '),
          );
        await this.db.client.$transaction(
          async (tx) => {
            await this.event(event.id, tx, true);
            const item = await this.validate(input, event.id, tx),
              key = item.divisionCode.toLowerCase() + ':' + item.teamId;
            if (seen.has(key))
              throw new ImportRowError('Duplicate team in this worksheet division');
            await tx.eventResult.upsert({
              where: {
                eventId_divisionCode_teamId: {
                  eventId: event.id,
                  divisionCode: item.divisionCode,
                  teamId: item.teamId,
                },
              },
              create: { ...item, id: ulid(), eventId: event.id, published: false, sort: n - 2 },
              update: { ...item, published: false },
            });
            await tx.event.update({
              where: { id: event.id },
              data: { version: { increment: 1 }, updatedBy: actor.adminId },
            });
            await this.audit.write(
              {
                ...actor,
                action: 'event_results.import_row',
                resourceType: 'event_results',
                resourceId: event.id,
                after: { fileId, row: n, ...item },
              },
              tx,
            );
            seen.add(key);
          },
          { isolationLevel: 'ReadCommitted' },
        );
        result.imported++;
      } catch (error) {
        if (error instanceof BizException && error.code === 'VALIDATION_FAILED')
          result.errors.push({
            row: n,
            message: (error.details as { field: string; message: string }[])
              .map((e) => e.field + ': ' + e.message)
              .join('; '),
          });
        else if (error instanceof SyntaxError)
          result.errors.push({
            row: n,
            message: 'captionsJson must contain a JSON array; awardLabel JSON must be an object',
          });
        else if (error instanceof ImportRowError)
          result.errors.push({ row: n, message: error.message.slice(0, 300) });
        else throw error;
      }
    }
    if (result.imported) await this.changed(event.slug);
    return result;
  }
  async publicView(slug: string, lang: string) {
    const event = await this.db.client.event.findFirst({
      where: { slug, deletedAt: null, status: { in: ['PUBLISHED', 'ARCHIVED'] } },
    });
    if (!event) throw new BizException('NOT_FOUND');
    const [rows, locales] = await Promise.all([
      this.db.client.eventResult.findMany({
        where: { eventId: event.id, published: true },
        orderBy: [{ place: 'asc' }, { sort: 'asc' }, { id: 'asc' }],
      }),
      this.db.client.locale.findMany(),
    ]);
    const teams = await this.db.client.team.findMany({
        where: { id: { in: rows.map((r) => r.teamId) }, status: 'PUBLISHED', deletedAt: null },
      }),
      definitions = event.divisions as { code: string; name: unknown }[],
      codes = [...new Set(rows.map((r) => r.divisionCode))];
    codes.sort(
      (a, b) =>
        definitions.findIndex((d) => d.code === a) - definitions.findIndex((d) => d.code === b),
    );
    const divisions = await Promise.all(
      codes.map(async (code) => {
        const entries = await Promise.all(
          rows
            .filter((r) => r.divisionCode === code && teams.some((t) => t.id === r.teamId))
            .map(async (r) => ({
              place: r.place,
              team: await this.review.teamRef(
                teams.find((t) => t.id === r.teamId)!,
                lang,
                locales,
              ),
              totalScore: Number(r.totalScore),
              award: r.award,
              awardLabel: resolveText(r.awardLabel, lang, locales).value,
              captions: (r.captions as unknown as ResultCaptionInputDto[]).map((c) => ({
                code: c.code,
                name: resolveText(c.name, lang, locales).value,
                score: c.score,
              })),
            })),
        );
        return {
          code: code || null,
          name: code
            ? resolveText(definitions.find((d) => d.code === code)?.name, lang, locales).value ||
              code
            : lang.startsWith('zh')
              ? '不分组别'
              : 'Overall',
          entries,
        };
      }),
    );
    return {
      event: {
        id: event.id,
        slug: event.slug,
        name: resolveText(event.name, lang, locales).value,
        startAt: event.startAt,
      },
      divisions,
    };
  }
  /** 往期回顾与赛后展示：本季每场赛事的获奖队伍（有奖项或前三名）。 */
  async seasonWinners(year: number, lang: string) {
    const season = await this.db.client.season.findFirst({
      where: { year, status: 'PUBLISHED', deletedAt: null },
    });
    if (!season) throw new BizException('NOT_FOUND');
    const events = await this.db.client.event.findMany({
      where: {
        seasonId: season.id,
        deletedAt: null,
        status: { in: ['PUBLISHED', 'ARCHIVED'] },
        id: {
          in: (
            await this.db.client.eventResult.findMany({
              where: { published: true },
              select: { eventId: true },
              distinct: ['eventId'],
            })
          ).map((r) => r.eventId),
        },
      },
      orderBy: [{ startAt: 'desc' }, { id: 'asc' }],
    });
    const views = await Promise.all(events.map((e) => this.publicView(e.slug, lang)));
    return {
      year: season.year,
      events: views
        .map((v) => ({
          ...v,
          divisions: v.divisions
            .map((d) => ({ ...d, entries: d.entries.filter((e) => e.award || e.place <= 3) }))
            .filter((d) => d.entries.length),
        }))
        .filter((v) => v.divisions.length),
    };
  }
}
