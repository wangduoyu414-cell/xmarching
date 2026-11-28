import 'reflect-metadata';
import { Env } from '../src/config/env';
import { createPrisma } from '../src/infra/prisma';
import { archiveDrafts } from '../src/domain/ecosystem/history-drafts';

async function main() {
  if (process.argv.slice(2).some((a) => a !== '--apply'))
    throw new Error('Usage: pnpm exec tsx scripts/history-drafts.ts [--apply]');
  const env = new Env(),
    apply = process.argv.includes('--apply');
  // This delivery only authorizes local conversion; remote application belongs to a release run.
  if (
    apply &&
    (!['development', 'test'].includes(env.get('NODE_ENV')) ||
      !['localhost', '127.0.0.1', 'mysql'].includes(new URL(env.get('DATABASE_URL')).hostname))
  )
    throw new Error('Apply is limited to local development/test databases');
  const db = createPrisma(env.get('DATABASE_URL'));
  try {
    const report = await db.$transaction((tx) => archiveDrafts(tx, apply), {
      isolationLevel: 'ReadCommitted',
      timeout: 60000,
    });
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } finally {
    await db.$disconnect();
  }
}
if (require.main === module)
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Historical draft conversion failed');
    process.exitCode = 1;
  });
