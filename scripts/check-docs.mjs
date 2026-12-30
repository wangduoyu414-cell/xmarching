// Run from the repository root with Node 22+. No running services required.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkTaskCards } from './check-task-cards.mjs';
import { checkOriginals } from './check-originals.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const originals = checkOriginals(root);
const read = (file) => readFileSync(resolve(root, file), 'utf8').replace(/\r\n/g, '\n');
const errors = new Set();
const check = (ok, message) => {
  if (!ok) errors.add(message);
};
const list = (folder, name) =>
  readdirSync(resolve(root, folder), { recursive: true })
    .map((s) => s.replaceAll('\\', '/'))
    .filter(name);
const md = new Map();
for (const dir of ['docs', 'contracts', 'deploy']) {
  for (const file of list(dir, (name) => name.endsWith('.md'))) {
    md.set(dir + '/' + file, read(dir + '/' + file));
  }
}
for (const file of [
  'README.md',
  'apps/learn/README.md',
  'server/README.md',
  'server/prisma/seed/assets/README.md',
  'server/assets/mock-video/README.md',
])
  md.set(file, read(file));

const header = read('apps/web/src/components/layout/SiteHeader.tsx');
const academy = header.match(/href:\s*'([^']+)',\s*label: t\('academy'\)/)?.[1];
check(
  academy &&
    header.includes('href="' + academy + '"') &&
    md.get('docs/current.md').includes('「学堂」直达 `' + academy + '`') &&
    existsSync(resolve(root, 'apps/learn/src/app/page.tsx')),
  '核对主导航、窄屏入口与现状说明中的学堂路径',
);
let links = 0;
let archived = 0;
for (const [file, body] of md) {
  // Frozen handoffs cite earlier local paths and private threads. Their exact text was
  // verified above. Links into those files from current documentation are still checked.
  if (originals.has(file) && file.startsWith('docs/handoff/')) {
    archived++;
    continue;
  }
  const anchors = [...body.matchAll(/<a id="([^"]+)"/g)].map((m) => m[1]);
  check(new Set(anchors).size === anchors.length, file + ' 有重复锚点');
  for (const [, url] of body.matchAll(/\]\(([^)\n]+)\)/g)) {
    if (/^(?:https?:|mailto:|tel:)/i.test(url)) continue;
    const [ref, id] = decodeURIComponent(url).split('#');
    const target = ref ? join(dirname(file), ref).replaceAll('\\', '/') : file;
    check(existsSync(resolve(root, target)), file + ' 链接失效 ' + url);
    if (id && md.has(target)) {
      const targetBody = md.get(target);
      const headings = [...targetBody.matchAll(/^#+ (.+)$/gm)].map((m) =>
        m[1]
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s_-]/gu, '')
          .replace(/\s/g, '-'),
      );
      check(
        targetBody.includes('id="' + id + '"') || headings.includes(id),
        file + ' 缺少锚点 ' + url,
      );
    }
    links++;
  }
}

