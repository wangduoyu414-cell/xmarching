import 'reflect-metadata';
import { Env } from '../src/config/env';
import { createPrisma } from '../src/infra/prisma';
import { DemoAssets } from '../prisma/seed/demo-assets';
import { upgradeDemoArtwork } from '../prisma/seed/demo-daytime';
import { refreshSeedContent } from '../prisma/seed/refresh-content';

async function main() {
  if (process.argv.slice(2).join(' ') !== '--apply') throw new Error('Explicit --apply required');
  const env = new Env(),
    url = new URL(env.get('DATABASE_URL'));
  if (
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    env.get('NODE_ENV') !== 'development' ||
    process.env.SEED_DEMO !== 'true'
  )
    throw new Error('Local development demo only');
  const db = createPrisma(env.get('DATABASE_URL'));
  let assets: DemoAssets | undefined;
  try {
    const admin = await db.admin.findUniqueOrThrow({
      where: { username: env.get('ADMIN_BOOTSTRAP_USERNAME') },
    });
    assets = new DemoAssets(db, env, admin.id);
    const counts = await upgradeDemoArtwork(db, assets);
    if (Object.values(counts).some(Boolean))
      await refreshSeedContent(
        env,
        ['home', 'articles', 'bases', 'banners', 'products'],
        'demo-daytime-search-rebuild',
      );
    process.stdout.write(
      JSON.stringify({ counts, bannerCountUnit: 'image fields (desktop/mobile)' }) + '\n',
    );
  } finally {
    assets?.close();
    await db.$disconnect();
  }
}
main().catch(() => {
  process.stderr.write(
    'Daytime demo update failed; verify local demo flags and use --apply. No credentials logged.\n',
  );
  process.exitCode = 1;
});
