import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { makeWorkspace, readProposal, type Workspace } from '@xmarching/community-ui/workspace';
import {
  websiteWork,
  websiteChanges,
  matchesSave,
  samePosition,
  eligiblePosition,
} from './website-work';
import type { Field } from './website-fields';

const desk = fileURLToPath(
  new URL('../../../../.agents/skills/xmarching-workspace/scripts/desk.mjs', import.meta.url),
);
const text: Field = {
  slot: 'home.eventsTitle',
  label: '年度赛事',
  group: 'home',
  original: '赛季 {year}',
  version: 2,
  restricted: false,
  draft: { text: '本季 {year}' },
};
const image: Field = {
  ...text,
  slot: 'image.home.academy',
  aspect: '16 / 10',
  draft: { fileId: 'internal-ID', url: 'https://images.invalid/a', alt: '排练' },
};
const nodes = [
  { year: '2026', title: '赛季', text: '新赛季' },
  { year: '2025', title: '往期', text: '上一季' },
];
const story: Field = { ...text, slot: 'home.storyNodes', draft: { nodes } };
const event: Field = {
  ...text,
  slot: 'home.partnerEvent',
  draft: undefined,
  events: [{ id: 'event-ID', name: '联赛', slug: 'season' }],
};
const edits = [
  { row: 1, version: 2, value: '{year} 年度赛事' },
  { row: 2, version: 2, value: { from: 2, alt: '合奏练习' } },
  { row: 3, version: 2, value: [...nodes].reverse() },
  { row: 4, version: 2, value: { choice: 1 } },
];
const fields = [text, image, story, event];
function files(run: (task: string, output: string) => void) {
  const folder = mkdtempSync(join(tmpdir(), 'xm-work-'));
  try {
    run(join(folder, 'workspace.json'), join(folder, 'proposal.json'));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
function envelope(job: Workspace, changes: unknown, extra: object = {}) {
  return JSON.stringify({
    schema: 'xmarching.proposal.v1',
    batch: job.batch,
    locale: job.locale,
    work: job.work,
    changes,
    ...extra,
  });
}
describe('operator and teacher workspaces', () => {
  it('runs the desktop MCP process and reads the saved proposal with the browser protocol', () => {
    files((task, output) => {
      const job = websiteWork('zh-CN', fields, false, Date.now());
      writeFileSync(task, JSON.stringify(job));
      for (const word of ['internal-ID', 'https://', 'event-ID'])
        expect(JSON.stringify(job)).not.toContain(word);
      const submit = {
        method: 'tools/call',
        params: { name: 'workspace_propose', arguments: { batch: job.batch, changes: edits } },
      };
      const input =
        [
          { method: 'initialize', params: { protocolVersion: '2025-11-25' } },
          { method: 'tools/list' },
          { method: 'tools/call', params: { name: 'workspace_read' } },
          submit,
          submit,
        ]
          .map((req, id) => JSON.stringify({ jsonrpc: '2.0', id, ...req }))
          .join('\n') + '\n';
      const replies = execFileSync(process.execPath, [desk, 'serve', task], {
        input,
        encoding: 'utf8',
      })
        .trim()
        .split('\n')
        .map((s) => JSON.parse(s).result);
      expect(replies[0].protocolVersion).toBe('2025-11-25');
      expect(replies[1].tools.map((tool: { name: string }) => tool.name)).toEqual([
        'workspace_read',
        'workspace_propose',
      ]);
      expect(JSON.parse(replies[2].content[0].text)).toEqual(job);
      expect(JSON.parse(replies[3].content[0].text).status).toBe('awaiting_review');
      expect(replies[4].isError).toBe(true);
      const changes = websiteChanges(
        job,
        fields,
        readProposal(readFileSync(output, 'utf8'), job, Date.now()),
      );
      expect(changes.map((c) => c.body)).toEqual([
        { action: 'save', version: 2, text: edits[0].value },
        { action: 'save', version: 2, fileId: 'internal-ID', alt: '合奏练习' },
        { action: 'save', version: 2, nodes: edits[2].value },
        { action: 'save', version: 2, eventId: 'event-ID' },
      ]);
      for (const change of changes) {
        const saved = { ...change.field, version: 3, draft: change.preview };
        expect(matchesSave(change, saved)).toBe(true);
        expect(matchesSave(change, { ...saved, version: 4 })).toBe(false);
        expect(matchesSave(change, { ...saved, draft: { reset: true } })).toBe(false);
        expect(samePosition(change.field, saved)).toBe(false);
      }
    });
  }, 30000);
  it('stops the old desktop process from reading or proposing after a manifest is replaced', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'xm-replace-'));
    const task = join(folder, 'workspace.json');
    const job = websiteWork('zh-CN', fields, false, Date.now());
    writeFileSync(task, JSON.stringify(job));
    const child = spawn(process.execPath, [desk, 'serve', task]);
    const lines = createInterface({ input: child.stdout });
    const replies = lines[Symbol.asyncIterator]();
    const call = async (id: number, name: string, args: object) => {
      child.stdin.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id,
          method: 'tools/call',
          params: { name, arguments: args },
        }) + '\n',
      );
      const line = await replies.next();
      if (line.done) throw new Error('MCP process stopped');
      return JSON.parse(line.value).result;
    };
    try {
      const first = await call(1, 'workspace_read', {});
      expect(JSON.parse(first.content[0].text).batch).toBe(job.batch);
      writeFileSync(task, JSON.stringify(websiteWork('zh-CN', [text], false, Date.now())));
      const read = await call(2, 'workspace_read', {});
      expect(read.isError).toBe(true);
      expect(read.content[0].text).toContain('重新连接');
      expect(
        (await call(3, 'workspace_propose', { batch: job.batch, changes: edits })).isError,
      ).toBe(true);
      expect(existsSync(join(folder, 'proposal.json'))).toBe(false);
    } finally {
      child.stdin.end();
      lines.close();
      child.kill();
      rmSync(folder, { recursive: true, force: true });
    }
  }, 30000);
  it('keeps two downloaded batches in one folder separate across client versions', () => {
    files((path, output) => {
      const folder = dirname(path);
      const jobs = ['2025-06-18', '2025-11-25'].map((protocolVersion) => {
        const job = websiteWork('zh-CN', fields, false, Date.now());
        const task = join(folder, 'workspace-' + job.batch + '.json');
        writeFileSync(task, JSON.stringify(job));
        const input =
          [
            { method: 'initialize', params: { protocolVersion } },
            {
              method: 'tools/call',
              params: {
                name: 'workspace_propose',
                arguments: { batch: job.batch, changes: edits },
              },
            },
          ]
            .map((req, id) => JSON.stringify({ jsonrpc: '2.0', id, ...req }))
            .join('\n') + '\n';
        const [init, reply] = execFileSync(process.execPath, [desk, 'serve', task], {
          input,
          encoding: 'utf8',
        })
          .trim()
          .split('\n')
          .map((s) => JSON.parse(s).result);
        expect(init.protocolVersion).toBe(protocolVersion);
        const file = 'proposal-' + job.batch + '.json';
        expect(JSON.parse(reply.content[0].text).file).toBe(file);
        return { job, file };
      });
      expect(existsSync(output)).toBe(false);
      for (const { job, file } of jobs) {
        const contents = readFileSync(join(folder, file), 'utf8');
        expect(readProposal(contents, job, Date.now())).toHaveLength(edits.length);
      }
    });
  }, 30000);
  it('runs the command line workflow with a teacher draft, no upload or assignment', () => {
    files((task, output) => {
      const job = makeWorkspace(
        'lesson',
        'zh-CN',
        [
          {
            position: 'homework',
            version: 0,
            kind: 'lesson',
            subject: '合奏',
            label: '练习要求',
            mode: 'AUDIO',
            target: '第 3 小节',
            notes: '慢练',
            title: '原题',
            instructions: '',
          },
        ],
        Date.now(),
      );
      writeFileSync(task, JSON.stringify(job));
      const value = { title: '第 3 小节', instructions: '慢速录一遍。\n对齐第一拍。' };
      const input = JSON.stringify([{ row: 1, version: 0, value }]);
      const result = execFileSync(process.execPath, [desk, 'propose', task], {
        input,
        encoding: 'utf8',
      });
      expect(readProposal(result, job, Date.now())).toEqual([{ kind: 'lesson', value, row: 1 }]);
      const wrong = spawnSync(process.execPath, [desk, 'propose', task, output], {
        input: JSON.stringify([{ row: 1, version: 0, value: { ...value, student: 'x' } }]),
      });
      expect(wrong.status).toBe(1);
      expect(existsSync(output)).toBe(false);
    });
  }, 30000);
  it('rejects stale, duplicated, unselected and cross-context changes before saving', () => {
    const at = Date.now(),
      job = websiteWork('zh-CN', fields, false, at);
    for (const extra of [
      { batch: 'other' },
      { locale: 'en' },
      { work: 'lesson' },
      { action: 'publish' },
      { schema: 'xmarching.workspace.v1' },
    ])
      expect(() => readProposal(envelope(job, edits, extra), job, at)).toThrow();
    expect(() => readProposal(envelope(job, edits), job, at + 1800000)).toThrow();
    for (const changes of [
      [],
      [edits[0], edits[0]],
      [{ ...edits[0], row: 5 }],
      [{ ...edits[0], version: 1 }],
      [{ ...edits[1], value: { from: 1, alt: '' } }],
      [{ ...edits[1], value: { from: 2, alt: '排练' } }],
      [{ ...edits[2], value: nodes.map(({ year, title, text }) => ({ title, text, year })) }],
      [{ ...edits[2], value: [{ ...nodes[0], year: '25' }] }],
      [{ ...edits[3], value: { choice: 0 } }],
      [{ ...edits[0], action: 'publish' }],
      [{ ...edits[0], value: '<b>draft</b>' }],
    ]) {
      expect(() => readProposal(envelope(job, changes), job, at)).toThrow();
    }
  });
  it('revalidates the partner choices and rejects unchanged stories and images in the desktop tool', () => {
    expect(samePosition(event, { ...event, events: [] })).toBe(false);
    for (const update of [{ id: 'changed' }, { slug: 'changed' }, { name: '新赛季' }]) {
      const choices = event.events?.map((e) => ({ ...e, ...update }));
      expect(samePosition(event, { ...event, events: choices })).toBe(false);
    }
    files((task, output) => {
      const job = websiteWork('zh-CN', fields, false, Date.now());
      writeFileSync(task, JSON.stringify(job));
      for (const change of [
        { ...edits[1], value: { from: 2, alt: '排练' } },
        { ...edits[2], value: nodes },
      ]) {
        const reply = spawnSync(process.execPath, [desk, 'propose', task, output], {
          input: JSON.stringify([change]),
        });
        expect(reply.status).toBe(1);
        expect(existsSync(output)).toBe(false);
      }
    });
  }, 30000);
  it('keeps fallback updates, private settings and incompatible images out of a batch', () => {
    expect(eligiblePosition({ ...text, restricted: true }, false)).toBe(false);
    expect(eligiblePosition({ ...text, slot: 'home.fee', restricted: true }, true)).toBe(false);
    expect(
      eligiblePosition({ ...text, slot: 'nav.login', group: 'nav', restricted: true }, true),
    ).toBe(false);
    expect(eligiblePosition({ ...text, group: 'onlinePay', restricted: true }, true)).toBe(false);
    expect(eligiblePosition({ ...text, draft: { reset: true } }, true)).toBe(false);
    expect(eligiblePosition({ ...text, legacy: true }, true)).toBe(false);
    expect(samePosition(text, { ...text, draft: { text: '更新' } })).toBe(false);
    expect(() => websiteWork('zh-CN', [text, text], true, Date.now())).toThrow();
    const job = websiteWork(
      'zh-CN',
      [image, { ...image, slot: 'image.event.tall', aspect: '4 / 3' }],
      true,
      Date.now(),
    );
    expect(() => readProposal(envelope(job, [{ ...edits[1], row: 1 }]), job, Date.now())).toThrow();
  });
});

