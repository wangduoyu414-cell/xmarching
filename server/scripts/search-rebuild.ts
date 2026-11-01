import { createApp } from '../src/bootstrap';
import { Search } from '../src/domain/search/search';
async function main() {
  const app = await createApp();
  try {
    await app.init();
    await app.get(Search).rebuild();
    process.stdout.write('Search indexes rebuilt.\n');
  } finally {
    await app.close();
  }
}
main().catch(() => {
  process.stderr.write('Search rebuild failed; inspect service logs.\n');
  process.exitCode = 1;
});
