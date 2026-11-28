import { Prisma, UserPersona } from '../../generated/prisma/client';

export const verificationStatus = (
  row: { status: string; validTo: Date | null },
  now = new Date(),
) => (row.status === 'APPROVED' && row.validTo && row.validTo <= now ? 'EXPIRED' : row.status);

/** Authorization and identity snapshots must resolve expiry rather than trust a stored badge. */
export async function effectivePersona(tx: Prisma.TransactionClient, row: UserPersona) {
  if (row.status !== 'VERIFIED') return row;
  const proof = row.verificationId
    ? await tx.verification.findUnique({ where: { id: row.verificationId } })
    : null;
  return proof && proof.applicantId === row.userId && verificationStatus(proof) === 'APPROVED'
    ? row
    : { ...row, status: 'SELF_DECLARED', verificationId: null };
}
