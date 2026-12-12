import { assertEditorFields } from '../content/editor-policy';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Prisma, Product } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { LText, validateLText } from '../../common/i18n';
import { pageResult, parseSort } from '../../common/pagination';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { ContentPresentation } from '../content/presentation';
import { RichText } from '../content/rich-text';
import { TranslationStore, TRANSLATABLE, textFields } from '../content/translation-store';
import { Translations } from '../content/translations';
import { manualTranslationMeta, TranslationMeta, aggregateMeta } from '../content/translation-meta';
import { ProductInputDto, ProductPatchDto, AdminProductQueryDto } from './product.dto';
import { ProductSpec, specKey } from './specs';
const flatten = (row: Record<string, unknown>) =>
  Object.fromEntries(textFields(row, TRANSLATABLE.PRODUCT).map((f) => [f.path.join('.'), f.value]));
function previousTranslations(old: Product | null, specs: ProductSpec[]) {
  const prev = (old?.specs ?? []) as unknown as ProductSpec[],
    meta = structuredClone(old?.translationMeta ?? {}) as unknown as Record<
      string,
      TranslationMeta
    >;
  for (const value of Object.values(meta))
    if (value.fields) {
      const fields = Object.fromEntries(
        Object.entries(value.fields).filter(([k]) => !k.startsWith('specs.')),
      );
      prev.forEach((s, i) => {
        const target = specs.findIndex((n) => n.code === s.code);
        if (target < 0) return;
        const name = value.fields?.[`specs.${i}.name`];
        if (name) fields[`specs.${target}.name`] = name;
        s.values.forEach((v, j) => {
          const dest = specs[target].values.findIndex((n) => n.code === v.code),
            state = value.fields?.[`specs.${i}.values.${j}.name`];
          if (dest >= 0 && state) fields[`specs.${target}.values.${dest}.name`] = state;
        });
      });
      Object.assign(value, aggregateMeta(fields, value.updatedAt));
    }
  return {
    meta,
    before: flatten({
      ...old,
      specs: specs.map((s) => {
        const found = prev.find((v) => v.code === s.code);
        return {
          ...found,
          name: found?.name ?? {},
          values: s.values.map((v) => found?.values.find((n) => n.code === v.code) ?? { name: {} }),
        };
      }),
    }),
  };
}
@Injectable()
export class Products {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly files: Files,
    private readonly rich: RichText,
    private readonly presentation: ContentPresentation,
    private readonly changes: TranslationStore,
    private readonly translations: Translations,
  ) {}
  async row(id: string, tx: Prisma.TransactionClient = this.db.client, lock = false) {
    if (lock) await tx.$queryRaw`SELECT id FROM products WHERE id=${id} FOR UPDATE`;
    const row = await tx.product.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  async view(row: Product) {
    return {
      ...row,
      images: await Promise.all(
        (row.images as string[]).map((id) => this.presentation.fileRef(id)),
      ),
      ...(await this.presentation.metadata(row, [row.name])),
    };
  }
  async detail(id: string) {
    return this.view(await this.row(id));
  }
  async list(q: AdminProductQueryDto) {
    const def = await this.db.client.locale.findFirstOrThrow({ where: { isDefault: true } });
    const low =
      q.lowStock === undefined
        ? null
        : await this.db.client.productSku.findMany({
            where: { stock: { lte: 5 } },
            select: { productId: true },
            distinct: ['productId'],
          });
    const where: Prisma.ProductWhereInput = {
      deletedAt: q.deleted ? { not: null } : null,
      status: q.status,
      categoryId: q.categoryId,
      ...(q.badge ? { badges: { array_contains: [q.badge] } } : {}),
      ...(low
        ? {
            id: q.lowStock
              ? { in: low.map((r) => r.productId) }
              : { notIn: low.map((r) => r.productId) },
          }
        : {}),
      ...(q.q
        ? {
            OR: [
              { name: { path: `$."${def.code}"`, string_contains: q.q } },
              { name: { path: '$.en', string_contains: q.q } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.client.product.findMany({
        where,
        orderBy: parseSort(q.sort, ['sort', 'createdAt', 'salesCount', 'minPriceBase'], 'sort'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.product.count({ where }),
    ]);
    return pageResult(await Promise.all(rows.map((r) => this.view(r))), total, q);
  }
  private async references(
    tx: Prisma.TransactionClient,
    categoryId: string,
    images: string[],
    p: Principal,
    retainedIds: readonly string[] = [],
  ) {
    await tx.$queryRaw`SELECT id FROM product_categories WHERE id=${categoryId} FOR UPDATE`;
    const category = await tx.productCategory.findFirst({
      where: { id: categoryId, deletedAt: null },
    });
    if (!category)
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'categoryId', message: 'Existing category required' },
      ]);
    const ids: string[] = [];
    for (const id of images) {
      const f = await this.files.reference(tx, p, id, ['CONTENT_IMAGE'], retainedIds);
      if (f.bucket !== 'PUBLIC' || !f.mime.startsWith('image/'))
        throw new BizException('FILE_NOT_READY');
      ids.push(f.id);
    }
    if (!ids.length || new Set(ids).size !== ids.length)
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'images', message: 'At least one distinct image required' },
      ]);
    return { categoryId: category.id, images: ids };
  }
  async save(
    input: ProductInputDto | ProductPatchDto,
    p: Principal,
    actor: AuditActor,
    id?: string,
  ) {
    assertEditorFields(p, 'product', input);
    const locales = await this.db.client.locale.findMany(),
      raw = Object.fromEntries(
        Object.entries(input).filter(([key, value]) => key !== 'version' && value !== undefined),
      );
    for (const [key, value] of Object.entries(raw))
      if (value === null && key !== 'subtitle') throw new BizException('VALIDATION_FAILED');
    for (const f of textFields(raw, TRANSLATABLE.PRODUCT))
      validateLText(f.value, locales, false, f.path.join('.'));
    let result: { row: Product; old: Product | null };
    try {
      result = await this.db.client.$transaction(
        async (tx) => {
          const old = id ? await this.row(id, tx, true) : null;
          if (old?.deletedAt) throw new BizException('INVALID_STATE_TRANSITION');
          if (old && old.version !== (input as ProductPatchDto).version)
            throw new BizException('VERSION_CONFLICT', 409, { version: old.version });
          const next: Record<string, unknown> = { ...old, ...raw };
          for (const field of ['name', 'subtitle', 'description'])
            next[field] =
              raw[field] === null ||
              (field === 'subtitle' && raw[field] === undefined && old?.subtitle == null)
                ? null
                : {
                    ...((old?.[field as 'name' | 'subtitle' | 'description'] ?? {}) as LText),
                    ...((raw[field] ?? {}) as LText),
                  };
          next.description = this.rich.localized(next.description as LText);
          validateLText(next.name, locales, true, 'name');
          const prevSeo = (old?.seo ?? {}) as Record<string, LText>,
            seo = (raw.seo ?? {}) as Record<string, LText>;
          next.seo = {
            title: { ...prevSeo.title, ...seo.title },
            description: { ...prevSeo.description, ...seo.description },
          };
          const oldSpecs = (old?.specs ?? []) as unknown as ProductSpec[],
            specs = (input.specs ?? oldSpecs).map((s) => {
              const previous = oldSpecs.find((n) => n.code === s.code);
              return {
                ...s,
                name: { ...previous?.name, ...s.name },
                values: s.values.map((v) => ({
                  ...v,
                  name: { ...previous?.values.find((n) => n.code === v.code)?.name, ...v.name },
                })),
              };
            });
          next.specs = specs;
          for (const spec of specs) {
            validateLText(spec.name, locales, true, 'specs.' + spec.code + '.name');
            for (const value of spec.values)
              validateLText(
                value.name,
                locales,
                true,
                'specs.' + spec.code + '.values.' + value.code + '.name',
              );
          }
          if (old)
            for (const sku of await tx.productSku.findMany({ where: { productId: old.id } }))
              specKey(specs, sku.specValues as Record<string, string>);
          Object.assign(
            next,
            await this.references(
              tx,
              next.categoryId as string,
              next.images as string[],
              p,
              (old?.images ?? []) as string[],
            ),
          );
          next.sort ??= 0;
          const previous = previousTranslations(old, specs),
            after = flatten(next),
            data: Record<string, unknown> = {
              ...next,
              translationMeta: manualTranslationMeta(
                previous.before,
                after,
                [...new Set([...Object.keys(previous.before), ...Object.keys(after)])],
                previous.meta,
                locales,
              ),
              updatedBy: actor.adminId,
            };
          for (const key of [
            'id',
            'createdAt',
            'updatedAt',
            'createdBy',
            'deletedAt',
            'version',
            'status',
            'minPriceBase',
            'salesCount',
          ])
            delete data[key];
          if (data.subtitle === null) data.subtitle = Prisma.DbNull;
          const row = old
            ? await tx.product.update({
                where: { id },
                data: { ...data, version: { increment: 1 } } as Prisma.ProductUpdateInput,
              })
            : await tx.product.create({
                data: {
                  ...data,
                  id: ulid(),
                  createdBy: actor.adminId,
                  status: 'DRAFT',
                  minPriceBase: 0,
                  salesCount: 0,
                } as Prisma.ProductCreateInput,
              });
          await this.audit.write(
            {
              ...actor,
              action: old ? 'product.update' : 'product.create',
              resourceType: 'products',
              resourceId: row.id,
              before: old ?? undefined,
              after: row,
            },
            tx,
          );
          return { row, old };
        },
        { isolationLevel: 'ReadCommitted' },
      );
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new BizException('SLUG_TAKEN');
      throw e;
    }
    if (result.old) await this.changes.changed('PRODUCT', result.old);
    await this.changes.changed('PRODUCT', result.row);
    return this.view(result.row);
  }
  async action(
    id: string,
    action: 'on-sale' | 'off-sale' | 'delete' | 'restore',
    p: Principal,
    actor: AuditActor,
  ) {
    const row = await this.db.client.$transaction(
      async (tx) => {
        const old = await this.row(id, tx, true);
        if (action === 'restore' ? !old.deletedAt : !!old.deletedAt)
          throw new BizException('INVALID_STATE_TRANSITION');
        if (action === 'on-sale' || (action === 'restore' && old.status === 'ON_SALE')) {
          await this.references(tx, old.categoryId, old.images as string[], p);
          validateLText(old.name, await tx.locale.findMany(), true, 'name');
          if (!(await tx.productSku.count({ where: { productId: old.id, enabled: true } })))
            throw new BizException('VALIDATION_FAILED', 400, [
              { field: 'skus', message: 'At least one enabled SKU required' },
            ]);
        }
        const saved = await tx.product.update({
          where: { id },
          data: {
            ...(action === 'on-sale'
              ? { status: 'ON_SALE' }
              : action === 'off-sale'
                ? { status: 'OFF_SALE' }
                : action === 'delete'
                  ? { deletedAt: new Date() }
                  : { deletedAt: null }),
            version: { increment: 1 },
            updatedBy: actor.adminId,
          },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'product.' + action,
            resourceType: 'products',
            resourceId: id,
            before: old,
            after: saved,
          },
          tx,
        );
        if (action === 'on-sale') await this.translations.prepareAuto(tx, 'PRODUCT', id, actor);
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changes.changed('PRODUCT', row);
    await this.translations.wake();
    return this.view(row);
  }
  async sort(items: { id: string; sort: number }[], actor: AuditActor) {
    const rows = await this.db.client.$transaction(
      async (tx) => {
        const result: Product[] = [];
        for (const item of [...items].sort((a, b) => a.id.localeCompare(b.id))) {
          const old = await this.row(item.id, tx, true);
          if (old.deletedAt) throw new BizException('NOT_FOUND');
          result.push(
            await tx.product.update({
              where: { id: item.id },
              data: { sort: item.sort, version: { increment: 1 }, updatedBy: actor.adminId },
            }),
          );
        }
        await this.audit.write(
          { ...actor, action: 'product.sort', resourceType: 'products', after: { items } },
          tx,
        );
        return result;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    for (const row of rows) await this.changes.changed('PRODUCT', row);
  }
}
