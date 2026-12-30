import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspect, violation } from './module-boundaries.mjs';

test('共享包可从公开子路径导入，不能穿透到源码或向上依赖应用', () => {
  const app = 'apps/learn/src/view.ts';
  assert.equal(violation(app, '@xmarching/timeline/stage3d'), undefined);
  assert.ok(violation(app, '@xmarching/timeline/src/index'));
  assert.ok(violation(app, '@xmarching/admin'));
  assert.ok(violation(app, '../../../packages/timeline/src/index'));
  assert.ok(violation('packages/timeline/src/actions.ts', '../../../apps/learn/src/view'));
  assert.equal(violation('packages/community-ui/src/view.tsx', '@xmarching/api-types'), undefined);
});

test('导入、再导出、动态导入和 require 都不能跨应用，忽略注释和普通字符串', () => {
  const problems = inspect(
    'apps/web/src/routes.ts',
    [
      "import type { A } from '../../learn/src/session';",
      "export * from '../../admin/src/view';",
      "const load = () => import('../../../server/src/main');",
      "const legacy = require('../../admin/src/shared');",
      "// import X from '../../learn/src/old';",
      "const href = '../../learn/src/help';",
    ].join('\n'),
  );
  assert.equal(problems.length, 4);
  assert.match(problems[2], /routes.ts:3/);
});

test('领域依赖不倒置，规则可复用数据类型和时间轴', () => {
  assert.ok(violation('server/src/domain/events/calendar.ts', '../../api/admin/events'));
  assert.ok(violation('server/src/domain/results/official-ranking.ts', './rankings'));
  assert.equal(
    violation('server/src/domain/results/result-revisions.ts', './result.dto'),
    undefined,
  );
  const rules = 'apps/learn/src/components/studio/drill/drill-warnings.ts';
  assert.equal(violation(rules, '@xmarching/timeline'), undefined);
  assert.ok(violation(rules, '@/lib/client'));
  assert.ok(violation(rules, './DrillEditor'));
  assert.ok(violation(rules, 'react'));
});

test('规则可以共享类型，但不能加载同一入口的请求实现', () => {
  const file = 'apps/admin/src/management/results/workspace.ts';
  assert.deepEqual(inspect(file, "import type { Row } from '../model';"), []);
  assert.deepEqual(inspect(file, "import { type Schemas } from '@xmarching/api-types';"), []);
  for (const code of [
    "import { request, type Row } from '../model';",
    "export { request } from '../model';",
    "import { createApiClient } from '@xmarching/api-types';",
    "import type { Row } from '../model'; const load = () => import('../model');",
  ])
    assert.equal(inspect(file, code).length, 1);
});

test('试点跨模块写入需要所属模块的事务入口，保留事实查询', () => {
  const source = 'server/src/domain/registrations/transitions.ts';
  assert.equal(
    inspect(source, 'await tx.team.findFirst({});await ensureRegistrationTeam(tx,row,id)').length,
    0,
  );
  assert.equal(
    inspect(source, 'tx.team.create({});db.client.seasonChecklistItem.createMany({})').length,
    2,
  );
  assert.equal(
    inspect('server/src/domain/content/news-revisions.ts', 'tx.article.update({})').length,
    1,
  );
  assert.equal(
    inspect('server/src/domain/auth/account-deletion.ts', 'tx.file.updateMany({})').length,
    1,
  );
  assert.equal(
    inspect('server/src/domain/payments/payments.ts', 'client.order.update({})').length,
    1,
  );
});
