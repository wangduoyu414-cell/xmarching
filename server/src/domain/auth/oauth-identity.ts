import { ulid } from 'ulid';
import { Prisma, UserIdentityProvider } from '../../generated/prisma/client';
import { sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import type { Env } from '../../config/env';
import { oauthAvailable } from '../../config/oauth';
export interface OAuthProof {
  provider: UserIdentityProvider;
  openId: string;
  unionId: string | null;
  profile: { nickname: string | null; avatarUrl: string | null };
  tokenCipher?: string;
  mode?: string;
  clientId?: string;
  issuedAt?: number;
}
export const appleRevocationKey = (openId: string) =>
  'apple-revoked:' + sha256(openId).slice(0, 50);
export async function revokeAppleGrant(tx: Prisma.TransactionClient, openId: string, at: number) {
  const key = appleRevocationKey(openId);
  await tx.$executeRaw`INSERT INTO sequences (name,value,created_at,updated_at) VALUES (${key},${at},NOW(3),NOW(3)) ON DUPLICATE KEY UPDATE value=GREATEST(value,${at}),updated_at=NOW(3)`;
}
export async function activeOAuthGrant(tx: Prisma.TransactionClient, proof: OAuthProof) {
  if (proof.provider !== 'APPLE' || proof.mode !== 'LIVE') return;
  const revoked = await tx.sequence.findUnique({
    where: { name: appleRevocationKey(proof.openId) },
  });
  if (!Number.isSafeInteger(proof.issuedAt) || proof.issuedAt! <= Number(revoked?.value ?? 0))
    throw new BizException('LOGIN_FAILED');
}
export function assertOAuthProof(proof: OAuthProof, env: Env) {
  if (
    (proof.mode ?? 'MOCK') !== env.get('OAUTH_MODE') ||
    !oauthAvailable(env, proof.provider) ||
    (env.get('OAUTH_MODE') === 'LIVE' &&
      proof.clientId !== env.get(`OAUTH_${proof.provider}_CLIENT_ID`))
  )
    throw new BizException('VERIFY_CODE_INVALID');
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
  await activeOAuthGrant(tx, proof);
  const owner = await findOAuth(tx, proof);
  if (owner && owner.userId !== userId) throw new BizException('INVALID_STATE_TRANSITION');
  const identity = await tx.userIdentity.upsert({
    where: { provider_openId: { provider: proof.provider, openId: proof.openId } },
    update: {
      ...(proof.tokenCipher ? { tokenCipher: proof.tokenCipher } : {}),
      verifiedAppId: proof.mode === 'LIVE' ? proof.clientId : null,
    },
    create: {
      id: ulid(),
      userId,
      provider: proof.provider,
      openId: proof.openId,
      unionId: proof.unionId,
      profile: proof.profile,
      tokenCipher: proof.tokenCipher,
      verifiedAppId: proof.mode === 'LIVE' ? proof.clientId : null,
    },
  });
  return proof.provider === 'WECHAT_MP' && proof.mode === 'LIVE' ? identity.id : undefined;
}
