// Provision the single synthetic front-end reviewer in the isolated Beijing database.
// The password arrives through stdin. This records no agreement on anyone's behalf.
const fs = require('node:fs');
const argon2 = require('argon2');
const { ulid } = require('ulid');
const { createPrisma } = require('./dist/src/infra/prisma');
async function main() {
  if (process.env.WEB_ORIGIN !== 'https://xmarching.wangduoyu.online' ||
      process.env.NODE_ENV !== 'development' || process.env.SEED_PUBLIC_CONTENT !== 'true' ||
      process.env.PAYMENT_MODE !== 'OFF' || process.env.SMTP_HOST !== 'mailpit') {
    throw new Error('Expected the isolated Beijing acceptance environment.');
  }
  const password = fs.readFileSync(0, 'utf8').trim();
  if (password.length < 20) throw new Error('Expected a project-generated reviewer password.');
  const email = 'review@xmarching.test';
  const db = createPrisma(process.env.DATABASE_URL);
  try {
    const existing = await db.user.findUnique({ where: { verifiedEmailKey: email } });
    if (existing) {
      if (existing.nickname !== '官网验收账号' || !await argon2.verify(existing.passwordHash, password))
        throw new Error('The existing reviewer has changed. Preserve the existing account.');
      return;
    }
    await db.user.create({ data: {
      id: ulid(), nickname: '官网验收账号', email, verifiedEmailKey: email,
      emailVerifiedAt: new Date(), registerChannel: 'EMAIL', registeredIp: '127.0.0.1',
      locale: 'zh-CN', currency: 'CNY', status: 'ACTIVE', isMinor: false,
      passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
    }});
  } finally {
    await db.$disconnect();
  }
}
main().catch(() => { console.error('Acceptance member provisioning failed.'); process.exitCode = 1; });
