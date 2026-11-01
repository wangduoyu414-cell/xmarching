import { createApp } from './bootstrap';
import { Env } from './config/env';
import { logger } from './common/logging';
async function main() {
  const app = await createApp();
  await app.listen(Number(app.get(Env).get('PORT')), '0.0.0.0');
  logger.info('xmarching API started');
}
main().catch((e) => {
  process.stderr.write(e instanceof Error ? e.message + '\n' : 'Startup failed\n');
  process.exitCode = 1;
});
