import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Audit, type AuditActor } from '../../common/audit';
import { sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { canonical } from '../../common/redis-tools';
import { Env } from '../../config/env';
import { Db } from '../../infra/prisma';
import { RedisStore } from '../../infra/redis';
import { activeAdmin } from '../auth/active-admin';
import type { Principal } from '../auth/sessions';
import { allowed, checkScene, scenes, type Scene } from './catalog';
import { checkCreation, DraftCreation, templateFor } from './creation';
import { SummaryDrafts } from './copy';
import type { AssistanceSaveDto, AssistanceSelectionDto } from './dto';
import type { Tx } from './row';
import { subjects } from './source';

type Batch = AssistanceSelectionDto & {
  scene: Scene;
  owner: string;
  family: string;
  expiresAt: string;
};
const cacheKey = (batch: string) => 'assistance:' + batch;
const seconds = 1800;
class Recorded extends Error {}
type Receipt = { saved: number[]; skipped: number[] };
async function sealed(tx: Tx, batchId: string, digest: string) {
  const prior = await tx.assistanceReceipt.findUnique({ where: { batchId } });
  if (prior && prior.digest !== digest) throw new BizException('VERSION_CONFLICT');
  if (prior) return { saved: prior.saved as number[], skipped: prior.skipped as number[] };
}
async function record(tx: Tx, batchId: string, receipt: Receipt) {
  await tx.assistanceReceipt.update({ where: { batchId }, data: receipt });
}

async function snapshot(tx: Tx, adminId: string, scene: Scene, page: number, ids?: string[]) {
  const rows = await subjects(tx, scene, page, ids);
  const notes = await tx.assistanceNote.findMany({
    where: { adminId, scene, subjectId: { in: rows.map((r) => r.id) } },
  });
  return rows.map(({ source, ...row }) => {
    const note = notes.find((n) => n.subjectId === row.id);
    const revision = sha256(JSON.stringify([source, note?.batchId]));
    return {
      ...row,
      revision,
      note: note?.body ?? '',
      stale: !!note && note.source !== source,
      source,
      lastBatch: note?.batchId,
    };
  });
}

@Injectable()
export class Assistance {
  constructor(
    private readonly db: Db,
    private readonly redis: RedisStore,
    private readonly env: Env,
    private readonly audit: Audit,
    private readonly drafts: SummaryDrafts,
    private readonly creation: DraftCreation,
  ) {}
  private current(tx: Tx, p: Principal) {
    if (this.env.get('ASSISTANCE_ENABLED') !== 'true') throw new BizException('FEATURE_DISABLED');
    return activeAdmin(tx, p.id, p.sessionId);
  }
  async catalog(p: Principal) {
    if (this.env.get('ASSISTANCE_ENABLED') !== 'true') return { scenes: [] };
    return this.db.publicRead(async (tx) => {
      const user = await this.current(tx, p);
      return { scenes: scenes.filter((scene) => allowed(user.permissions, scene)) };
    });
  }
  list(p: Principal, key: string, page: number) {
    return this.db.publicRead(async (tx) => {
      const user = await this.current(tx, p);
      const scene = checkScene(user.permissions, key);
      const rows = await snapshot(tx, p.id, scene, page);
      return {
        items: rows.slice(0, 20).map(({ source: _source, lastBatch: _batch, ...row }) => row),
        more: rows.length > 20,
      };
    });
  }
  async prepare(
    p: Principal,
    key: string,
    { items, drafts }: AssistanceSelectionDto,
    actor: AuditActor,
  ) {
    const batch = randomUUID();
    const data = await this.db.client.$transaction(async (tx) => {
      const user = await this.current(tx, p);
      const scene = checkScene(user.permissions, key);
      if (drafts) {
        checkCreation(scene, user, drafts);
        if (items.length !== 1) throw new BizException('VALIDATION_FAILED');
      }
      const rows = await snapshot(
        tx,
        p.id,
        scene,
        1,
        items.map((row) => row.id),
      );
      if (items.some((item) => !rows.some((r) => item.id === r.id && item.revision === r.revision)))
        throw new BizException('VERSION_CONFLICT');
      await this.audit.write(
        {
          ...actor,
          action: drafts ? 'assistance.prepareDrafts' : 'assistance.prepare',
          resourceType: scene,
          resourceId: batch.replaceAll('-', '').slice(0, 26),
          after: { batch, count: drafts?.length ?? items.length },
        },
        tx,
      );
      return {
        scene,
        owner: p.id,
        family: user.familyId,
        items,
        drafts,
        expiresAt: new Date(Date.now() + seconds * 1000).toISOString(),
      };
    });
    await this.redis.client.set(cacheKey(batch), JSON.stringify(data), 'EX', seconds);
    return { batch, expiresAt: data.expiresAt };
  }
  private async load(
    p: Principal,
    key: string,
    { batch, changes }: AssistanceSaveDto,
    create: boolean,
  ) {
    const raw = await this.redis.client.get(cacheKey(batch));
    if (!raw) throw new BizException('VERSION_CONFLICT');
    const data: Batch = JSON.parse(raw);
    if (data.owner !== p.id || data.scene !== key) throw new BizException('FORBIDDEN');
    if (!!data.drafts !== create) throw new BizException('FORBIDDEN');
    if (
      changes.some(
        (c) => !(data.drafts ?? data.items)[c.row - 1] || !c.value.trim() || c.value.length > 600,
      )
    )
      throw new BizException('VALIDATION_FAILED');
    const digest = sha256(canonical({ batch, changes }));
    return { data, digest };
  }
  private async check(tx: Tx, p: Principal, data: Batch) {
    await tx.$queryRaw`SELECT id FROM admins WHERE id=${p.id} FOR UPDATE`;
    const user = await this.current(tx, p);
    checkScene(user.permissions, data.scene);
    if (data.family !== user.familyId) throw new BizException('FORBIDDEN');
    if (Date.parse(data.expiresAt) <= Date.now()) throw new BizException('VERSION_CONFLICT');
    return user;
  }
  async create(p: Principal, key: string, input: AssistanceSaveDto, actor: AuditActor) {
    const { batch, changes } = input;
    const { data, digest } = await this.load(p, key, input, true);
    const drafts = data.drafts!,
      target = data.items[0];
    const authorize = async (tx: Tx) => {
      const user = await this.check(tx, p, data);
      checkCreation(data.scene, user, drafts);
      return user;
    };
    const start = await this.db.client.$transaction(async (tx) => {
      const user = await authorize(tx);
      const prior = await sealed(tx, batch, digest);
      if (!prior)
        await tx.assistanceReceipt.create({
          data: { batchId: batch, digest, saved: [], skipped: [] },
        });
      const receipt = prior ?? { saved: [], skipped: [] };
      const pending = changes.filter(
        (c) => !receipt.saved.includes(c.row) && !receipt.skipped.includes(c.row),
      );
      const template = pending.length ? await templateFor(tx, data.scene, target.id) : undefined;
      return { user, receipt, pending, template };
    });
    if (!start.template) return start.receipt;
    const template = start.template;
    for (const { row, value } of start.pending) {
      const commit = async (tx: Tx, outcome: 'saved' | 'skipped') => {
        await authorize(tx);
        const receipt = (await sealed(tx, batch, digest))!;
        if (receipt.saved.includes(row) || receipt.skipped.includes(row)) throw new Recorded();
        if (outcome === 'saved') {
          const reference = await templateFor(tx, data.scene, target.id);
          const [current] = await snapshot(tx, p.id, data.scene, 1, [target.id]);
          if (current?.revision !== target.revision || canonical(reference) !== canonical(template))
            throw new BizException('VERSION_CONFLICT');
        }
        receipt[outcome].push(row);
        await record(tx, batch, receipt);
        await this.audit.write(
          {
            ...actor,
            action: 'assistance.createDraft',
            resourceType: data.scene,
            resourceId: target.id,
            after: { batch, row, outcome },
          },
          tx,
        );
      };
      try {
        await this.creation.save(template, drafts[row - 1], value.trim(), start.user, actor, (tx) =>
          commit(tx, 'saved'),
        );
      } catch (err) {
        if (err instanceof Recorded) continue;
        if (!(
          err instanceof BizException && ['SLUG_TAKEN', 'VALIDATION_FAILED'].includes(err.code)
        ))
          throw err;
        try {
          await this.db.client.$transaction((tx) => commit(tx, 'skipped'));
        } catch (other) {
          if (!(other instanceof Recorded)) throw other;
        }
      }
    }
    return this.db.client.$transaction(async (tx) => {
      await authorize(tx);
      return (await sealed(tx, batch, digest))!;
    });
  }
  async save(p: Principal, key: string, input: AssistanceSaveDto, actor: AuditActor) {
    const { batch, changes } = input;
    const { data, digest } = await this.load(p, key, input, false);
    return this.db.client.$transaction(
      async (tx) => {
        const user = await this.check(tx, p, data);
        const scene = data.scene;
        const prior = await sealed(tx, batch, digest);
        if (prior) return prior;
        const rows = await snapshot(
          tx,
          p.id,
          scene,
          1,
          changes.map((c) => data.items[c.row - 1].id),
        );
        if (Date.parse(data.expiresAt) <= Date.now()) throw new BizException('VERSION_CONFLICT');
        const saved: number[] = [],
          skipped: number[] = [];
        const copy = scene === 'article' || scene === 'event';
        for (const { row, value } of changes) {
          const target = data.items[row - 1],
            item = rows.find((r) => r.id === target.id);
          const body = value.trim();
          if (!item || item.revision !== target.revision || (copy && body === item.text)) {
            skipped.push(row);
            continue;
          }
          const id = target.id;
          let source = item.source;
          if (copy) {
            if (!(await this.drafts.save(tx, user, actor, scene, id, body))) {
              skipped.push(row);
              continue;
            }
            source = (await subjects(tx, scene, 1, [id]))[0].source;
          }
          const identity = { adminId: p.id, scene, subjectId: id };
          const update = { source, batchId: batch, body };
          await tx.assistanceNote.upsert({
            where: { adminId_scene_subjectId: identity },
            create: { ...identity, ...update },
            update,
          });
          await this.audit.write(
            {
              ...actor,
              action: copy ? 'assistance.draft' : 'assistance.note',
              resourceType: scene,
              resourceId: id,
              after: { batch, row },
            },
            tx,
          );
          saved.push(row);
        }
        await tx.assistanceReceipt.create({ data: { batchId: batch, digest, saved, skipped } });
        return { saved, skipped };
      },
      { isolationLevel: 'Serializable', timeout: 15000 },
    );
  }
}
