import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { assetEntry } from './asset-queue';
import { applyNames, nameJob, nameable, readNames } from './asset-names';

it('通过真实本机脚本批量命名，保留内容与顺序，仍需确认上传', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'xm-asset-'));
  try {
    const entries = ['甲', '乙'].map((v, i) =>
      assetEntry(i, new File([v], '私有原名' + i + '.png', { type: 'image/png' }), 'CONTENT_IMAGE'),
    );
    if (!nameable(entries)) throw new Error('invalid files');
    const now = Date.now();
    const job = nameJob(entries, 'CONTENT_IMAGE', now);
    const input = join(dir, 'assets.json'),
      output = join(dir, 'names.json');
    const text = JSON.stringify(job);
    expect(text).not.toMatch(/私有原名|甲|乙|fileId|token/);
    writeFileSync(input, text);
    const cli = fileURLToPath(
      new URL('../../../../.agents/skills/xmarching-media/scripts/names.mjs', import.meta.url),
    );
    const run = () =>
      execFileSync(process.execPath, [cli, '--prefix', '铜管组', '--start', '7', input, output], {
        stdio: 'pipe',
      });
    run();
    expect(run).toThrow();
    const reply = readFileSync(output, 'utf8');
    const renamed = applyNames(entries, entries, job, reply, now);
    expect(renamed.map((e) => e.file.name)).toEqual(['铜管组-007.png', '铜管组-008.png']);
    expect(await renamed[0].file.text()).toBe('甲');
    expect(renamed.every((e) => e.phase === 'ready')).toBe(true);
    expect(() => applyNames([...entries].reverse(), entries, job, reply, now)).toThrow();
    expect(() => readNames(reply, job, now + 1800000)).toThrow();
    expect(nameable([{ ...entries[0], phase: 'failed' }, entries[1]])).toBe(false);
    for (const invalid of [
      { batch: 'other' },
      { names: ['a', 'A'] },
      { names: ['x', '../a'] },
      { names: ['file.pdf', 'b'] },
      { names: ['x'] },
      { upload: true },
    ]) {
      expect(() =>
        readNames(JSON.stringify({ ...JSON.parse(reply), ...invalid }), job, now),
      ).toThrow();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
