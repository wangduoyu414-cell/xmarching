import { ulid } from 'ulid';
import { Prisma, UserIdentityProvider } from '../../generated/prisma/client';
import { sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
export interface OAuthProof {
  provider: UserIdentityProvider;
  openId: string;
  unionId: string | null;
  profile: { nickname: string | null; avatarUrl: string | null };
}
const wechat = ['WECHAT_OPEN', 'WECHAT_MP'] as const;
export async function lockOAuth(tx: Prisma.TransactionClient, proof: OAuthProof) {
  const key =
    'oauth:' +
    sha256(
      wechat.includes(proof.provider as (typeof wechat)[number]) && proof.unionId
        ? 'wechat:' + proof.unionId
        : proof.provider + ':' + proof.openId,
    ).slice(0, 56);
  await tx.$executeRaw`INSERT INTO sequences (name,value,created_at,updated_at) VALUES (${key},0,NOW(3),NOW(3)) ON DUPLICATE KEY UPDATE value=value`;
}
export async function findOAuth(tx: Prisma.TransactionClient, proof: OAuthProof) {
  const exact = await tx.userIdentity.findUnique({
    where: { provider_openId: { provider: proof.provider, openId: proof.openId } },
  });
  if (exact) return exact;
  return wechat.includes(proof.provider as (typeof wechat)[number]) && proof.unionId
    ? tx.userIdentity.findFirst({
        where: { provider: { in: [...wechat] }, unionId: proof.unionId },
      })
    : null;
}
// Caller holds the identity lock before any account/contact locks.
export async function attachOAuth(tx: Prisma.TransactionClient, proof: OAuthProof, userId: string) {
  const owner = await findOAuth(tx, proof);
  if (owner && owner.userId !== userId) throw new BizException('INVALID_STATE_TRANSITION');
  await tx.userIdentity.upsert({
    where: { provider_openId: { provider: proof.provider, openId: proof.openId } },
    update: {},
    create: { id: ulid(), userId, ...proof },
  });
}