it('offers only defined design options to site administrators and rejects free-form styles', () => {
  const slot: Field = {
    slot: 'design.palette',
    label: '网站设计 · 官网主色',
    group: 'design',
    original: 'stadium',
    version: 0,
    restricted: true,
  };
  expect(() => websiteWork('zh-CN', [slot], false, Date.now())).toThrow();
  const job = websiteWork('zh-CN', [slot], true, Date.now());
  const edits = [{ row: 1, version: 0, value: 'pine' }];
  expect(
    websiteChanges(job, [slot], readProposal(envelope(job, edits), job, Date.now()))[0].body,
  ).toEqual({ version: 0, action: 'save', text: 'pine' });
  expect(() =>
    readProposal(envelope(job, [{ ...edits[0], value: 'custom' }]), job, Date.now()),
  ).toThrow();
});

it('verifies persisted story rows independently of object key order while keeping their display order', () => {
  const job = websiteWork('zh-CN', [story], false, Date.now());
  const planned = [...nodes].reverse();
  const edits = readProposal(
    envelope(job, [{ row: 1, version: 2, value: planned }]),
    job,
    Date.now(),
  );
  const [change] = websiteChanges(job, [story], edits);
  const saved = {
    ...story,
    version: 3,
    draft: { nodes: planned.map(({ year, title, text }) => ({ text, year, title })) },
  };
  expect(matchesSave(change, saved)).toBe(true);
  expect(matchesSave(change, { ...saved, draft: { nodes } })).toBe(false);
  expect(
    matchesSave(change, {
      ...saved,
      draft: { nodes: planned.map((n) => ({ ...n, text: n.text + '改动' })) },
    }),
  ).toBe(false);
});
