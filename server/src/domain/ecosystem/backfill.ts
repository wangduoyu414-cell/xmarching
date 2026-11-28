import { Injectable } from '@nestjs/common';
import { Workbook } from 'exceljs';
import { plainToInstance } from 'class-transformer';
import { isISO8601, validateSync } from 'class-validator';
import { createHash } from 'node:crypto';
import { ulid } from 'ulid';
import { BackfillBatch, Prisma, TeamType } from '../../generated/prisma/client';
import { GraphAccess, GraphTx, graphYear } from './graph-access';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { Providers } from '../../infra/providers';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { sha256 } from '../../common/crypto';
import { workbook, XLSX_MIME } from '../../common/exports';
import { pageResult } from '../../common/pagination';
import { schoolRecord } from './school-access';
import { PlanListQueryDto } from './shared.dto';
import {
  BackfillInputDto,
  BackfillSettingInputDto,
  BackfillBatchDto,
  BackfillRowDto,
  CreditInputDto,
} from './graph.dto';
import { ResultInputDto } from '../results/result.dto';

export const BACKFILL_COLUMNS = {
  TEAMS: ['slug', 'name', 'country', 'city', 'type', 'foundedYear'],
  EVENTS: ['slug', 'name', 'seasonYear', 'startAt', 'endAt', 'country', 'city', 'timezone'],
  SHOWS: ['teamSlug', 'seasonYear', 'title'],
  RESULTS: ['eventSlug', 'teamSlug', 'divisionCode', 'place', 'totalScore', 'award', 'showId'],
  CREDITS: ['showId', 'subjectType', 'subjectId', 'nameText', 'role'],
} as const;
type Kind = keyof typeof BACKFILL_COLUMNS;
type RecordRow = { row: number; values: Record<string, string>; error?: string };
type Prepared = { key: string; row: BackfillRowDto; insert?: () => Promise<unknown> };
const validKind = (kind: string): kind is Kind => Object.hasOwn(BACKFILL_COLUMNS, kind);
class BackfillRowError extends Error {}
const invalid = (message: string): never => {
  throw new BackfillRowError(message);
};
const previewKey = (rows: BackfillRowDto[]) =>
  JSON.stringify(rows.map((r) => [r.row, r.action, r.entityId ?? null, r.summary, r.errors]));
const batchView = (r: BackfillBatch): BackfillBatchDto => ({
  id: r.id,
  kind: r.kind,
  fileId: r.fileId,
  status: r.status as BackfillBatchDto['status'],
  rows: r.preview as unknown as BackfillRowDto[],
  createdBy: r.createdBy,
  createdAt: r.createdAt.toISOString(),
});

export async function parseBackfill(bytes: Buffer, kind: Kind): Promise<RecordRow[]> {
  const book = new Workbook();
  try {
    await book.xlsx.load(bytes as unknown as Parameters<typeof book.xlsx.load>[0]);
  } catch {
    throw new BizException('VALIDATION_FAILED', 400, {
      field: 'fileId',
      message: '无效的 Excel 文件',
    });
  }
  const sheet = book.worksheets[0],
    columns = BACKFILL_COLUMNS[kind];
  if (
    !sheet ||
    columns.some((name, i) => sheet.getRow(1).getCell(i + 1).value !== name) ||
    sheet.columnCount > columns.length
  )
    throw new BizException('VALIDATION_FAILED', 400, {
      field: 'fileId',
      message: '请使用对应类型的补录模板',
    });
  if (sheet.rowCount > 501) throw new BizException('EXPORT_TOO_LARGE');
  const rows: RecordRow[] = [];
  for (let n = 2; n <= sheet.rowCount; n++) {
    const row = sheet.getRow(n);
    if (!row.hasValues) continue;
    const record: RecordRow = { row: n, values: {} };
    columns.forEach((key, i) => {
      const value = row.getCell(i + 1).value;
      if (value !== null && typeof value !== 'string' && typeof value !== 'number')
        record.error = '仅接受文本和数字；日期请填 ISO 文本，不能使用公式、链接或富文本';
      else {
        const text = value == null ? '' : String(value).trim();
        if (text.length > 1024) record.error = '单元格不能超过 1024 字符';
        record.values[key] = text;
      }
    });
    rows.push(record);
  }
  return rows;
}

