import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Originals may be checked out on Windows. Only text line endings are portable.
export function checkOriginals(root) {
  const manifest = readFileSync(resolve(root, 'docs/originals.sha256'), 'utf8');
  const files = new Set();
  const problems = [];
  for (const line of manifest.trimEnd().split(/\r?\n/)) {
    const [, hash, file] = line.match(/^([a-f0-9]{64})  ((?:apps|server|docs)\/.+)$/u) ?? [];
    if (!file || file.includes('\\') || file.split('/').includes('..') || files.has(file))
      throw new Error('原件清单格式错误或路径重复 ' + line);
    files.add(file);
    try {
      const bytes = readFileSync(resolve(root, file));
      const content = /\.(?:md|txt|html|jsonl?|js|ts|svg)$/i.test(file)
        ? bytes.toString('utf8').replace(/\r\n/g, '\n')
        : bytes;
      if (createHash('sha256').update(content).digest('hex') !== hash)
        problems.push('原件被改写 ' + file);
    } catch {
      problems.push('无法读取原件 ' + file);
    }
  }
  if (files.size < 638) problems.push('原件清单不完整');
  if (problems.length) throw new Error(problems.join('\n'));
  return files;
}
