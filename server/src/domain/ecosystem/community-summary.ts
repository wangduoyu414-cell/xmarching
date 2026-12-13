import { CommunityPost } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { CommunityAccess } from './community-access';
import { FeedAuthorDto, TopAnswerDto } from './community-feed.dto';
import { GraphTx } from './graph-access';
import { policyMinor } from './policies';
import { verificationStatus } from './verification-state';

const clinicDateLabel: Record<string, string> = {
  'zh-CN': '活动日期',
  'zh-TW': '活動日期',
  en: 'Event date',
  ja: '開催日',
  ko: '행사일',
  es: 'Fecha del evento',
  fr: 'Date de l’événement',
  de: 'Veranstaltungsdatum',
  ru: 'Дата мероприятия',
  pt: 'Data do evento',
  it: 'Data dell’evento',
  nl: 'Evenementdatum',
  th: 'วันที่จัดกิจกรรม',
  id: 'Tanggal acara',
};

/** Clinics share the public calendar's time zone. Only live sessions have a start time. */
export function clinicExcerpt(clinic: { date: Date; mode: string }, lang: string) {
  const label = clinicDateLabel[lang] ?? clinicDateLabel[lang.split('-')[0]] ?? clinicDateLabel.en;
  const date = new Intl.DateTimeFormat(lang, {
    timeZone: 'Asia/Shanghai',
    dateStyle: 'medium',
    ...(clinic.mode === 'LIVE' ? { timeStyle: 'short' } : {}),
  }).format(clinic.date);
  return `${label} · ${date}${clinic.mode === 'LIVE' ? ' (UTC+8)' : ''}`;
}

export const contentExcerpt = (value: string, limit = 180) =>
  value
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit);

export async function communityAuthors(tx: GraphTx, userIds: string[]) {
  const ids = [...new Set(userIds)];
  const [users, personas] = await Promise.all([
    tx.user.findMany({ where: { id: { in: ids }, status: 'ACTIVE' } }),
    tx.userPersona.findMany({ where: { userId: { in: ids }, primary: true } }),
  ]);
  const proofs = await tx.verification.findMany({
    where: { id: { in: personas.flatMap((p) => (p.verificationId ? [p.verificationId] : [])) } },
  });
  return new Map(
    users.map((u) => {
      const p = personas.find((p) => p.userId === u.id);
      const proof = proofs.find((v) => v.id === p?.verificationId && v.applicantId === u.id);
      return [
        u.id,
        {
          displayName: policyMinor(u) ? u.nickname.slice(0, 1) + '**' : u.nickname,
          persona: p?.persona ?? null,
          verified: p?.status === 'VERIFIED' && !!proof && verificationStatus(proof) === 'APPROVED',
          sectionCode: null,
        } satisfies FeedAuthorDto,
      ];
    }),
  );
}

/** Batch counts and accepted answers; only one indexed best-answer lookup per unaccepted question. */
export async function questionSummaries(
  tx: GraphTx,
  access: CommunityAccess,
  p: Principal | undefined,
  questions: CommunityPost[],
) {
  const result = new Map<string, { answers: number; topAnswer: TopAnswerDto | null }>();
  if (!questions.length) return result;
  const visible = await access.postWhere(tx, p);
  const base = { AND: [visible, { type: 'ANSWER', status: 'PUBLISHED' }] };
  const [counts, accepted] = await Promise.all([
    tx.communityPost.groupBy({
      by: ['parentId'],
      where: { ...base, parentId: { in: questions.map((q) => q.id) } },
      _count: true,
    }),
    tx.communityPost.findMany({
      where: {
        ...base,
        id: { in: questions.flatMap((q) => (q.acceptedAnswerId ? [q.acceptedAnswerId] : [])) },
      },
    }),
  ]);
  const best = await Promise.all(
    questions.map(
      (q) =>
        accepted.find((a) => a.id === q.acceptedAnswerId && a.parentId === q.id) ??
        tx.communityPost.findFirst({
          where: { ...base, parentId: q.id },
          orderBy: [{ usefulCount: 'desc' }, { id: 'asc' }],
        }),
    ),
  );
  const authors = await communityAuthors(
    tx,
    best.flatMap((a) => (a ? [a.authorUserId] : [])),
  );
  questions.forEach((q, i) => {
    const a = best[i],
      author = a && authors.get(a.authorUserId);
    result.set(q.id, {
      answers: counts.find((c) => c.parentId === q.id)?._count ?? 0,
      topAnswer:
        a && author
          ? {
              excerpt: contentExcerpt(a.body),
              displayName: author.displayName,
              persona: author.persona,
              verified: author.verified,
              accepted: a.id === q.acceptedAnswerId,
              usefulCount: a.usefulCount,
            }
          : null,
    });
  });
  return result;
}
