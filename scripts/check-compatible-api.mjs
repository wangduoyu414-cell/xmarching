import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';

const methods = new Set(['get', 'put', 'post', 'patch', 'delete', 'head', 'options', 'trace']);
export function compareContracts(previous, current) {
  const issues = [];
  function compare(a, b, path) {
    if (isDeepStrictEqual(a, b)) return;
    if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') {
      issues.push(path);
      return;
    }
    if (Array.isArray(a)) {
      if (!Array.isArray(b)) issues.push(path);
      else if (path.endsWith('/parameters')) {
        const key = (p) => p.$ref ?? p.in + '/' + p.name;
        const index = new Map(b.map((p) => [key(p), p]));
        for (const p of a) compare(p, index.get(key(p)), path + '/' + key(p));
        for (const p of b)
          if (!a.some((item) => key(item) === key(p)) && (p.required || p.$ref))
            issues.push(path + '/' + key(p));
      } else if (path.endsWith('/required') || path.endsWith('/enum')) {
        if (!isDeepStrictEqual([...a].sort(), [...b].sort())) issues.push(path);
      } else issues.push(path);
      return;
    }
    const skip = new Set([
      'description',
      'summary',
      'example',
      'examples',
      'title',
      'externalDocs',
      'tags',
    ]);
    for (const key of Object.keys(a)) {
      if (!skip.has(key) || path.endsWith('/properties')) compare(a[key], b[key], path + '/' + key);
    }
    for (const key of Object.keys(b)) {
      if (Object.hasOwn(a, key) || skip.has(key)) continue;
      if (
        path.endsWith('/properties') ||
        path.endsWith('/responses') ||
        (methods.has(key) && path.startsWith('paths/') && !path.endsWith('/properties'))
      )
        continue;
      if (
        key === 'parameters' &&
        Array.isArray(b[key]) &&
        b[key].every((p) => !p.required && !p.$ref)
      )
        continue;
      issues.push(path + '/' + key);
    }
  }
  for (const [key, route] of Object.entries(previous.paths))
    compare(route, current.paths[key], 'paths/' + key);
  for (const [group, items] of Object.entries(previous.components ?? {})) {
    for (const [name, schema] of Object.entries(items))
      compare(schema, current.components?.[group]?.[name], group + '/' + name);
  }
  compare(previous.security, current.security, 'security');
  return issues;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const rev = process.argv[2];
  if (!rev || !/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(rev))
    throw new Error('请传入上次实际发布的提交或标签');
  const old = JSON.parse(
    execFileSync('git', ['show', rev + ':contracts/openapi.json'], { maxBuffer: 64 * 1024 * 1024 }),
  );
  const current = JSON.parse(
    readFileSync(new URL('../contracts/openapi.json', import.meta.url), 'utf8'),
  );
  const issues = compareContracts(old, current);
  if (issues.length) {
    console.error('需要人工核对的既有接口变化', issues.length, ...issues.slice(0, 40));
    process.exitCode = 1;
  } else
    console.log(
      '旧版契约兼容检查通过',
      rev,
      Object.keys(old.paths).length,
      '个路径',
      Object.keys(old.components.schemas).length,
      '个结构',
    );
}
