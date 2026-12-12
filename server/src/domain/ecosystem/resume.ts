import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { PaginationDto, pageResult } from '../../common/pagination';
import { RateLimit } from '../../common/redis-tools';
import { Env } from '../../config/env';
import { Principal } from '../auth/sessions';
import { ResumeCertificate, ResumeExport } from '../../generated/prisma/client';
import { GraphAccess, GraphTx } from './graph-access';
import { EcosystemPolicies } from './policies';
import { communityText } from './community-rules';
import {
  currentResumeExport,
  resumeFingerprint,
  resumeSourceFingerprint,
  resumeScope,
  resumeSources,
} from './resume-sources';
import {
  ResumeCertificateInputDto,
  ResumeCertificateQueryDto,
  ResumeExportInputDto,
  ResumePrivacyInputDto,
} from './resume.dto';
import { renderResume } from './resume-render';
import { schoolNotice } from './school-access';

export const resumeCertificateView = (r: ResumeCertificate, valid = r.status === 'ACTIVE') => ({
  id: r.id,
  userId: r.userId,
  sourceKey: r.sourceKey,
  title: r.title,
  status: r.status,
  valid,
  issuedBy: r.issuedBy,
  issuedAt: r.issuedAt.toISOString(),
  ...(r.expiresAt ? { expiresAt: r.expiresAt.toISOString() } : {}),
  version: r.version,
});
@Injectable()
export class Resumes {
  constructor(
    private readonly graph: GraphAccess,
    private readonly policies: EcosystemPolicies,
    private readonly env: Env,
    private readonly rate: RateLimit,
  ) {}
  run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.graph.run(p, fn, 'ecosystem_graph', write, 'graph');
  }
  get(p: Principal, lang: string, userId?: string) {
    return this.run(p, false, (tx) =>
      resumeSources(tx, p.typ === 'admin' ? (userId ?? '') : p.id, this.graph, this.policies, lang),
    );
  }
  privacy(p: Principal, key: string, input: ResumePrivacyInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const resume = await resumeSources(tx, p.id, this.graph, this.policies),
        item = resume.items.find((i) => i.key === key);
      if (!item) throw new BizException('NOT_FOUND');
      if (item.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (resumeScope(input.visibility, resume.maxVisibility) !== input.visibility)
        throw new BizException('POLICY_DENIED', 403, { key: 'resume.visibility' });
      if (input.visibility === 'PUBLIC') {
        const person = await tx.person.findFirst({ where: { userId: p.id } });
        if (!person || !(await this.graph.personPublic(tx, person)))
          throw new BizException('POLICY_DENIED', 403, { reason: 'PERSON_NOT_PUBLIC' });
      }
      if (item.kind === 'PARTICIPATION_CARD')
        await tx.participationCard.update({
          where: { id: item.id },
          data: { visibility: input.visibility, version: { increment: 1 } },
        });
      else if (item.kind === 'OPPORTUNITY')
        await tx.opportunityApplication.update({
          where: { id: item.id },
          data: { resumeVisibility: input.visibility, version: { increment: 1 } },
        });
      else
        await tx.resumePrivacy.upsert({
          where: { userId_itemKey: { userId: p.id, itemKey: key } },
          create: { userId: p.id, itemKey: key, visibility: input.visibility },
          update: { visibility: input.visibility, version: { increment: 1 } },
        });
      await this.graph.log(
        tx,
        p,
        actor,
        'resume.privacy',
        'RESUME_ITEM',
        item.id,
        { visibility: item.visibility },
        { visibility: input.visibility },
      );
      return (await resumeSources(tx, p.id, this.graph, this.policies)).items.find(
        (i) => i.key === key,
      )!;
    });
  }
  private url(code: string) {
    return new URL('/verify/' + code, this.env.get('WEB_ORIGIN')).href;
  }
  private exportView(r: ResumeExport, valid: boolean) {
    return {
      id: r.id,
      format: r.format,
      visibility: r.visibility,
      verifyCode: r.verifyCode,
      verifyUrl: this.url(r.verifyCode),
      downloadPath: '/api/v1/me/resume/exports/' + r.id + '/file',
      valid,
      createdAt: r.createdAt.toISOString(),
    };
  }
  async create(p: Principal, input: ResumeExportInputDto, actor: AuditActor) {
    if (p.typ !== 'user') throw new BizException('FORBIDDEN');
    await this.rate.check('resume-export:' + p.id, 10, 60000);
    return this.run(p, true, async (tx) => {
      const lang = input.lang ?? 'zh-CN',
        resume = await resumeSources(tx, p.id, this.graph, this.policies, lang);
      if (input.format === 'POSTER' && input.itemKeys.length > 10)
        throw new BizException('VALIDATION_FAILED', 400, { reason: 'POSTER_MAX_10_ITEMS' });
      const items = input.itemKeys.map((key) => resume.items.find((i) => i.key === key));
      if (items.some((i) => !i)) throw new BizException('VALIDATION_FAILED');
      if (
        resumeScope(input.visibility, resume.maxVisibility) !== input.visibility ||
        items.some((i) => resumeScope(input.visibility, i!.visibility) !== input.visibility)
      )
        throw new BizException('POLICY_DENIED', 403, { key: 'resume.visibility' });
      if (input.visibility === 'PUBLIC') {
        const person = await tx.person.findFirst({ where: { userId: p.id } });
        if (!person || !(await this.graph.personPublic(tx, person)))
          throw new BizException('POLICY_DENIED', 403, { reason: 'PERSON_NOT_PUBLIC' });
      }
      const id = ulid(),
        verifyCode = randomBytes(18).toString('base64url');
      await tx.verifyCode.create({
        data: { code: verifyCode, targetType: 'RESUME_EXPORT', targetId: id, issuedTo: p.id },
      });
      const row = await tx.resumeExport.create({
        data: {
          id,
          userId: p.id,
          itemKeys: input.itemKeys,
          format: input.format,
          visibility: input.visibility,
          lang,
          verifyCode,
          fingerprint: resumeFingerprint(
            resume.displayName,
            items.filter((i) => !!i),
          ),
        },
      });
      await this.graph.log(tx, p, actor, 'resume.export', 'RESUME_EXPORT', id, null, {
        format: input.format,
        count: items.length,
        visibility: input.visibility,
      });
      return this.exportView(row, true);
    });
  }
  exports(p: Principal, q: PaginationDto) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const where = { userId: p.id },
        rows = await tx.resumeExport.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        items = [];
      for (const row of rows)
        items.push(
          this.exportView(
            row,
            !!(await currentResumeExport(tx, row.id, this.graph, this.policies)),
          ),
        );
      return pageResult(items, await tx.resumeExport.count({ where }), q);
    });
  }
  getExport(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const row = await tx.resumeExport.findFirst({ where: { id, userId: p.id } });
      if (!row) throw new BizException('NOT_FOUND');
      return this.exportView(row, !!(await currentResumeExport(tx, id, this.graph, this.policies)));
    });
  }
  async file(p: Principal, id: string) {
    const current = await this.run(p, false, async (tx) => {
      if (p.typ !== 'user' || !(await tx.resumeExport.count({ where: { id, userId: p.id } })))
        throw new BizException('NOT_FOUND');
      const current = await currentResumeExport(tx, id, this.graph, this.policies);
      if (!current)
        throw new BizException('INVALID_STATE_TRANSITION', 409, {
          reason: 'RESUME_SOURCE_CHANGED',
        });
      return current;
    });
    const buffer = await renderResume(
      current.resume.displayName,
      current.items,
      this.url(current.row.verifyCode),
      current.row.format,
    );
    // Rendering is outside the transaction; recheck before returning private content.
    await this.run(p, false, async (tx) => {
      if (!(await currentResumeExport(tx, id, this.graph, this.policies)))
        throw new BizException('INVALID_STATE_TRANSITION', 409);
    });
    return {
      buffer,
      mime: current.row.format === 'PDF' ? 'application/pdf' : 'image/png',
      name: 'xmarching-resume-' + id + (current.row.format === 'PDF' ? '.pdf' : '.png'),
    };
  }
  revoke(p: Principal, id: string, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const row = await tx.resumeExport.findFirst({ where: { id, userId: p.id } });
      if (!row) throw new BizException('NOT_FOUND');
      await tx.verifyCode.updateMany({
        where: { code: row.verifyCode, revokedAt: null },
        data: { revokedAt: new Date(), reason: 'Owner revoked', version: { increment: 1 } },
      });
      await this.graph.log(tx, p, actor, 'resume.export.revoke', 'RESUME_EXPORT', id, null, {
        revoked: true,
      });
      return this.exportView(row, false);
    });
  }
  certificates(p: Principal, q: ResumeCertificateQueryDto) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const where = {
        ...(q.userId ? { userId: q.userId } : {}),
        ...(q.status ? { status: q.status } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.resumeCertificate.findMany({
          where,
          orderBy: { issuedAt: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.resumeCertificate.count({ where }),
      ]);
      const valid = new Set<string>();
      for (const userId of new Set(rows.map((r) => r.userId))) {
        if (!(await tx.user.count({ where: { id: userId, status: 'ACTIVE' } }))) continue;
        for (const item of (await resumeSources(tx, userId, this.graph, this.policies)).items)
          if (item.kind === 'CERTIFICATE') valid.add(item.id);
      }
      return pageResult(
        rows.map((r) => resumeCertificateView(r, valid.has(r.id))),
        total,
        q,
      );
    });
  }
  issue(p: Principal, input: ResumeCertificateInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const resume = await resumeSources(tx, input.userId, this.graph, this.policies),
        source = resume.items.find((i) => i.key === input.sourceKey && i.kind !== 'CERTIFICATE');
      if (!source)
        throw new BizException('VALIDATION_FAILED', 400, { reason: 'VERIFIED_SOURCE_REQUIRED' });
      if (input.expiresAt && new Date(input.expiresAt) <= new Date())
        throw new BizException('VALIDATION_FAILED');
      const row = await tx.resumeCertificate.create({
        data: {
          id: ulid(),
          userId: input.userId,
          sourceKey: input.sourceKey,
          sourceFingerprint: resumeSourceFingerprint(source),
          title: communityText(input.title, 200),
          issuedBy: p.id,
          reason: communityText(input.reason, 500),
          ...(input.expiresAt ? { expiresAt: new Date(input.expiresAt) } : {}),
        },
      });
      await schoolNotice(
        tx,
        input.userId,
        'certificate_issued',
        '记录证明已签发',
        '可在个人履历查看并导出。默认仅本人可见。',
        '/learn/me/resume',
      );
      await this.graph.log(
        tx,
        p,
        actor,
        'resume.certificate.issue',
        'RESUME_CERTIFICATE',
        row.id,
        null,
        { userId: row.userId, sourceKey: row.sourceKey },
        input.reason,
      );
      return resumeCertificateView(row);
    });
  }
  revokeCertificate(p: Principal, id: string, version: number, reason: string, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = await tx.resumeCertificate.findUnique({ where: { id } });
      if (!old) throw new BizException('NOT_FOUND');
      if (old.version !== version) throw new BizException('VERSION_CONFLICT');
      const row = await tx.resumeCertificate.update({
        where: { id },
        data: { status: 'REVOKED', reason: communityText(reason, 500), version: { increment: 1 } },
      });
      await this.graph.log(
        tx,
        p,
        actor,
        'resume.certificate.revoke',
        'RESUME_CERTIFICATE',
        id,
        { status: old.status },
        { status: row.status },
        reason,
      );
      return resumeCertificateView(row);
    });
  }
}
