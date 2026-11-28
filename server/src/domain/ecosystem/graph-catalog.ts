import { Jobs } from '../../jobs/jobs';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Person, Prisma } from '../../generated/prisma/client';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Principal } from '../auth/sessions';
import { lockAccount } from '../auth/account-state';
import { RichText } from '../content/rich-text';
import { Files } from '../files/files';
import {
  GraphAccess,
  GraphKind,
  GraphTx,
  graphFeature,
  graphPermission,
  graphText,
} from './graph-access';
import { schoolRecord } from './school-access';
import { policyMinor } from './policies';
import { PlanListQueryDto } from './shared.dto';
import { PersonSelfPatchDto } from './graph.dto';

type Row = {
  id: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  status: string;
  mergedIntoId: string | null;
} & Record<string, unknown>;
// Same bounded delegate pattern as the existing CMS catalog; all input fields are allowlisted below.
interface Delegate {
  findUnique(args: object): Promise<Row | null>;
  findFirst(args: object): Promise<Row | null>;
  findMany(args: object): Promise<Row[]>;
  count(args: object): Promise<number>;
  create(args: object): Promise<Row>;
  update(args: object): Promise<Row>;
}
const model = {
  people: 'person',
  shows: 'show',
  music: 'musicPiece',
  orgs: 'organization',
} as const;
const fields: Record<GraphKind, string[]> = {
  people: [
    'slug',
    'displayName',
    'names',
    'avatarFileId',
    'bio',
    'country',
    'city',
    'visibility',
    'isMinor',
  ],
  shows: ['teamId', 'seasonId', 'title', 'theme', 'description', 'coverFileId', 'bpm'],
  music: ['title', 'composer', 'arranger', 'publisher', 'rightsStatus', 'note'],
  orgs: [
    'slug',
    'name',
    'type',
    'categories',
    'regionCode',
    'city',
    'logoFileId',
    'intro',
    'website',
  ],
};
const readonlyFields: Record<GraphKind, string[]> = {
  people: ['userId', 'expertId', 'mergedIntoId'],
  shows: ['source', 'mergedIntoId'],
  music: [],
  orgs: [
    'claimStatus',
    'membershipStatus',
    'foundingPartner',
    'foundingPartnerUntil',
    'foundingBenefits',
    'foundingObligations',
    'partnerId',
    'baseId',
    'payoutStatus',
    'mergedIntoId',
  ],
};
@Injectable()
export class GraphCatalog {
  constructor(
    readonly access: GraphAccess,
    private readonly files: Files,
    private readonly rich: RichText,
    private readonly jobs: Jobs,
  ) {}
  async searchChanged(kind: GraphKind, id: string) {
    const type = { people: 'PERSON', shows: 'SHOW', orgs: 'ORG', music: null }[kind];
    if (type) await this.jobs.kick('search.sync', { type, id });
  }
  store(tx: GraphTx, kind: GraphKind) {
    return (tx as unknown as Record<string, Delegate>)[model[kind]];
  }
  view(kind: GraphKind, row: Row, publicView = false) {
    return {
      ...schoolRecord(row),
      status: row.status,
      ...Object.fromEntries(
        [...fields[kind], ...readonlyFields[kind]]
          .filter(
            (k) =>
              row[k] !== null &&
              row[k] !== undefined &&
              !(
                publicView &&
                (k === 'userId' ||
                  (kind === 'orgs' &&
                    readonlyFields.orgs.includes(k) &&
                    !['claimStatus', 'foundingPartner'].includes(k)))
              ),
          )
          .map((k) => [k, row[k] instanceof Date ? row[k].toISOString() : row[k]]),
      ),
      ...(publicView && kind === 'orgs'
        ? {
            foundingPartner:
              row.foundingPartner === true &&
              row.foundingPartnerUntil instanceof Date &&
              row.foundingPartnerUntil > new Date(),
          }
        : {}),
    };
  }
  async row(tx: GraphTx, kind: GraphKind, id: string, follow = true): Promise<Row> {
    const seen = new Set<string>();
    while (!seen.has(id)) {
      seen.add(id);
      const row = await this.store(tx, kind).findFirst({
        where: {
          deletedAt: null,
          OR: [{ id }, ...(['people', 'orgs'].includes(kind) ? [{ slug: id }] : [])],
        },
      });
      if (!row) throw new BizException('NOT_FOUND');
      if (follow && row.mergedIntoId) {
        id = row.mergedIntoId;
        continue;
      }
      return row;
    }
    throw new BizException('INVALID_STATE_TRANSITION');
  }
  async list(kind: GraphKind, q: PlanListQueryDto, p?: Principal) {
    const read = async (tx: GraphTx) => {
      if (!p) await this.access.feature(tx, graphFeature(kind));
      const where: Record<string, unknown> = {
        deletedAt: null,
        ...(p
          ? q.status
            ? { status: q.status }
            : {}
          : { status: 'PUBLISHED', mergedIntoId: null }),
      };
      if (q.q) {
        if (kind === 'orgs' || kind === 'shows') {
          const field = kind === 'orgs' ? 'name' : 'title';
          where.OR = [
            { [kind === 'orgs' ? 'slug' : 'id']: { contains: q.q } },
            { [field]: { path: '$."zh-CN"', string_contains: q.q } },
            { [field]: { path: '$.en', string_contains: q.q } },
          ];
        } else where[kind === 'people' ? 'displayName' : 'title'] = { contains: q.q };
      }
      if (kind === 'shows' && q.scopeId) where.teamId = q.scopeId;
      if (kind === 'orgs' && q.region) where.regionCode = { startsWith: q.region };
      const [items, total] = await Promise.all([
        this.store(tx, kind).findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        this.store(tx, kind).count({ where }),
      ]);
      return pageResult(
        items.map((r) => this.view(kind, r, !p)),
        total,
        q,
      );
    };
    return p
      ? this.access.run(p, read, graphPermission(kind), false, graphFeature(kind))
      : this.access.db.client.$transaction(read);
  }
  async publicRow(tx: GraphTx, kind: GraphKind, id: string) {
    await this.access.feature(tx, graphFeature(kind));
    const row = await this.row(tx, kind, id);
    if (row.status !== 'PUBLISHED') throw new BizException('NOT_FOUND');
    if (kind === 'people' && !(await this.access.personPublic(tx, row as unknown as Person)))
      throw new BizException('NOT_FOUND');
    if (
      kind === 'shows' &&
      (!(await tx.team.findFirst({
        where: { id: String(row.teamId), status: 'PUBLISHED', deletedAt: null },
      })) ||
        !(await tx.season.findFirst({
          where: { id: String(row.seasonId), status: 'PUBLISHED', deletedAt: null },
        })))
    )
      throw new BizException('NOT_FOUND');
    return row;
  }
  async detail(kind: GraphKind, id: string, p?: Principal) {
    return p
      ? this.access.run(
          p,
          async (tx) => this.view(kind, await this.row(tx, kind, id, false)),
          graphPermission(kind),
          false,
          graphFeature(kind),
        )
      : this.access.db.client.$transaction(async (tx) =>
          this.view(kind, await this.publicRow(tx, kind, id), true),
        );
  }
  private async data(
    tx: GraphTx,
    kind: GraphKind,
    p: Principal,
    input: Record<string, unknown>,
    old?: Row,
  ) {
    const data = Object.fromEntries(
      fields[kind].filter((k) => input[k] !== undefined).map((k) => [k, input[k]]),
    );
    if (kind === 'orgs' && p.typ === 'admin') {
      for (const key of [
        'foundingPartner',
        'foundingPartnerUntil',
        'foundingBenefits',
        'foundingObligations',
      ])
        if (input[key] !== undefined)
          data[key] =
            key === 'foundingPartnerUntil'
              ? input[key]
                ? new Date(String(input[key]))
                : null
              : input[key];
      const effective = { ...old, ...data };
      if (
        effective.foundingPartner &&
        (!(effective.foundingPartnerUntil instanceof Date) ||
          !Number.isFinite(+effective.foundingPartnerUntil) ||
          !String(effective.foundingBenefits ?? '').trim() ||
          !String(effective.foundingObligations ?? '').trim())
      )
        throw new BizException('VALIDATION_FAILED', 400, {
          message: '请填写合作标识到期日、权益和义务',
        });
    }
    for (const k of [
      'displayName',
      'slug',
      'title',
      'composer',
      'arranger',
      'publisher',
      'country',
      'city',
      'note',
      'website',
    ])
      if (typeof data[k] === 'string') data[k] = data[k].trim();
    const effective = { ...old, ...data };
    if (kind === 'people' || kind === 'orgs') {
      if (typeof effective.slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,199}$/.test(effective.slug))
        throw new BizException('VALIDATION_FAILED');
    }
    if (
      kind === 'people' &&
      (typeof effective.displayName !== 'string' || !effective.displayName.trim())
    )
      throw new BizException('VALIDATION_FAILED');
    if (kind === 'music' && (typeof effective.title !== 'string' || !effective.title.trim()))
      throw new BizException('VALIDATION_FAILED');
    for (const key of kind === 'people'
      ? ['names', 'bio']
      : kind === 'shows'
        ? ['title', 'theme', 'description']
        : kind === 'orgs'
          ? ['name', 'intro']
          : [])
      if (data[key] !== undefined) {
        const value = graphText(data[key], ['title', 'name'].includes(key));
        data[key] = ['bio', 'intro', 'description'].includes(key)
          ? this.rich.localized(value)
          : value;
      }
    const fileKey =
      kind === 'people'
        ? 'avatarFileId'
        : kind === 'shows'
          ? 'coverFileId'
          : kind === 'orgs'
            ? 'logoFileId'
            : null;
    if (fileKey && data[fileKey] && data[fileKey] !== old?.[fileKey]) {
      const file = await this.files.reference(
        tx,
        p,
        String(data[fileKey]),
        p.typ === 'admin' ? ['CONTENT_IMAGE'] : ['AVATAR'],
      );
      if (file.bucket !== 'PUBLIC' || !file.mime.startsWith('image/'))
        throw new BizException('FILE_NOT_READY');
    }
    if (kind === 'shows') {
      await this.access.team(tx, String(effective.teamId));
      if (
        !(await tx.season.findFirst({ where: { id: String(effective.seasonId), deletedAt: null } }))
      )
        throw new BizException('NOT_FOUND');
      if (
        effective.bpm != null &&
        (typeof effective.bpm !== 'number' ||
          !Number.isFinite(effective.bpm) ||
          effective.bpm < 0 ||
          effective.bpm > 1000)
      )
        throw new BizException('VALIDATION_FAILED');
      if (
        old &&
        (effective.teamId !== old.teamId || effective.seasonId !== old.seasonId) &&
        ((await tx.work.count({ where: { showId: old.id } })) ||
          (await tx.registration.count({ where: { showId: old.id } })) ||
          (await tx.eventResult.count({ where: { showId: old.id } })))
      )
        throw new BizException('INVALID_STATE_TRANSITION');
    }
    if (kind === 'orgs') {
      if (
        !(await tx.region.findFirst({
          where: { code: String(effective.regionCode), enabled: true },
        }))
      )
        throw new BizException('NOT_FOUND');
      const categories = effective.categories as string[];
      if (
        !Array.isArray(categories) ||
        new Set(categories).size !== categories.length ||
        (await tx.orgCategory.count({ where: { code: { in: categories } } })) !== categories.length
      )
        throw new BizException('VALIDATION_FAILED');
      if (effective.website && !/^https?:\/\//i.test(String(effective.website)))
        throw new BizException('VALIDATION_FAILED');
    }
    return data;
  }
  async save(
    kind: GraphKind,
    p: Principal,
    input: object,
    actor: AuditActor,
    id?: string,
    teamId?: string,
  ) {
    const result = await this.access.run(
      p,
      async (tx) => {
        const old = id ? await this.row(tx, kind, id, false) : undefined;
        const body = input as Record<string, unknown>;
        if (old && (old.version !== body.version || old.mergedIntoId))
          throw new BizException('VERSION_CONFLICT');
        if (p.typ === 'user') {
          if (kind === 'shows') {
            await this.access.manageTeam(tx, p, String(old?.teamId ?? teamId));
            if (
              (body.teamId && body.teamId !== (old?.teamId ?? teamId)) ||
              (old && body.seasonId && body.seasonId !== old.seasonId)
            )
              throw new BizException('FORBIDDEN');
          } else if (kind !== 'orgs' || !id || !(await this.access.orgAllowed(tx, p, id)))
            throw new BizException('FORBIDDEN');
        }
        const data = await this.data(tx, kind, p, { ...body, ...(teamId ? { teamId } : {}) }, old);
        const row = old
          ? await this.store(tx, kind).update({
              where: { id },
              data: { ...data, version: { increment: 1 } },
            })
          : await this.store(tx, kind).create({
              data: {
                id: ulid(),
                ...data,
                ...(kind === 'shows' ? { source: p.typ === 'admin' ? 'ADMIN' : 'TEAM' } : {}),
              },
            });
        await this.access.log(
          tx,
          p,
          actor,
          'graph.' + (old ? 'update' : 'create'),
          kind,
          row.id,
          old,
          row,
        );
        return this.view(kind, row);
      },
      graphPermission(kind),
      true,
      graphFeature(kind),
    );
    await this.searchChanged(kind, String(result.id));
    return result;
  }
  async self(p: Principal) {
    return this.access.run(
      p,
      async (tx) => {
        const row = await tx.person.findUnique({ where: { userId: p.id } });
        if (!row || row.deletedAt) throw new BizException('NOT_FOUND');
        return this.view('people', row as Row);
      },
      'ecosystem_graph',
      false,
    );
  }
  async saveSelf(p: Principal, input: PersonSelfPatchDto, actor: AuditActor) {
    const result = await this.access.run(p, async (tx) => {
      const user = await lockAccount(tx, p.id, { active: true }),
        old = await tx.person.findUnique({ where: { userId: p.id } });
      if (old?.deletedAt || old?.mergedIntoId || input.version !== (old?.version ?? 0))
        throw new BizException('VERSION_CONFLICT');
      const body = old
        ? input
        : {
            slug: 'member-' + p.id.toLowerCase(),
            displayName: user.nickname,
            visibility: 'PRIVATE',
            ...input,
          };
      const data = await this.data(tx, 'people', p, { ...body }, old ? (old as Row) : undefined);
      const row = old
        ? await tx.person.update({
            where: { id: old.id },
            data: { ...data, isMinor: policyMinor(user), version: { increment: 1 } },
          })
        : await tx.person.create({
            data: {
              id: ulid(),
              userId: p.id,
              ...data,
              isMinor: policyMinor(user),
            } as Prisma.PersonUncheckedCreateInput,
          });
      await this.access.log(tx, p, actor, 'person.self_update', 'people', row.id, old, row);
      return this.view('people', row as Row);
    });
    await this.searchChanged('people', String(result.id));
    return result;
  }
  async state(
    kind: GraphKind,
    p: Principal,
    id: string,
    action: 'publish' | 'offline' | 'delete',
    version: number | undefined,
    actor: AuditActor,
  ) {
    const result = await this.access.run(
      p,
      async (tx) => {
        if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
        const old = await this.row(tx, kind, id, false);
        if (old.mergedIntoId || (version !== undefined && old.version !== version))
          throw new BizException('VERSION_CONFLICT');
        if (action === 'publish') {
          if (
            kind === 'orgs' &&
            !(await tx.region.findFirst({ where: { code: String(old.regionCode), enabled: true } }))
          )
            throw new BizException('INVALID_STATE_TRANSITION', 422, { field: 'regionCode' });
          if (kind === 'people') {
            const user = old.userId
              ? await tx.user.findFirst({ where: { id: String(old.userId), status: 'ACTIVE' } })
              : null;
            if (old.isMinor || (old.userId && (!user || policyMinor(user))))
              throw new BizException('POLICY_DENIED', 403, { key: 'resume.visibility' });
          }
          if (
            kind === 'shows' &&
            (await this.access.team(tx, String(old.teamId))).status !== 'PUBLISHED'
          )
            throw new BizException('INVALID_STATE_TRANSITION');
        }
        const row = await this.store(tx, kind).update({
          where: { id },
          data: {
            status: action === 'publish' ? 'PUBLISHED' : 'HIDDEN',
            ...(action === 'delete' ? { deletedAt: new Date() } : {}),
            version: { increment: 1 },
          },
        });
        await this.access.log(tx, p, actor, 'graph.' + action, kind, id, old, row);
        return action === 'delete' ? { ok: true } : this.view(kind, row);
      },
      graphPermission(kind),
    );
    await this.searchChanged(kind, id);
    return result;
  }
}
