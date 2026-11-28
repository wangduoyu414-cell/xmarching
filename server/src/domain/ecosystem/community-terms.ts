import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { CommunityTerm } from '../../generated/prisma/client';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { GraphAccess } from './graph-access';
import { CommunityTermInputDto, CommunityTermPatchDto } from './community.dto';
import { PlanListQueryDto } from './shared.dto';
import { schoolRecord } from './school-access';

export function searchSynonyms(groups: string[][]): Record<string, string[]> {
  const result = new Map<string, Set<string>>();
  for (const group of groups) {
    const words = [
      ...new Set(group.map((s) => s.normalize('NFKC').trim().toLowerCase()).filter(Boolean)),
    ];
    for (const word of words) {
      const aliases = result.get(word) ?? new Set<string>();
      for (const alias of words) if (alias !== word) aliases.add(alias);
      result.set(word, aliases);
    }
  }
  return Object.fromEntries(
    [...result]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([word, aliases]) => [word, [...aliases].sort()]),
  );
}
const view = (r: CommunityTerm) => ({
  ...schoolRecord(r),
  term: r.term,
  synonyms: r.synonyms,
  broader: r.broader,
  narrower: r.narrower,
  domain: r.domain,
  ...(r.glossaryTermId ? { glossaryTermId: r.glossaryTermId } : {}),
});
const clean = (s: string) => {
  const value = s.normalize('NFKC').trim();
  if (!value || value.length > 200) throw new BizException('VALIDATION_FAILED');
  return value;
};
@Injectable()
export class CommunityTerms {
  constructor(
    private readonly access: GraphAccess,
    private readonly jobs: Jobs,
  ) {}
  async list(p: Principal, q: PlanListQueryDto) {
    return this.access.run(
      p,
      async (tx) => {
        const where = {
          ...(q.q ? { term: { contains: q.q } } : {}),
          ...(q.category ? { domain: q.category } : {}),
        };
        const [rows, total] = await Promise.all([
          tx.communityTerm.findMany({
            where,
            orderBy: [{ term: 'asc' }, { id: 'asc' }],
            skip: (q.page - 1) * q.pageSize,
            take: q.pageSize,
          }),
          tx.communityTerm.count({ where }),
        ]);
        return pageResult(rows.map(view), total, q);
      },
      'ecosystem_community',
      false,
    );
  }
  async detail(p: Principal, id: string) {
    return this.access.run(
      p,
      async (tx) => {
        const row = await tx.communityTerm.findUnique({ where: { id } });
        if (!row) throw new BizException('NOT_FOUND');
        return view(row);
      },
      'ecosystem_community',
      false,
    );
  }
  async save(
    p: Principal,
    input: CommunityTermInputDto | CommunityTermPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    let result;
    try {
      result = await this.access.run(
        p,
        async (tx) => {
          const old = id ? await tx.communityTerm.findUnique({ where: { id } }) : null;
          if (id && !old) throw new BizException('NOT_FOUND');
          if (old && old.version !== (input as CommunityTermPatchDto).version)
            throw new BizException('VERSION_CONFLICT');
          const glossaryTermId =
            input.glossaryTermId === undefined ? old?.glossaryTermId : input.glossaryTermId || null;
          if (
            glossaryTermId &&
            !(await tx.glossaryTerm.findUnique({ where: { id: glossaryTermId } }))
          )
            throw new BizException('NOT_FOUND', 404, { field: 'glossaryTermId' });
          const data = {
            term: clean(input.term ?? old!.term),
            domain: input.domain ?? old!.domain,
            synonyms: [...new Set((input.synonyms ?? (old!.synonyms as string[])).map(clean))],
            broader: [...new Set((input.broader ?? (old!.broader as string[])).map(clean))],
            narrower: [...new Set((input.narrower ?? (old!.narrower as string[])).map(clean))],
            glossaryTermId,
          };
          const row = old
            ? await tx.communityTerm.update({
                where: { id },
                data: { ...data, version: { increment: 1 } },
              })
            : await tx.communityTerm.create({ data: { id: ulid(), ...data } });
          await this.access.log(
            tx,
            p,
            actor,
            old ? 'community_term.update' : 'community_term.create',
            'community_terms',
            row.id,
            old,
            row,
          );
          return view(row);
        },
        'ecosystem_community',
      );
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002')
        throw new BizException('VALIDATION_FAILED', 422, {
          field: 'term',
          reason: 'Term already exists',
        });
      throw error;
    }
    await this.jobs.kick('search.rebuild');
    return result;
  }
  async remove(p: Principal, id: string, actor: AuditActor) {
    await this.access.run(
      p,
      async (tx) => {
        const old = await tx.communityTerm.findUnique({ where: { id } });
        if (!old) throw new BizException('NOT_FOUND');
        await tx.communityTerm.delete({ where: { id } });
        await this.access.log(
          tx,
          p,
          actor,
          'community_term.delete',
          'community_terms',
          id,
          old,
          null,
        );
      },
      'ecosystem_community',
    );
    await this.jobs.kick('search.rebuild');
    return { ok: true };
  }
}
