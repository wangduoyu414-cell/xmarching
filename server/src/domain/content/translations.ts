import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Providers } from '../../infra/providers';
import { TranslationProviderError } from '../../infra/translation-error';
import { Prisma, TranslationTask } from '../../generated/prisma/client';
import { Jobs } from '../../jobs/jobs';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { logger } from '../../common/logging';
import { resolveText } from '../../common/i18n';
import { pageResult } from '../../common/pagination';
import { Settings, businessDate } from '../site/settings';
import {
  TranslationMeta,
  TranslationFieldMeta,
  aggregateMeta,
  fieldMeta,
  translationStatus,
} from './translation-meta';
import {
  ContentRow,
  TextField,
  TRANSLATABLE,
  TranslatableType,
  TranslationStore,
  textFields,
  translatedColumns,
} from './translation-store';
import {
  TranslationInputDto,
  TranslationLocaleResultDto,
  TranslationOverviewQueryDto,
  TranslationReviewDto,
} from './translation.dto';
import { htmlStructure } from './translation-html';
import { RichText } from './rich-text';
interface TranslationConfig {
  autoTranslateOnPublish: boolean;
  maxCharsPerTask: number;
  dailyCharLimit: number;
}
interface TranslationPlan {
  targets: { locale: string; fields: TextField[] }[];
  metadata: Record<string, TranslationMeta>;
}
interface TaskResult {
  _claim?: string;
  _plan?: TranslationPlan;
  [locale: string]: TranslationLocaleResultDto | TranslationPlan | string | undefined;
}
function taskView(row: TranslationTask) {
  return {
    ...row,
    result: row.result
      ? Object.fromEntries(Object.entries(row.result).filter(([key]) => !key.startsWith('_')))
      : null,
  };
}
const resultJson = (value: TaskResult) => value as unknown as Prisma.InputJsonValue;
function reason(error: unknown) {
  return error instanceof Error &&
    [
      'STALE_SOURCE',
      'CONCURRENT_EDIT',
      'CONTENT_GONE',
      'HTML_CHANGED',
      'PROVIDER_RESPONSE',
      'PROVIDER_TIMEOUT',
      'AZURE_HTTP_401',
      'AZURE_HTTP_403',
      'AZURE_HTTP_429',
      'AZURE_FIELD_TOO_LONG',
      'ALIYUN_AUTH',
      'ALIYUN_ACCOUNT',
      'ALIYUN_LANGUAGE_PAIR',
      'ALIYUN_RATE_LIMIT',
      'ALIYUN_RESPONSE',
      'GLOSSARY_CHANGED',
    ].includes(error.message)
    ? error.message
    : 'PROVIDER_UNAVAILABLE';
}
async function bounded<T>(call: Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      call,
      new Promise<never>((_r, reject) => {
        timer = setTimeout(() => reject(new Error('PROVIDER_TIMEOUT')), 20000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
async function withProviderRetries<T>(call: () => Promise<T>) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await bounded(call());
    } catch (error) {
      if (attempt === 3 || (error instanceof TranslationProviderError && !error.retryable))
        throw error;
      await new Promise((resolve) => setTimeout(resolve, 100 * 2 ** attempt));
    }
  }
}
@Injectable()
export class Translations implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly providers: Providers,
    private readonly jobs: Jobs,
    private readonly store: TranslationStore,
    private readonly settings: Settings,
    private readonly audit: Audit,
    private readonly rich: RichText,
  ) {
    jobs.register('translation.run', () => this.processPending());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true') await this.jobs.schedule('translation.run', 60000);
  }
  async wake() {
    try {
      await this.jobs.kick('translation.run');
    } catch {
      logger.warn('Translation tasks remain queued for recovery');
    }
  }
  private async prepare(
    input: TranslationInputDto,
    actor: AuditActor | null,
    tx: Prisma.TransactionClient,
  ) {
    const def = this.store.definition(input.entityType);
    await this.store.get(input.entityType, input.entityId, tx);
    const locales = await tx.locale.findMany(),
      sourceLocale = locales.find((l) => l.isDefault)!.code;
    const targets =
      input.targetLocales === 'ALL_ENABLED'
        ? locales.filter((l) => l.enabled).map((l) => l.code)
        : input.targetLocales;
    if (targets.some((code) => !locales.some((l) => l.code === code)))
      throw new BizException('LOCALE_NOT_SUPPORTED');
    if (input.fields?.some((f) => !def.fields.includes(f)))
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'fields', message: 'Unknown translatable field' },
      ]);
    const row = await tx.translationTask.create({
      data: {
        id: ulid(),
        entityType: input.entityType,
        entityId: input.entityId,
        sourceLocale,
        targetLocales: targets.filter((t) => t !== sourceLocale),
        fields: input.fields?.length ? input.fields : Prisma.DbNull,
        overwrite: input.overwrite ?? false,
        status: 'QUEUED',
        requestedBy: actor?.adminId,
      },
    });
    await this.audit.write(
      {
        adminId: actor?.adminId ?? null,
        ip: actor?.ip ?? 'SYSTEM',
        ua: actor?.ua ?? 'SYSTEM',
        action: 'translation.run',
        resourceType: 'translation_tasks',
        resourceId: row.id,
        after: {
          entityType: input.entityType,
          entityId: input.entityId,
          targetLocales: row.targetLocales,
          fields: row.fields,
          overwrite: row.overwrite,
        },
      },
      tx,
    );
    return row;
  }
  async run(input: TranslationInputDto, actor: AuditActor) {
    const row = await this.db.client.$transaction((tx) => this.prepare(input, actor, tx));
    await this.wake();
    return taskView(row);
  }
  async prepareAuto(
    tx: Prisma.TransactionClient,
    type: TranslatableType,
    id: string,
    actor: AuditActor | null,
    fields?: string[],
  ) {
    const config = (await tx.siteSetting.findUniqueOrThrow({ where: { key: 'i18n.config' } }))
      .value as unknown as TranslationConfig;
    if (config.autoTranslateOnPublish)
      await this.prepare(
        { entityType: type, entityId: id, targetLocales: 'ALL_ENABLED', overwrite: false, fields },
        actor,
        tx,
      );
  }
  async task(id: string) {
    const row = await this.db.client.translationTask.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return taskView(row);
  }
  private selected(row: ContentRow, task: TranslationTask, locale: string) {
    const meta = (row.translationMeta ?? {}) as unknown as Record<string, TranslationMeta>;
    return textFields(row, this.store.definition(task.entityType as TranslatableType)).filter(
      (f) =>
        (!(task.fields as string[] | null)?.length ||
          (task.fields as string[]).includes(f.pattern)) &&
        f.value[task.sourceLocale]?.trim() &&
        (task.overwrite ||
          !f.value[locale]?.trim() ||
          (fieldMeta(meta[locale], f.path.join('.')).outdated &&
            fieldMeta(meta[locale], f.path.join('.')).reviewed === false)),
    );
  }
  async processPending() {
    const stale = new Date(Date.now() - 15 * 60000);
    const tasks = await this.db.client.translationTask.findMany({
      where: { OR: [{ status: 'QUEUED' }, { status: 'RUNNING', updatedAt: { lt: stale } }] },
      orderBy: { createdAt: 'asc' },
      take: 10,
    });
    for (const task of tasks) {
      const claim = ulid(),
        results = { ...((task.result ?? {}) as TaskResult), _claim: claim };
      const acquired = await this.db.client.translationTask.updateMany({
        where: { id: task.id, status: task.status, updatedAt: task.updatedAt },
        data: { status: 'RUNNING', result: resultJson(results) },
      });
      if (acquired.count) {
        try {
          await this.processTask(task, claim, results);
        } catch {
          const latest = await this.db.client.translationTask.findUniqueOrThrow({
            where: { id: task.id },
          });
          if ((latest.result as TaskResult)?._claim === claim)
            await this.db.client.translationTask.updateMany({
              where: { id: task.id, status: 'RUNNING', updatedAt: latest.updatedAt },
              data: { status: 'QUEUED' },
            });
          throw new Error('Translation task requires recovery');
        }
      }
    }
  }
  private async reserve(
    task: TranslationTask,
    claim: string,
    proposed: TranslationPlan,
    config: TranslationConfig,
  ) {
    return this.db.client.$transaction(
      async (tx) => {
        const day = 'translation-day:' + businessDate();
        await tx.$executeRaw`INSERT INTO sequences (name,value,created_at,updated_at) VALUES (${day},0,NOW(3),NOW(3)) ON DUPLICATE KEY UPDATE name=name`;
        const [daily] = await tx.$queryRaw<
          { value: bigint }[]
        >`SELECT value FROM sequences WHERE name=${day} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM translation_tasks WHERE id=${task.id} FOR UPDATE`;
        const current = await tx.translationTask.findUniqueOrThrow({ where: { id: task.id } });
        const state = (current.result ?? {}) as TaskResult;
        if (state._claim !== claim) return null;
        if (state._plan) return state._plan;
        const count = proposed.targets.reduce(
          (sum, t) =>
            sum + t.fields.reduce((n, f) => n + Array.from(f.value[task.sourceLocale]).length, 0),
          0,
        );
        if (
          current.charCount + count > config.maxCharsPerTask ||
          BigInt(daily.value) + BigInt(count) > BigInt(config.dailyCharLimit)
        )
          return null;
        await tx.sequence.update({
          where: { name: day },
          data: { value: BigInt(daily.value) + BigInt(count) },
        });
        await tx.translationTask.update({
          where: { id: task.id },
          data: {
            charCount: { increment: count },
            result: resultJson({ ...state, _plan: proposed }),
          },
        });
        return proposed;
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
  private async processTask(task: TranslationTask, claim: string, results: TaskResult) {
    const targets = task.targetLocales as string[],
      type = task.entityType as TranslatableType;
    let source: ContentRow;
    try {
      source = await this.store.get(type, task.entityId);
    } catch (error) {
      if (!(error instanceof BizException) || error.code !== 'NOT_FOUND') throw error;
      for (const locale of targets)
        if (!results[locale])
          results[locale] = { status: 'FAILED', fields: [], reason: 'CONTENT_GONE' };
      await this.finish(task, claim, results);
      return;
    }
    const pending = targets.filter((locale) => !results[locale]);
    const proposed = results._plan ?? {
      targets: pending.map((locale) => ({
        locale,
        fields: this.selected(source, task, locale).map((field) => ({
          ...field,
          value: {
            [task.sourceLocale]: field.value[task.sourceLocale],
            ...(field.value[locale] === undefined ? {} : { [locale]: field.value[locale] }),
          },
        })),
      })),
      metadata: (source.translationMeta ?? {}) as unknown as Record<string, TranslationMeta>,
    };
    const config = await this.settings.get<TranslationConfig>('i18n.config');
    const plan = await this.reserve(task, claim, proposed, config);
    if (!plan) {
      for (const locale of pending)
        results[locale] = { status: 'FAILED', fields: [], reason: 'CHAR_LIMIT' };
      await this.finish(task, claim, results);
      return;
    }
    results._plan = plan;
    const planned = plan.targets.filter((target) => pending.includes(target.locale));
    const glossary = await this.db.client.glossaryTerm.findMany({
      where: { sourceLocale: task.sourceLocale, enabled: true },
    });
    for (const { locale, fields } of planned) {
      let result: TranslationLocaleResultDto;
      try {
        if (!fields.length) result = { status: 'SKIPPED', fields: [] };
        else {
          const translated: { field: TextField; locale: string; text: string }[] = [];
          for (const rich of [false, true]) {
            const group = fields.filter((f) => f.rich === rich);
            if (!group.length) continue;
            const texts = group.map((f) => f.value[task.sourceLocale]);
            const terms = glossary
              .filter(
                (g) =>
                  texts.some((t) => t.includes(g.term)) &&
                  (g.translations as Record<string, string>)[locale],
              )
              .map((g) => ({
                source: g.term,
                target: (g.translations as Record<string, string>)[locale],
              }));
            const output = await withProviderRetries(() =>
              this.providers.translate.translate({
                texts,
                from: task.sourceLocale,
                to: locale,
                format: rich ? 'html' : 'text',
                glossary: terms,
              }),
            );
            if (
              !Array.isArray(output) ||
              output.length !== group.length ||
              output.some((t) => typeof t !== 'string' || !t.trim())
            )
              throw new Error('PROVIDER_RESPONSE');
            group.forEach((field, i) => {
              if (rich && htmlStructure(texts[i]) !== htmlStructure(output[i]))
                throw new Error('HTML_CHANGED');
              translated.push({
                field,
                locale,
                text: rich ? this.rich.clean(output[i]) : output[i],
              });
            });
          }
          await this.db.client.$transaction(
            async (tx) => {
              const current = await this.store.lock(type, task.entityId, tx);
              const currentFields = textFields(current, this.store.definition(type));
              for (const field of fields) {
                const now = currentFields.find(
                  (f) => JSON.stringify(f.path) === JSON.stringify(field.path),
                );
                if (!now || now.value[task.sourceLocale] !== field.value[task.sourceLocale])
                  throw new Error('STALE_SOURCE');
                if (now.value[locale] !== field.value[locale]) throw new Error('CONCURRENT_EDIT');
              }
              const metadata = (current.translationMeta ?? {}) as unknown as Record<
                  string,
                  TranslationMeta
                >,
                oldMeta = plan.metadata;
              if (JSON.stringify(metadata[locale]) !== JSON.stringify(oldMeta[locale]))
                throw new Error('CONCURRENT_EDIT');
              await tx.$queryRaw`SELECT id FROM translation_tasks WHERE id=${task.id} FOR UPDATE`;
              const owned = await tx.translationTask.findUniqueOrThrow({ where: { id: task.id } });
              if ((owned.result as TaskResult)?._claim !== claim)
                throw new Error('CONCURRENT_EDIT');
              const data = translatedColumns(current, translated);
              const detail: Record<string, TranslationFieldMeta> = { ...metadata[locale]?.fields };
              for (const field of currentFields)
                if (field.value[locale]?.trim())
                  detail[field.path.join('.')] ??= fieldMeta(
                    metadata[locale],
                    field.path.join('.'),
                  );
              for (const field of fields)
                detail[field.path.join('.')] = {
                  source: 'MACHINE',
                  reviewed: false,
                  outdated: false,
                  updatedAt: new Date().toISOString(),
                };
              data.translationMeta = { ...metadata, [locale]: aggregateMeta(detail) };
              const row = await this.store.write(
                type,
                task.entityId,
                current,
                data,
                tx,
                task.requestedBy,
              );
              result = { status: 'DONE', fields: [...new Set(fields.map((f) => f.pattern))] };
              results[locale] = result;
              await tx.translationTask.update({
                where: { id: task.id },
                data: { result: resultJson(results) },
              });
              await this.audit.write(
                {
                  adminId: task.requestedBy,
                  ip: 'SYSTEM',
                  ua: 'SYSTEM',
                  action: 'translation.write',
                  resourceType: this.store.definition(type).table,
                  resourceId: task.entityId,
                  after: { locale, fields: result.fields, taskId: task.id },
                },
                tx,
              );
              return row;
            },
            { isolationLevel: 'ReadCommitted' },
          );
          continue;
        }
      } catch (error) {
        const durable = await this.db.client.translationTask.findUniqueOrThrow({
          where: { id: task.id },
        });
        const committed = (durable.result as TaskResult)?.[locale] as
          TranslationLocaleResultDto | undefined;
        if (committed?.status === 'DONE') {
          results[locale] = committed;
          continue;
        }
        result = { status: 'FAILED', fields: [], reason: reason(error) };
      }
      results[locale] = result;
      await this.progress(task.id, claim, results);
    }
    if (
      targets.some(
        (locale) => (results[locale] as TranslationLocaleResultDto | undefined)?.status === 'DONE',
      )
    )
      await this.store.changed(type, await this.store.get(type, task.entityId));
    await this.finish(task, claim, results);
  }
  private async progress(id: string, claim: string, results: TaskResult, finished = false) {
    await this.db.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM translation_tasks WHERE id=${id} FOR UPDATE`;
      const row = await tx.translationTask.findUniqueOrThrow({ where: { id } });
      if ((row.result as TaskResult)?._claim !== claim) return;
      const values = Object.entries(results)
          .filter(([key]) => !key.startsWith('_'))
          .map(([, r]) => r as TranslationLocaleResultDto),
        failures = values.filter((r) => r.status === 'FAILED').length;
      await tx.translationTask.update({
        where: { id },
        data: {
          result: resultJson(
            finished
              ? Object.fromEntries(Object.entries(results).filter(([k]) => !k.startsWith('_')))
              : results,
          ),
          ...(finished
            ? {
                status: failures ? (failures === values.length ? 'FAILED' : 'PARTIAL') : 'DONE',
                finishedAt: new Date(),
              }
            : {}),
        },
      });
    });
  }
  private finish(task: TranslationTask, claim: string, results: TaskResult) {
    return this.progress(task.id, claim, results, true);
  }
  async review(input: TranslationReviewDto, actor: AuditActor) {
    if (!(await this.db.client.locale.findUnique({ where: { code: input.locale } })))
      throw new BizException('LOCALE_NOT_SUPPORTED');
    const row = await this.db.client.$transaction(
      async (tx) => {
        const old = await this.store.lock(input.entityType, input.entityId, tx),
          meta = (old.translationMeta ?? {}) as unknown as Record<string, TranslationMeta>;
        const detail: Record<string, TranslationFieldMeta> = { ...meta[input.locale]?.fields };
        for (const field of textFields(old, this.store.definition(input.entityType))) {
          if (field.value[input.locale]?.trim())
            detail[field.path.join('.')] = {
              ...fieldMeta(meta[input.locale], field.path.join('.')),
              reviewed: input.reviewed,
              updatedAt: new Date().toISOString(),
            };
        }
        const updated = await this.store.write(
          input.entityType,
          input.entityId,
          old,
          { translationMeta: { ...meta, [input.locale]: aggregateMeta(detail) } },
          tx,
          actor.adminId,
        );
        await this.audit.write(
          {
            ...actor,
            action: 'translation.review',
            resourceType: this.store.definition(input.entityType).table,
            resourceId: input.entityId,
            after: { locale: input.locale, reviewed: input.reviewed },
          },
          tx,
        );
        return updated;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.store.changed(input.entityType, row);
  }
  async overview(q: TranslationOverviewQueryDto) {
    const locales = await this.db.client.locale.findMany();
    if (!locales.some((l) => l.code === q.locale)) throw new BizException('LOCALE_NOT_SUPPORTED');
    if (q.sort) throw new BizException('VALIDATION_FAILED');
    const types = q.entityType ? [q.entityType] : (Object.keys(TRANSLATABLE) as TranslatableType[]);
    const items: {
      entityType: TranslatableType;
      entityId: string;
      title: string;
      status: string;
      updatedAt: Date;
    }[] = [];
    let total = 0;
    for (const type of types) {
      const def = this.store.definition(type);
      for await (const row of this.store.scan(type)) {
        const required = textFields(row, def).filter((f) => def.required.includes(f.pattern));
        const status = translationStatus(
          required.map((f) => f.value),
          row.translationMeta,
          locales.map((l) => ({ ...l, enabled: l.code === q.locale })),
        )[q.locale];
        if (status === 'REVIEWED' || (q.status && q.status !== status)) continue;
        if (total >= (q.page - 1) * q.pageSize && items.length < q.pageSize)
          items.push({
            entityType: type,
            entityId: String(row[def.key ?? 'id']),
            title: resolveText(row.title ?? row.name ?? row.label, q.locale, locales).value,
            status,
            updatedAt: row.updatedAt,
          });
        total++;
      }
    }
    return pageResult(items, total, q);
  }
}
