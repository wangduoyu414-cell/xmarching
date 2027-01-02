import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./desk.mjs', import.meta.url));
const scenes = [
  'article',
  'event',
  'schedule',
  'registration',
  'result',
  'course',
  'camp',
  'enrollment',
  'homework',
  'review',
  'live',
  'attendance',
  'membership',
  'product',
  'message',
  'order',
  'drive',
  'finance',
  'report',
  'feedback',
  'new_article',
  'new_event',
  'new_course',
];
function invoke(file, steps) {
  const input =
    steps
      .map(([method, params], id) => JSON.stringify({ jsonrpc: '2.0', id, method, params }))
      .join('\n') + '\n';
  return spawnSync(process.execPath, [script, 'serve', file], {
    input,
    encoding: 'utf8',
    timeout: 10000,
  });
}
test('real MCP processes expose only the current staff task and never overwrite a proposal', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'xm-staff-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const work of scenes) {
    const batch = randomUUID(),
      file = join(dir, 'workspace-' + batch + '.json');
    const job = {
      schema: 'xmarching.workspace.v1',
      work,
      batch,
      locale: 'zh-CN',
      expiresAt: new Date(Date.now() + 120000).toISOString(),
      items: [
        {
          row: 1,
          version: 1,
          kind: 'text',
          position: work + '-1',
          label: '核对本条记录',
          text: work === 'article' ? '原稿 A > B' : '',
          max: 600,
        },
      ],
    };
    await writeFile(file, JSON.stringify(job));
    const changes = [{ row: 1, version: 1, value: '请核对提交时间' }];
    const call = (action, args = {}) => [
      'tools/call',
      { name: work + '_' + action, arguments: args },
    ];
    const propose = call('propose', { batch, changes });
    const output = invoke(file, [
      ['tools/list', {}],
      call('read'),
      call('summary'),
      ['tools/call', { name: 'workspace_read', arguments: {} }],
      call('propose', { batch: randomUUID(), changes }),
      call('propose', { batch, changes: [{ ...changes[0], value: '<b>内容</b>' }] }),
      propose,
      propose,
    ]);
    assert.equal(output.status, 0, output.stderr);
    const replies = output.stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line).result);
    assert.deepEqual(
      replies[0].tools.map((x) => x.name),
      ['read', 'propose', 'summary'].map((k) => work + '_' + k),
    );
    assert.deepEqual(JSON.parse(replies[1].content[0].text), job);
    assert.equal(JSON.parse(replies[2].content[0].text).total, 1);
    for (const index of [3, 4, 5, 7]) assert.equal(replies[index].isError, true);
    assert.equal(JSON.parse(replies[6].content[0].text).status, 'awaiting_review');
    const data = JSON.parse(await readFile(join(dir, 'proposal-' + batch + '.json'), 'utf8'));
    assert.deepEqual(data, {
      schema: 'xmarching.proposal.v1',
      work,
      batch,
      locale: 'zh-CN',
      changes,
    });
  }
});
