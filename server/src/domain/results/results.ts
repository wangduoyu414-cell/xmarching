import { resultPublication } from '../registrations/publication';
import {
  correctionRestrictions,
  publicationChanges,
  requireResultPublication,
  resultPublicationPreview,
} from './result-publication';
import { Injectable } from '@nestjs/common';
import { Workbook } from 'exceljs';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Providers } from '../../infra/providers';
import { Prisma } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { resolveText } from '../../common/i18n';
import { resultValidator, suggestedShows } from './result-links';
import { checkResultSize, checkWorkingSize } from './result-size';
import { workbook } from '../../common/exports';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { Jobs } from '../../jobs/jobs';
import { PublicReview } from '../review/public-review';
import { lockConfiguration } from '../site/configuration';
import {
  ResultInputDto,
  ReplaceResultsDto,
  ResultCaptionInputDto,
  ImportResultsResultDto,
} from './result.dto';
import {
  fieldIssue,
  ImportRowError,
  latestImport,
  readImportJson,
  rowError,
} from './result-import';
import {
  checkResultRevision,
  planReplacement,
  resultChanges,
  resultKey,
  resultWorkspace,
  writeResults,
  type ResultWrite,
} from './result-revisions';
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
  async list(id: string) {
    return (await this.workspace(id, false)).working;
  }
  async workspace(id: string, includeImport?: boolean, language?: string, operatorId?: string) {
    return this.db.client.$transaction(
      async (tx) => {
        await this.event(id, tx);
        const current = (await this.readWorkspace(id, tx)).current;
        const lastImport = includeImport ? await latestImport(tx, id, current.revision) : undefined;
        const myImport =
          lastImport && operatorId
            ? await latestImport(tx, id, current.revision, operatorId)
            : undefined;
        return {
          ...current,
          publication: await resultPublicationPreview(
            tx,
            id,
            current.working,
            language,
            current.hasDraft ? current.official : undefined,
          ),
          ...(lastImport ? { lastImport } : {}),
          ...(myImport ? { myImport } : {}),
        };
      },
      { isolationLevel: 'RepeatableRead', timeout: 30000 },
    );
  }
  private async readWorkspace(id: string, tx: Prisma.TransactionClient) {
    const [rows, draft] = await Promise.all([
      tx.eventResult.findMany({
        where: { eventId: id },
        orderBy: [{ divisionCode: 'asc' }, { place: 'asc' }, { sort: 'asc' }, { id: 'asc' }],
      }),
      tx.resultDraft.findUnique({ where: { eventId: id } }),
    ]);
    return { rows, current: resultWorkspace(rows, draft) };
  }
  async discard(id: string, expected: string, actor: AuditActor) {
    return this.db.client.$transaction(
      async (tx) => {
        await this.event(id, tx, true);
        const { current } = await this.readWorkspace(id, tx);
        if (!current.hasDraft) throw new BizException('VERSION_CONFLICT');
        checkResultRevision(current, expected);
        await tx.resultDraft.delete({ where: { eventId: id } });
        await this.audit.write(
          {
            ...actor,
            action: 'event_results.discard_draft',
            resourceType: 'event_results',
            resourceId: id,
            before: { revision: expected },
          },
          tx,
        );
        return (await this.readWorkspace(id, tx)).current;
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
  private async saveDraft(
    id: string,
    rows: unknown[],
    actor: AuditActor,
    tx: Prisma.TransactionClient,
  ) {
    // Normalize decimals, dates and JSON once before hashing the stored working copy.
    const data = {
      items: JSON.parse(JSON.stringify(rows)) as Prisma.InputJsonValue,
      updatedBy: actor.adminId,
    };
    await tx.resultDraft.upsert({
      where: { eventId: id },
      create: { eventId: id, ...data },
      update: data,
    });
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
  /** Matches the archive merger's lock order, including a team's first entry in this event. */
  private async lockLinks(tx: Prisma.TransactionClient, id: string, items: ResultInputDto[]) {
    // Registration changes use this lock before events and teams. Acquire it before
    // discovering implicit show links so approval cannot change them mid-write.
    await lockConfiguration(tx);
    const teamIds = [...new Set(items.map((i) => i.teamId))].sort();
    if (!teamIds.length) return new Map<string, string>();
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM teams WHERE id IN (${Prisma.join(teamIds)}) ORDER BY id FOR SHARE`,
    );
    const [records, suggestions] = await Promise.all([
      tx.eventResult.findMany({
        where: { eventId: id, showId: { not: null } },
        select: { showId: true },
      }),
      suggestedShows(tx, id, teamIds),
    ]);
    const shows = [
      ...new Set([
        ...[...items, ...records].flatMap((i) => (i.showId ? [i.showId] : [])),
        ...suggestions.values(),
      ]),
    ].sort();
    if (shows.length)
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM shows WHERE id IN (${Prisma.join(shows)}) ORDER BY id FOR SHARE`,
      );
    return suggestions;
  }
  async replace(id: string, input: ReplaceResultsDto, actor: AuditActor) {
    const event = await this.db.client.$transaction(
      async (tx) => {
        const suggestions = await this.lockLinks(tx, id, input.items);
        const event = await this.event(id, tx, true),
          keys = new Set<string>();
        const { current, rows: existing } = await this.readWorkspace(id, tx);
        const { correcting, draftOnly, reason } = planReplacement(current, input);
        if (input.published && !['PUBLISHED', 'ARCHIVED'].includes(event.status))
          throw new BizException('VALIDATION_FAILED', 400, [
            { field: 'published', message: 'Publish the event before releasing its results' },
          ]);
        if (input.published && !input.items.length)
          throw new BizException('VALIDATION_FAILED', 400, [
            { field: 'items', message: 'Cannot publish an empty result list' },
          ]);
        const restrictions = correcting
          ? await correctionRestrictions(tx, id, existing, input.items)
          : undefined;
        const validate = await resultValidator(
          tx,
          event,
          input.items,
          existing,
          suggestions,
          restrictions?.originals,
        );
        const items: ReturnType<typeof validate>[] = [];
        for (const item of input.items) {
          const normalized = validate(item),
            key = resultKey(normalized);
          if (keys.has(key))
            throw new BizException('VALIDATION_FAILED', 400, [
              { field: 'items', message: 'Duplicate team in division' },
            ]);
          keys.add(key);
          items.push(normalized);
        }
        const now = new Date();
        const ordered =
          existing.length === items.length &&
          existing.every((r, i) => resultKey(r) === resultKey(items[i]));
        const rows = items.map((item, sort) => ({
          ...item,
          id: ulid(),
          eventId: event.id,
          published: input.published,
          sort: ordered ? existing[sort].sort : sort,
        }));
        checkWorkingSize(rows);
        if (draftOnly) {
          await this.saveDraft(
            id,
            rows.map((item) => ({
              ...item,
              awardLabel: item.awardLabel === Prisma.DbNull ? null : item.awardLabel,
              divisionCode: item.divisionCode || null,
              createdAt: now,
              updatedAt: now,
            })),
            actor,
            tx,
          );
        } else {
          if (input.published && !restrictions) await requireResultPublication(tx, id, rows);
          const { added, updated, removed } = restrictions
            ? publicationChanges(existing, rows, restrictions)
            : resultChanges(existing, rows);
          if (correcting && input.published && !added.length && !updated.length && !removed.length)
            throw new BizException('VALIDATION_FAILED', 400, [
              { field: 'items', message: 'No changes to published results' },
            ]);
          if (removed.length)
            await tx.eventResult.deleteMany({ where: { eventId: id, id: { in: removed } } });
          await writeResults(tx, { added, updated });
          if (current.hasDraft) await tx.resultDraft.delete({ where: { eventId: id } });
          if (correcting && input.published && reason)
            await tx.resultCorrection.create({ data: { id: ulid(), eventId: id, reason } });
        }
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
        const { working, revision: resultRevision } = (await this.readWorkspace(id, tx)).current;
        await this.audit.write(
          {
            ...actor,
            action: 'event_results.replace',
            resourceType: 'event_results',
            resourceId: event.id,
            before: { revision: current.revision },
            after: {
              revision: resultRevision,
              sourceRevision: current.revision,
              resultRevision,
              published: input.published,
              count: items.length,
              draftOnly,
              correctionReason: input.published ? reason : null,
            },
          },
          tx,
        );
        return { slug: event.slug, working, draftOnly };
      },
      { isolationLevel: 'ReadCommitted', timeout: 60000 },
    );
    if (!event.draftOnly) await this.changed(event.slug);
    return event.working;
  }
  async template() {
    return workbook(COLUMNS, []);
  }
  async import(
    id: string,
    fileId: string,
    p: Principal,
    actor: AuditActor,
    expectedRevision?: string,
  ) {
    await this.event(id);
    const file = await this.files.reference(this.db.client, p, fileId, ['RESULT_IMPORT']);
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
    const hasAward = headers[5] === 'award';
    const hasAwardLabel = headers[6] === 'awardLabel';
    if (sheet.rowCount > 5001) throw new BizException('EXPORT_TOO_LARGE');
    const result: Pick<ImportResultsResultDto, 'imported' | 'errors'> = { imported: 0, errors: [] },
      seen = new Set<string>(),
      defaultLocale = (await this.db.client.locale.findFirstOrThrow({ where: { isDefault: true } }))
        .code;
    let preparedBytes = 2;
    const pending: { n: number; input: ResultInputDto }[] = [];
    for (let n = 2; n <= sheet.rowCount; n++) {
      const row = sheet.getRow(n);
      if (!row.hasValues) continue;
      try {
        const values = COLUMNS.map((_c, i) => row.getCell(i + 1).value);
        if (values.some((v) => v !== null && typeof v !== 'string' && typeof v !== 'number'))
          throw new ImportRowError('CELL_TYPE');
        if (!hasAward && String(values[5] ?? '').trim()) throw new ImportRowError('AWARD');
        if (!hasAwardLabel && String(values[6] ?? '').trim())
          throw new ImportRowError('AWARD_LABEL');
        const input = plainToInstance(ResultInputDto, {
          divisionCode: values[0] === null ? '' : String(values[0]),
          teamId: String(values[1] ?? ''),
          place: typeof values[2] === 'number' ? values[2] : Number(values[2]),
          totalScore:
            values[3] === null || String(values[3]).trim() === '' ? NaN : Number(values[3]),
          captions:
            values[4] === null || String(values[4]).trim() === ''
              ? []
              : readImportJson(values[4], 'CAPTIONS'),
          award:
            values[5] === null || String(values[5]).trim() === ''
              ? null
              : String(values[5]).trim().toUpperCase(),
          awardLabel:
            values[6] === null || String(values[6]).trim() === ''
              ? null
              : String(values[6]).trim().startsWith('{')
                ? readImportJson(values[6], 'AWARD_LABEL')
                : { [defaultLocale]: String(values[6]).trim() },
        });
        const errors = validateSync(input, { whitelist: true, forbidNonWhitelisted: true });
        if (errors.length) throw new ImportRowError(fieldIssue(errors[0].property));
        preparedBytes += 1 + Buffer.byteLength(JSON.stringify(input));
        checkResultSize(preparedBytes);
        pending.push({ n, input });
      } catch (error) {
        result.errors.push(rowError(n, error));
      }
    }
    return this.db.client.$transaction(
      async (tx) => {
        const inputs = pending.map((p) => p.input);
        const suggestions = inputs.length
          ? await this.lockLinks(tx, id, inputs)
          : new Map<string, string>();
        const event = await this.event(id, tx, true);
        const { current, rows: existing } = await this.readWorkspace(id, tx);
        checkResultRevision(current, expectedRevision);
        const working = new Map(current.working.map((row) => [resultKey(row), row]));
        for (const input of inputs) {
          const previous = working.get(resultKey(input));
          if (previous) input.showId = previous.showId;
        }
        const validate = await resultValidator(tx, event, inputs, current.working, suggestions);
        const writes: ResultWrite[] = [];
        const separate = current.official.length > 0;
        for (const { n, input } of pending) {
          try {
            const item = validate(input);
            const key = resultKey(item);
            if (seen.has(key)) throw new ImportRowError('DUPLICATE');
            const previous = working.get(key);
            if (!previous && working.size >= 5000) throw new ImportRowError('LIMIT');
            const now = new Date();
            const record: ResultWrite = {
              ...item,
              award: hasAward ? item.award : (previous?.award ?? null),
              awardLabel: hasAwardLabel
                ? item.awardLabel
                : ((previous?.awardLabel ?? Prisma.DbNull) as ResultWrite['awardLabel']),
              id: ulid(),
              eventId: id,
              published: false,
              sort: previous?.sort ?? n - 2,
            };
            if (!separate) writes.push(record);
            working.set(key, {
              ...record,
              divisionCode: item.divisionCode || null,
              captions: item.captions as Prisma.JsonValue,
              awardLabel:
                record.awardLabel === Prisma.DbNull
                  ? null
                  : (record.awardLabel as Prisma.JsonValue),
              createdAt: previous?.createdAt ?? now,
              updatedAt: now,
            });
            seen.add(key);
            result.imported++;
          } catch (error) {
            result.errors.push(rowError(n, error));
          }
        }
        result.errors.sort((a, b) => a.row - b.row);
        if (result.imported) {
          checkWorkingSize(working.values());
          if (separate)
            await this.saveDraft(
              id,
              [...working.values()].sort(
                (a, b) =>
                  (a.divisionCode ?? '').localeCompare(b.divisionCode ?? '') ||
                  a.place - b.place ||
                  a.sort - b.sort,
              ),
              actor,
              tx,
            );
          else await writeResults(tx, resultChanges(existing, writes));
          await tx.event.update({
            where: { id },
            data: { version: { increment: 1 }, updatedBy: actor.adminId },
          });
        }
        const resultRevision = result.imported
          ? (await this.readWorkspace(id, tx)).current.revision
          : current.revision;
        const receipt = await this.audit.write(
          {
            ...actor,
            action: 'event_results.import',
            resourceType: 'event_results',
            resourceId: id,
            before: { revision: current.revision },
            after: {
              revision: resultRevision,
              sourceRevision: current.revision,
              fileId,
              imported: result.imported,
              draftOnly: separate,
              resultRevision,
              issues: result.errors.map(({ row, code }) => ({ row, issue: code })),
            },
          },
          tx,
        );
        return { ...result, receiptId: receipt.id, createdAt: receipt.createdAt, resultRevision };
      },
      { isolationLevel: 'ReadCommitted', timeout: 120000 },
    );
  }
  async publicView(slug: string, lang: string) {
    const event = await this.db.client.event.findFirst({
      where: { slug, deletedAt: null, status: { in: ['PUBLISHED', 'ARCHIVED'] } },
    });
    if (!event) throw new BizException('NOT_FOUND');
    const [rows, locales, corrections] = await this.db.client.$transaction(
      [
        this.db.client.eventResult.findMany({
          where: { eventId: event.id, published: true },
          orderBy: [{ place: 'asc' }, { sort: 'asc' }, { id: 'asc' }],
        }),
        this.db.client.locale.findMany(),
        this.db.client.resultCorrection.findMany({
          where: { eventId: event.id },
          select: { reason: true, publishedAt: true },
          orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    const publication = await resultPublication(this.db.client, [event.id]);
    const shows = await this.review.showRefs(
      rows.map((row) => ({ ...row, seasonId: event.seasonId })),
      lang,
      locales,
      publication,
    );
    const teams = await this.review.teamRefs(
      event.id,
      rows.map((r) => r.teamId),
      lang,
      locales,
      publication,
    );
    const definitions = event.divisions as { code: string; name: unknown }[];
    const grouped = new Map<string, typeof rows>();
    for (const row of rows) {
      if (!teams.has(row.teamId)) continue;
      const group = grouped.get(row.divisionCode);
      if (group) group.push(row);
      else grouped.set(row.divisionCode, [row]);
    }
    const codes = [...grouped.keys()].sort(
      (a, b) =>
        definitions.findIndex((d) => d.code === a) - definitions.findIndex((d) => d.code === b),
    );
    const divisions = codes.map((code) => {
      const entries = grouped.get(code)!.map((r) => {
        const team = teams.get(r.teamId)!;
        return {
          ...(shows.has(r.id) ? { show: shows.get(r.id) } : {}),
          place: r.place,
          team,
          totalScore: Number(r.totalScore),
          award: r.award,
          awardLabel: resolveText(r.awardLabel, lang, locales).value,
          captions: (r.captions as unknown as ResultCaptionInputDto[]).map((c) => ({
            code: c.code,
            name: resolveText(c.name, lang, locales).value,
            score: c.score,
          })),
        };
      });
      return {
        code: code || null,
        name: code
          ? resolveText(definitions.find((d) => d.code === code)?.name, lang, locales).value || code
          : lang.startsWith('zh')
            ? '不分组别'
            : 'Overall',
        entries,
      };
    });
    return {
      event: {
        id: event.id,
        slug: event.slug,
        name: resolveText(event.name, lang, locales).value,
        startAt: event.startAt,
      },
      divisions,
      corrections,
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
