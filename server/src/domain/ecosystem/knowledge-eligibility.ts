import type { KnowledgeCard, CommunityPost } from '../../generated/prisma/client';
import type { GraphTx } from './graph-access';
import type { CommunityAccess } from './community-access';
import { certifiedCommunityUser } from './community-scope';

export async function publicCardAuthors(
  tx: GraphTx,
  r: KnowledgeCard,
  community: CommunityAccess,
  qualifiedAnswer: (post: CommunityPost) => Promise<boolean>,
) {
  if (
    r.status !== 'PUBLISHED' ||
    !r.expertCheckedBy ||
    !r.lastCheckedAt ||
    (r.nextReviewAt && r.nextReviewAt <= new Date()) ||
    !(await certifiedCommunityUser(tx, r.expertCheckedBy, true))
  )
    return null;
  const ids = r.authorPersonIds as string[],
    people = await tx.person.findMany({
      where: {
        id: { in: ids },
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
        isMinor: false,
        deletedAt: null,
        mergedIntoId: null,
      },
    });
  if (!ids.length || people.length !== new Set(ids).size) return null;
  for (const person of people) if (!(await community.access.personPublic(tx, person))) return null;
  if ((r.sourcePostIds as string[]).length) {
    if (!(await tx.featureFlag.findUnique({ where: { key: 'community' } }))?.enabled) return null;
    for (const id of r.sourcePostIds as string[]) {
      const post = await tx.communityPost.findFirst({
        where: { AND: [await community.postWhere(tx), { id, status: 'PUBLISHED' }] },
      });
      if (!post || !(await qualifiedAnswer(post))) return null;
    }
  }
  return people;
}