@Injectable()
export class Backfill {
  constructor(
    private readonly access: GraphAccess,
    private readonly files: Files,
    private readonly providers: Providers,
  ) {}
  async settings(p?: Principal) {
    const read = async (tx: GraphTx) => {
      if (!p) await this.access.feature(tx);
      const r = await tx.backfillSetting.findUniqueOrThrow({ where: { id: 'global' } });
      return {
        ...schoolRecord(r),
        yearFrom: r.yearFrom,
        yearTo: r.yearTo,
        eventSlugs: r.eventSlugs as string[],
        ...(r.note ? { note: r.note } : {}),
      };
    };
    return p
      ? this.access.run(p, read, 'ecosystem_graph', false)
      : this.access.db.client.$transaction(read);
  }
  async saveSettings(p: Principal, input: BackfillSettingInputDto, actor: AuditActor) {
    graphYear(input.yearFrom, input.yearTo);
    if (
      input.eventSlugs.some((s) => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) || s.length > 80) ||
      new Set(input.eventSlugs).size !== input.eventSlugs.length
    )
      throw new BizException('VALIDATION_FAILED');
    await this.access.run(p, async (tx) => {
      const before = await tx.backfillSetting.findUniqueOrThrow({ where: { id: 'global' } });
      const after = await tx.backfillSetting.update({
        where: { id: 'global' },
        data: { ...input, version: { increment: 1 } },
      });
      await this.access.log(
        tx,
        p,
        actor,
        'backfill.settings',
        'backfill_settings',
        'global',
        before,
        after,
      );
    });
    return this.settings(p);
  }
  async template(p: Principal, kind: string) {
    await this.access.run(p, async () => undefined, 'ecosystem_graph', false);
    if (!validKind(kind)) throw new BizException('VALIDATION_FAILED');
    return workbook([...BACKFILL_COLUMNS[kind]], []);
  }
  async create(p: Principal, input: BackfillInputDto, actor: AuditActor) {
    const file = await this.access.run(p, async (tx) => {
      const f = await this.files.reference(tx, p, input.fileId, ['RESULT_IMPORT']);
      if (
        f.ownerId !== p.id ||
        f.bucket !== 'PRIVATE' ||
        f.mime !== XLSX_MIME ||
        f.size > 5 * 1024 * 1024
      )
        throw new BizException('FILE_NOT_READY');
      return f;
    });
    const bytes = await this.providers.storage.readRange(
      'PRIVATE',
      file.objectKey,
      0,
      file.size - 1,
    );
    const records = await parseBackfill(bytes, input.kind);
    return this.access.run(p, async (tx) => {
      await this.files.reference(tx, p, input.fileId, ['RESULT_IMPORT']);
      const row = await tx.backfillBatch.create({
        data: {
          id: ulid(),
          kind: input.kind,
          fileId: input.fileId,
          contentHash: createHash('sha256').update(bytes).digest('hex'),
          records: records as unknown as Prisma.InputJsonValue,
          preview: [],
          createdBy: p.id,
        },
      });
      await this.access.log(tx, p, actor, 'backfill.create', 'backfill_batches', row.id, null, {
        kind: row.kind,
        fileId: row.fileId,
        rows: records.length,
      });
      return batchView(row);
    });
  }
  async list(p: Principal, q: PlanListQueryDto) {
    return this.access.run(
      p,
      async (tx) => {
        const where = { status: q.status, kind: q.targetType };
        const [rows, total] = await Promise.all([
          tx.backfillBatch.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: q.pageSize,
            skip: (q.page - 1) * q.pageSize,
          }),
          tx.backfillBatch.count({ where }),
        ]);
        return pageResult(rows.map(batchView), total, q);
      },
      'ecosystem_graph',
      false,
    );
  }
  async detail(p: Principal, id: string) {
    return this.access.run(
      p,
      async (tx) => batchView(await this.row(tx, id)),
      'ecosystem_graph',
      false,
    );
  }
  private async row(tx: GraphTx, id: string) {
    const row = await tx.backfillBatch.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  private async prepare(
    tx: GraphTx,
    kind: Kind,
    record: RecordRow,
    actorId: string,
  ): Promise<Prepared> {
    const v = record.values;
    const text = (key: string, max = 200, optional = false) => {
      const value = v[key] ?? '';
      if ((!value && !optional) || value.length > max) invalid(key + ' 必填且长度不能超过 ' + max);
      return value;
    };
    const slug = (key: string) => {
      const value = text(key, 80);
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) || value.length < 3)
        invalid(key + ' 格式不正确');
      return value;
    };
    const year = (key: string) => {
      const value = Number(text(key, 4));
      if (!Number.isInteger(value) || value < 1900 || value > 2200) invalid(key + ' 年份不正确');
      return value;
    };
    const season = async () =>
      (await tx.season.findFirst({ where: { year: year('seasonYear'), deletedAt: null } })) ??
      invalid('赛季不存在，请先在赛季管理中建立');
    const team = async () =>
      (await tx.team.findFirst({
        where: { slug: slug('teamSlug'), deletedAt: null, mergedIntoId: null },
      })) ?? invalid('乐团不存在或已合并');
    const country = async () => {
      const code = text('country', 2).toUpperCase();
      if (!(await tx.country.findUnique({ where: { code } }))) invalid('国家代码不存在');
      return code;
    };
    const result = (
      key: string,
      summary: string,
      existing: { id: string } | null,
      insert: (id: string) => Promise<unknown>,
    ): Prepared => {
      const id =
        existing?.id ??
        '0' +
          sha256('backfill:' + kind + ':' + key)
            .slice(0, 25)
            .toUpperCase();
      return {
        key,
        row: {
          row: record.row,
          action: existing ? 'SKIP' : 'CREATE',
          entityId: id,
          summary: (existing ? '已存在，保留原记录：' : '新建草稿：') + summary.slice(0, 170),
          errors: [],
        },
        insert: existing ? undefined : () => insert(id),
      };
    };
    if (record.error) invalid(record.error);
    if (kind === 'TEAMS') {
      const key = slug('slug'),
        name = text('name', 200),
        code = await country(),
        type = (text('type', 30, true) || 'OTHER') as TeamType;
      if (!Object.values(TeamType).includes(type)) invalid('乐团类型不正确');
      const foundedYear = v.foundedYear ? year('foundedYear') : null;
      return result(key, name, await tx.team.findUnique({ where: { slug: key } }), (id) =>
        tx.team.create({
          data: {
            id,
            slug: key,
            name: { 'zh-CN': name },
            country: code,
            city: { 'zh-CN': text('city', 100, true) },
            type,
            foundedYear,
            socials: [],
            status: 'DRAFT',
            createdBy: actorId,
            updatedBy: actorId,
          },
        }),
      );
    }
    if (kind === 'EVENTS') {
      const key = slug('slug'),
        name = text('name'),
        s = await season(),
        code = await country(),
        timezone = text('timezone', 40) || 'Asia/Shanghai';
      try {
        new Intl.DateTimeFormat('en', { timeZone: timezone });
      } catch {
        invalid('时区不正确');
      }
      for (const key of ['startAt', 'endAt'])
        if (!isISO8601(text(key, 40), { strict: true })) invalid(key + ' 必须为 ISO 日期');
      const startAt = new Date(text('startAt', 40)),
        endAt = new Date(text('endAt', 40));
      if (!Number.isFinite(+startAt) || !Number.isFinite(+endAt) || endAt < startAt)
        invalid('开始和结束日期不正确');
      return result(key, name, await tx.event.findUnique({ where: { slug: key } }), (id) =>
        tx.event.create({
          data: {
            id,
            slug: key,
            name: { 'zh-CN': name },
            seasonId: s.id,
            startAt,
            endAt,
            timezone,
            country: code,
            city: { 'zh-CN': text('city', 100, true) },
            summary: {},
            description: {},
            venue: {},
            divisions: [],
            priceOverrides: {},
            allowInvitationLetter: false,
            notes: {},
            featured: false,
            status: 'DRAFT',
            seo: {},
            createdBy: actorId,
            updatedBy: actorId,
          },
        }),
      );
    }
    if (kind === 'SHOWS') {
      const t = await team(),
        s = await season(),
        name = text('title');
      const key = t.id + ':' + s.id + ':' + name;
      const existing = await tx.show.findFirst({
        where: {
          teamId: t.id,
          seasonId: s.id,
          OR: [
            { sourceKey: 'backfill:' + sha256(key) },
            { title: { path: '$."zh-CN"', equals: name } },
          ],
        },
      });
      return result(key, name, existing, (id) =>
        tx.show.create({
          data: {
            id,
            teamId: t.id,
            seasonId: s.id,
            title: { 'zh-CN': name },
            source: 'IMPORT',
            sourceKey: 'backfill:' + sha256(key),
            status: 'DRAFT',
          },
        }),
      );
    }
    if (kind === 'RESULTS') {
      const t = await team(),
        event =
          (await tx.event.findFirst({ where: { slug: slug('eventSlug'), deletedAt: null } })) ??
          invalid('赛事不存在');
      const input = plainToInstance(ResultInputDto, {
        teamId: t.id,
        divisionCode: v.divisionCode || '',
        place: Number(text('place', 10)),
        totalScore: Number(text('totalScore', 12)),
        captions: [],
        ...(v.award ? { award: v.award } : {}),
        ...(v.showId ? { showId: v.showId } : {}),
      });
      if (validateSync(input).length) invalid('名次、分数、奖项或节目编号不正确');
      if (
        input.divisionCode &&
        !(event.divisions as { code: string }[]).some((d) => d.code === input.divisionCode)
      )
        invalid('赛事组别不存在');
      if (
        input.showId &&
        !(await tx.show.findFirst({
          where: {
            id: input.showId,
            teamId: t.id,
            seasonId: event.seasonId,
            deletedAt: null,
            mergedIntoId: null,
          },
        }))
      )
        invalid('节目与赛事赛季或乐团不一致');
      const key = { eventId: event.id, divisionCode: input.divisionCode ?? '', teamId: t.id };
      return result(
        JSON.stringify(key),
        v.teamSlug + ' / ' + v.eventSlug,
        await tx.eventResult.findUnique({ where: { eventId_divisionCode_teamId: key } }),
        (id) =>
          tx.eventResult.create({
            data: {
              id,
              ...key,
              place: input.place,
              totalScore: input.totalScore,
              award: input.award,
              captions: [],
              showId: input.showId,
              published: false,
            },
          }),
      );
    }
    const input = plainToInstance(CreditInputDto, {
      showId: text('showId', 26),
      subjectType: text('subjectType', 16),
      ...(v.subjectId ? { subjectId: v.subjectId } : {}),
      ...(v.nameText ? { nameText: v.nameText } : {}),
      role: text('role', 40),
    });
    if (validateSync(input).length) invalid('署名角色或主体类型不正确');
    if (
      !(await tx.show.findFirst({
        where: { id: input.showId, deletedAt: null, mergedIntoId: null },
      }))
    )
      invalid('节目不存在');
    if (input.subjectType === 'NAME_ONLY') {
      if (!input.nameText || input.subjectId) invalid('待认领署名只填写姓名');
    } else {
      if (!input.subjectId || input.nameText) invalid('已知署名主体只填写主体编号');
      const exists =
        input.subjectType === 'PERSON'
          ? await tx.person.findFirst({
              where: { id: input.subjectId, deletedAt: null, mergedIntoId: null },
            })
          : await tx.organization.findFirst({
              where: { id: input.subjectId, deletedAt: null, mergedIntoId: null },
            });
      if (!exists) invalid('署名主体不存在');
    }
    const key = {
      showId: input.showId,
      subjectType: input.subjectType,
      subjectId: input.subjectId ?? null,
      nameText: input.nameText ?? null,
      role: input.role,
    };
    return result(
      JSON.stringify(key),
      input.nameText ?? input.subjectId!,
      await tx.credit.findFirst({ where: key }),
      (id) =>
        tx.credit.create({
          data: { id, ...key, status: 'INVITED', initiatedBy: 'ADMIN', initiatorUserId: actorId },
        }),
    );
  }
  async review(p: Principal, id: string, commit: boolean, actor: AuditActor) {
    return this.access.run(p, async (tx) => {
      const before = await this.row(tx, id);
      if (before.status === 'COMMITTED') return batchView(before);
      if (!validKind(before.kind)) throw new BizException('VALIDATION_FAILED');
      if (commit && before.status !== 'PREVIEWED')
        throw new BizException('INVALID_STATE_TRANSITION');
      const prepared: Prepared[] = [],
        seen = new Map<string, string>();
      for (const record of before.records as unknown as RecordRow[]) {
        try {
          const item = await this.prepare(tx, before.kind, record, p.id);
          if (seen.has(item.key)) {
            item.row = {
              ...item.row,
              action: 'SKIP',
              entityId: seen.get(item.key),
              summary: '文件内重复，保留首行',
            };
            item.insert = undefined;
          } else seen.set(item.key, item.row.entityId!);
          prepared.push(item);
        } catch (error) {
          if (!(error instanceof BackfillRowError)) throw error;
          prepared.push({
            key: String(record.row),
            row: {
              row: record.row,
              action: 'ERROR',
              summary: '需要修正',
              errors: [error.message.slice(0, 200)],
            },
          });
        }
      }
      const preview = prepared.map((r) => r.row);
      if (commit) {
        if (preview.some((r) => r.action === 'ERROR'))
          throw new BizException('VALIDATION_FAILED', 400, { message: '请修正错误行后重新上传' });
        if (previewKey(before.preview as unknown as BackfillRowDto[]) !== previewKey(preview))
          throw new BizException('VERSION_CONFLICT', 409, {
            message: '关联资料已变化，请重新预览',
          });
        for (const row of prepared) if (row.insert) await row.insert();
      }
      const after = await tx.backfillBatch.update({
        where: { id },
        data: {
          preview: preview as unknown as Prisma.InputJsonValue,
          status: commit ? 'COMMITTED' : 'PREVIEWED',
          version: { increment: 1 },
        },
      });
      await this.access.log(
        tx,
        p,
        actor,
        commit ? 'backfill.commit' : 'backfill.preview',
        'backfill_batches',
        id,
        { status: before.status },
        {
          status: after.status,
          rows: preview.length,
          errors: preview.filter((r) => r.action === 'ERROR').length,
        },
      );
      return batchView(after);
    });
  }
}