const catalog = md.get('docs/catalog.md');
const plan = md.get('docs/plan.md');
const byId = new Map();
const stages = { P: '首版标配', O: '按需启用', I: '迭代补强', S: '专项交付' };
const graph = new Map();
const assigned = new Set();
const requirements = new Map();
for (const row of catalog.split('\n').filter((l) => l.startsWith('| <a '))) {
  const [, anchor, id] = row.match(/id="(\w+)"><\/a>\*\*([A-H]\d\d)\*\*/) ?? [];
  const [, stage, work, slug] = row.match(/\| (\S+) \[([POIS]\d\d)\]\(plan\.md#(\w+)\)/) ?? [];
  check(
    row.split('|').length === 8 &&
      id &&
      work &&
      id.toLowerCase() === anchor &&
      work.toLowerCase() === slug &&
      stage === stages[work[0]],
    '清单行的编号、列数或批次有误 ' + row.slice(0, 86),
  );
  check(!byId.has(id), '清单项重复 ' + id);
  byId.set(id, work);
  for (const key of row.split('|')[1].match(/R\d\d/g) ?? []) {
    if (!requirements.has(key)) requirements.set(key, []);
    requirements.get(key).push(id);
  }
}
for (const block of plan.split(/^### (?=[POIS]\d\d)/m).slice(1)) {
  const work = block.slice(0, 3);
  const scope = block.match(/^\*\*范围\*\* (.+?)　\*\*前置\*\* (.+)$/m);
  check(
    !graph.has(work) &&
      scope &&
      block.includes('**验收与退路**') &&
      block.includes('**落点**') &&
      block.includes('**回归**'),
    work + ' 重复或缺少执行信息',
  );
  if (!scope) continue;
  const items = [...scope[1].matchAll(/\[([A-H]\d\d)\]\(catalog\.md#(\w+)\)/g)];
  check(items.length > 0, work + ' 无清单项');
  for (const [, id, slug] of items) {
    check(
      id.toLowerCase() === slug && byId.get(id) === work && !assigned.has(id),
      work + ' 归属不一致或重复 ' + id,
    );
    assigned.add(id);
  }
  const requires = [...scope[2].matchAll(/\[([POIS]\d\d)\]\(#(\w+)\)/g)];
  check(scope[2] === '可直接开始' || requires.length > 0, work + ' 前置项不可解析');
  for (const [, key, slug] of requires)
    check(key.toLowerCase() === slug, work + ' 前置链接错位 ' + key);
  graph.set(
    work,
    requires.map((m) => m[1]),
  );
}
for (const id of byId.keys()) check(assigned.has(id), '缺少工作包 ' + id);
const tasks = checkTaskCards(md, byId, check);
const seen = new Set();
function visit(key, trail = []) {
  check(graph.has(key), '缺少工作包 ' + key);
  if (trail.includes(key)) {
    errors.add('循环依赖 ' + [...trail, key].join(' → '));
    return;
  }
  if (seen.has(key)) return;
  for (const parent of graph.get(key) ?? []) visit(parent, [...trail, key]);
  seen.add(key);
}
for (const key of graph.keys()) visit(key);
const totals = Object.keys(stages).map(
  (p) => [...byId.values()].filter((k) => k?.startsWith(p)).length,
);
const expected = catalog
  .match(/^\| \*\*总数\*\* (.+)$/m)?.[1]
  .match(/\d+/g)
  ?.map(Number);
check([...totals, byId.size].join() === expected?.join(), '批次数量与清单汇总不一致');

const phaseCounts = [...plan.matchAll(/^\| \[([^\]]+)\]\(#[a-z]+\) \| (\d+) \|/gm)];
for (const [i, name] of Object.values(stages).entries()) {
  check(
    phaseCounts.some(([, title, count]) => title === name && Number(count) === totals[i]),
    '计划总数不一致 ' + name,
  );
}
const indexedRequirements = new Set();
for (const [, key, section] of catalog.matchAll(/\| (R\d\d) \| ([^|\n]+)/g)) {
  const ids = [...section.matchAll(/\[([A-H]\d\d)\]\(#(\w+)\)/g)].map(([, id, slug]) => {
    check(id.toLowerCase() === slug, key + ' 需求链接错位 ' + id);
    return id;
  });
  check(
    !indexedRequirements.has(key) && requirements.get(key)?.sort().join() === ids.sort().join(),
    key + ' 需求索引不一致',
  );
  indexedRequirements.add(key);
}
check(requirements.size === indexedRequirements.size, '缺少需求索引');

const routes = new Map();
for (const [, key, route, target] of catalog.matchAll(
  /\[([WLM]\d+) \x60([^\x60]+)\x60\]\(([^)]+)\)/g,
)) {
  const entry = route + ' ' + decodeURIComponent(target);
  check(!routes.has(key) || routes.get(key) === entry, key + ' 指向多个入口');
  routes.set(key, entry);
}
function compare(prefix, actual) {
  const entries = [...routes].filter(([key]) => key.startsWith(prefix)).map(([, entry]) => entry);
  const indexed = new Set(entries);
  check(entries.length === indexed.size, prefix + ' 入口编号重复');
  for (const entry of actual) check(indexed.has(entry), '清单缺入口 ' + entry);
  for (const entry of entries) check(actual.has(entry), '清单多余入口 ' + entry);
}
for (const app of ['web', 'learn']) {
  const source = 'apps/' + app + '/src/app';
  const files = list(source, (s) => /(^|\/)page\.tsx$/.test(s));
  const entries = files.map((file) => {
    const path = ('/' + file).replace(/\/page\.tsx$/, '').replace(/^\/\[locale\]/, '');
    const route = (app === 'learn' ? '/learn' : '') + path;
    return (route || '/') + ' ../' + source + '/' + file;
  });
  compare(app === 'web' ? 'W' : 'L', new Set(entries));
}
const menu = 'apps/admin/src/menu.tsx';
const leaves = [...read(menu).matchAll(/path: '([^']+)',\s+name: \['([^']+)',[^\]]+\],([^{}]*)/g)]
  .filter((m) => !m[3].includes('children:'))
  .map(([, path, name]) => name + ' ' + path + ' ../' + menu);
compare('M', new Set(leaves));

const defaults = read('server/src/domain/ecosystem/policy.catalog.ts')
  .split('export const FEATURE_DEFAULTS = {')[1]
  .split('}')[0];
const keys = [...defaults.matchAll(/^\s+(\w+):/gm)].map((m) => m[1]);
const listed = [
  ...md
    .get('docs/current.md')
    .split('### 开关与实际业务')
    .at(-1)
    .matchAll(/\x60(\w+)\x60/g),
].map((m) => m[1]);
check(keys.sort().join() === listed.sort().join(), '开关键与策略目录不一致');
if (errors.size) {
  for (const problem of errors) console.error(problem);
  process.exitCode = 1;
} else
  console.log(
    originals.size +
      ' 份原件校验通过，' +
      (md.size - archived) +
      ' 份说明，' +
      links +
      ' 条本地链接，' +
      byId.size +
      ' 项功能（' +
      totals.join('/') +
      '），' +
      graph.size +
      ' 个工作包，' +
      tasks.cards +
      ' 张任务卡，' +
      tasks.gates +
      ' 组外验，' +
      routes.size +
      ' 个页面和菜单入口，' +
      keys.length +
      ' 个开关。',
  );
