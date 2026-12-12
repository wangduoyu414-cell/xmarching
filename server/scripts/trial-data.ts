/**
 * Local fixture runner. Default is read-only dry-run; never starts application workers.
 * Environment: TRIAL_DATABASE_URL, TRIAL_OUTBOUND=OFF; apply also needs TRIAL_PASSWORD.
 * Examples (password and URL stay in the local environment):
 *   pnpm exec tsx scripts/trial-data.ts --scenario teaching
 *   pnpm exec tsx scripts/trial-data.ts --scenario teaching --apply --confirm-database xmarching_test_review --confirm-scenario teaching
 *   pnpm exec tsx scripts/trial-data.ts --scenario teaching --reset --confirm-database xmarching_test_review --confirm-scenario teaching
 * Reset deletes only baseline fixture records recorded by its marker. New records created while
 * exploring the app are not adopted; conflicting identities or FK dependencies abort the transaction.
 */
import { TrialError, trialArgs, trialEnvironment, trialWriteApproval } from './trial-safety';
import { trialRun, type TrialStore } from './trial-runner';
import { trialModels, trialManifestKey } from './trial-fixtures';

async function main() {
  const args = trialArgs(process.argv.slice(2));
  const target = trialEnvironment(process.env);
  trialWriteApproval(args, target.database);
  let passwordHash: string | undefined;
  if (args.mode === 'apply') {
    const password = process.env.TRIAL_PASSWORD;
    if (!password || password.length < 16)
      throw new TrialError('Set a local TRIAL_PASSWORD of at least 16 characters.');
    const argon2 = await import('argon2');
    passwordHash = await argon2.hash(password);
  }
  // Import/connect only after every target, outbound and write-intent check has passed.
  const { PrismaClient } = await import('../src/generated/prisma/client');
  const { PrismaMariaDb } = await import('@prisma/adapter-mariadb');
  const url = new URL(target.url);
  const db = new PrismaClient({
    adapter: new PrismaMariaDb({
      host: url.hostname === '[::1]' ? '::1' : url.hostname,
      port: Number(url.port || 3306),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: target.database,
      connectionLimit: 1,
      timezone: 'Z',
      connectTimeout: 5000,
      allowPublicKeyRetrieval: true,
    }),
  });
  try {
    const report = await db.$transaction(
      async (tx) => {
        const key = trialManifestKey(args.scenario);
        if (args.mode !== 'dry-run')
          await tx.$queryRaw`SELECT \`key\` FROM site_settings WHERE \`key\`=${key} FOR UPDATE`;
        type Delegate = {
          findUnique(input: {
            where: Record<string, unknown>;
          }): Promise<Record<string, unknown> | null>;
          create(input: { data: Record<string, unknown> }): Promise<unknown>;
          deleteMany(input: { where: Record<string, unknown> }): Promise<{ count: number }>;
        };
        const delegate = (model: string) => {
          if (
            model !== 'siteSetting' &&
            !trialModels.includes(model as (typeof trialModels)[number])
          )
            throw new TrialError('Unknown trial model.');
          return (tx as unknown as Record<string, Delegate>)[model];
        };
        const store: TrialStore = {
          read: (model, where) => delegate(model).findUnique({ where }),
          create: async (model, data) => {
            await delegate(model).create({ data });
          },
          remove: async (model, where) => (await delegate(model).deleteMany({ where })).count,
        };
        return trialRun(store, { ...args, passwordHash });
      },
      { isolationLevel: 'Serializable', timeout: 60000 },
    );
    console.log(JSON.stringify({ database: target.database, ...report }, null, 2));
    if (report.rows.some((row) => row.action === 'CONFLICT')) process.exitCode = 2;
  } finally {
    await db.$disconnect();
  }
}

void main().catch((error: unknown) => {
  // Prisma/driver exceptions may contain connection details. Never print raw provider errors.
  const message =
    error instanceof TrialError
      ? error.message
      : 'Trial database operation failed; transaction rolled back. Check the local database schema and fixture conflicts.';
  console.error(message);
  process.exitCode = 1;
});
