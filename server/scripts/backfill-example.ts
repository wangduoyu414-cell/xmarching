import 'reflect-metadata';
import { mkdir, writeFile } from 'node:fs/promises';
import { BACKFILL_COLUMNS } from '../src/domain/ecosystem/backfill';
import { workbook } from '../src/common/exports';

async function main() {
  await mkdir('.local/backfill', { recursive: true });
  await writeFile(
    '.local/backfill/teams-example.xlsx',
    await workbook(
      [...BACKFILL_COLUMNS.TEAMS],
      [
        ['backfill-demo-team', '历史资料演示乐团', 'CN', '北京', 'OTHER', 2020],
        ['backfill-demo-team', '同一乐团的重复行', 'CN', '北京', 'OTHER', 2020],
      ],
    ),
  );
  console.log(
    'Created .local/backfill/teams-example.xlsx (one draft + one duplicate). No database changes.',
  );
}
void main();
