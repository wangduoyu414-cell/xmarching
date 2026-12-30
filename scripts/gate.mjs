#!/usr/bin/env node
/**
 * 统一门禁（棘轮）：每张任务卡提交前必须跑，结果只许比基线好，不许比基线差。
 *
 *   node scripts/gate.mjs                    全量（前端 + 后端单测 + 守卫），约 6–10 分钟
 *   node scripts/gate.mjs --scope=front      只跑前端（apps/、packages/）与守卫
 *   node scripts/gate.mjs --scope=server     只跑后端（lint、格式、单测）与守卫
 *   node scripts/gate.mjs --only=guards,front.eslint   只跑指定检查（调试用，不能代替全量）
 *   node scripts/gate.mjs --e2e="live cloud-band"     追加后端 e2e（需本地测试服务、TEST_DATABASE_URL 和 TEST_REDIS_URL）
 *   node scripts/gate.mjs --contract         追加契约同步检查（会重新导出 contracts/openapi.json 并重新生成 api-types）
 *   node scripts/gate.mjs --write-baseline   全部不差于基线时，把变好的结果写回基线（收紧棘轮）
 *   node scripts/gate.mjs --force-baseline   仅限负责人：无条件用当前结果覆盖基线
 *
 * 退出码：0 通过；1 有倒退；2 门禁自身运行出错；3 请求了 e2e 但环境不可用（且没有其他倒退）。
 *
 * 比较规则：
 *   - 已知问题（lint 错误、未格式化文件、失败用例）记为集合：出现基线里没有的新条目 = 倒退。
 *   - max 计数（如 window.confirm 次数、eslint-disable 次数）：比基线多 = 倒退。
 *   - min 计数（如通过的用例数、学堂测试文件数）：比基线少 = 倒退（防止删测试变绿）。
 * 不要为了让门禁变绿去删测试、加 skip、加 eslint-disable 或改基线；这些本身都会被守卫拦下。
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, relative as nativeRelative, sep } from 'node:path';

// 报告、匹配表达式与跨平台基线都使用 Git 风格的斜杠。
const relative = (from, to) => nativeRelative(from, to).split(sep).join('/');
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SERVER = join(ROOT, 'server');
const BASELINE_FILE = join(ROOT, 'scripts', 'gate-baseline.json');

// server 单测用的 Jest 需要 Node ≥ 24.9 才能 require(esm)（依赖 @nestjs/common 的 ESM 入口）。
// 版本不够时每个测试文件都会“无法运行”，报告里显示成“通过用例数下降”这种误导性的倒退，
// 执行者会误以为是自己改坏了代码去动测试，所以在这里直接拦下。
{
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 24 || (major === 24 && minor < 9)) {
    console.error(
      `门禁需要 Node ≥ 24.9（当前 ${process.version}）：server 测试的 Jest 依赖 require(esm)。\n` +
        '请改用满足要求的 node 启动，例如：~/.local/bin/node scripts/gate.mjs',
    );
    process.exit(2);
  }
}

const TMP = mkdtempSync(join(tmpdir(), 'xm-gate-'));

// 子进程 PATH 必须在任何 run()/git() 调用之前就绪（模块顶层第 207 行就会用到），
// 所以在顶部初始化；buildPath 是函数声明，已被提升到这里可以安全调用。
const GATE_PATH = buildPath();

const FRONT_TEST_PACKAGES = [
  '@xmarching/web',
  '@xmarching/learn',
  '@xmarching/admin',
  '@xmarching/timeline',
  '@xmarching/api-types',
  '@xmarching/community-ui',
];

// 与 GATE_PATH 同理：模块顶层的检查循环会直接调用 serverUnit()，
// 这个常量必须在这里（任何 fn() 调用之前）初始化，否则触发 TDZ。
const JEST_UNIT = [
  '--experimental-vm-modules',
  'node_modules/jest/bin/jest.js',
  '--runInBand',
  '--config',
  'jest.config.cjs',
  '--transform',
  JSON.stringify({
    '^.+\\.tsx?$': [join(ROOT, 'scripts', 'jest-compiled.cjs'), { outDir: join(TMP, 'server') }],
  }),
];

/** 守卫：源码里的已知问题计数，随任务卡完成逐步降为 0，降下来之后不许回升。 */
const GUARDS = [
  {
    id: 'G01',
    card: 'B1',
    title: '浏览器原生确认框 window.confirm(',
    dirs: ['apps/learn/src', 'apps/web/src'],
    exts: ['.ts', '.tsx'],
    pattern: /window\.confirm\(/g,
    mode: 'max',
  },
  {
    id: 'G02',
    card: 'A1/A2',
    title: '前端写死的验收站域名 wangduoyu',
    dirs: ['apps/web/src', 'apps/learn/src', 'apps/admin/src'],
    exts: ['.ts', '.tsx'],
    pattern: /wangduoyu/g,
    mode: 'max',
  },
  {
    id: 'G03',
    card: 'A1/A2',
    title: '按昵称是否为 admin 判断后台入口',
    dirs: ['apps/web/src', 'apps/learn/src'],
    exts: ['.ts', '.tsx'],
    pattern: /nickname\.toLowerCase\(\)\s*===\s*'admin'/g,
    mode: 'max',
  },
  {
    id: 'G04',
    card: 'A3',
    title: '登录框占位符里提示 admin 用户名',
    dirs: ['apps/web/messages'],
    exts: ['.json'],
    pattern: /"accountPlaceholder":\s*"[^"]*admin/g,
    mode: 'max',
  },
  {
    id: 'G05',
    card: 'A7',
    title: 'AI 伴学写死的“（本机演示）”课时',
    dirs: ['apps/learn/src'],
    exts: ['.ts', '.tsx'],
    pattern: /（本机演示）/g,
    mode: 'max',
  },
  {
    id: 'G06',
    card: 'B5',
    title: '摄像头跟练的帧差假打分 getImageData(',
    dirs: ['apps/learn/src/components/lesson'],
    exts: ['.ts', '.tsx'],
    pattern: /getImageData\(/g,
    mode: 'max',
  },
  {
    id: 'G07',
    card: 'A9',
    title: "展示数据脚本里的弱口令 argon2.hash('2026'",
    dirs: ['deploy'],
    exts: ['.mjs', '.js', '.ts', '.cjs'],
    pattern: /argon2\.hash\('2026'/g,
    mode: 'max',
  },
  {
    id: 'G08',
    card: 'A5',
    title: '直播同步课件下拉用课程 id（value={c.id}）',
    dirs: ['apps/learn/src/components/live'],
    exts: ['.tsx'],
    pattern: /value=\{c\.id\}/g,
    mode: 'max',
  },
  {
    id: 'G09',
    card: 'A1',
    title: '官网公开的管理后台链接 AdminPortalLink',
    dirs: ['apps/web/src'],
    exts: ['.ts', '.tsx'],
    pattern: /AdminPortalLink/g,
    mode: 'max',
  },
  {
    id: 'G10',
    card: '全局',
    title: '测试里的 .only / .skip / xit / xdescribe',
    dirs: ['apps', 'packages', 'server/test'],
    exts: ['.ts', '.tsx'],
    fileFilter: (p) => /\.(test|spec)\.tsx?$/.test(p),
    pattern: /\b(?:describe|it|test)\.(?:only|skip)\(|\bx(?:it|describe)\(/g,
    mode: 'max',
  },
  {
    id: 'G11',
    card: '全局',
    title: 'eslint-disable 压制次数',
    dirs: ['apps', 'packages', 'server/src', 'server/test'],
    exts: ['.ts', '.tsx', '.mjs'],
    pattern: /eslint-disable/g,
    mode: 'max',
  },
  {
    id: 'G12',
    card: '全局',
    title: '@ts-ignore / @ts-nocheck 压制次数',
    dirs: ['apps', 'packages', 'server/src', 'server/test'],
    exts: ['.ts', '.tsx'],
    pattern: /@ts-(?:ignore|nocheck)/g,
    mode: 'max',
  },
  {
    id: 'G13',
    card: 'A0/C8',
    title: '学堂（apps/learn）测试文件数',
    dirs: ['apps/learn/src'],
    exts: ['.ts', '.tsx'],
    fileFilter: (p) => /\.test\.tsx?$/.test(p),
    countFiles: true,
    mode: 'min',
  },
];

const SKIP_DIRS = new Set([
  'node_modules',
  '.next',
  '.local',
  'dist',
  'build',
  'generated',
  '.turbo',
  'coverage',
]);

// ---------------------------------------------------------------------------

const args = parseArgs(process.argv.slice(2));
const baseline = existsSync(BASELINE_FILE) ? JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) : null;

const CHECKS = [
  { id: 'front.typecheck', scope: 'front', fn: frontTypecheck },
  { id: 'front.eslint', scope: 'front', fn: frontEslint },
  { id: 'front.prettier', scope: 'front', fn: frontPrettier },
  { id: 'front.tests', scope: 'front', fn: frontTests },
  { id: 'boundaries', scope: 'both', fn: boundaries },
  { id: 'guards', scope: 'both', fn: guards },
  { id: 'server.eslint', scope: 'server', fn: serverEslint },
  { id: 'server.prettier', scope: 'server', fn: serverPrettier },
  { id: 'server.unit', scope: 'server', fn: serverUnit },
];

const selected = CHECKS.filter((c) =>
  args.only.length
    ? args.only.includes(c.id)
    : args.scope === 'all' || c.scope === 'both' || c.scope === args.scope,
);

const head = git(['rev-parse', '--short', 'HEAD']);
const results = {};
let runError = false;
for (const c of selected) {
  const t0 = Date.now();
  log(`… ${c.id}`);
  try {
    results[c.id] = c.fn();
  } catch (e) {
    runError = true;
    results[c.id] = { error: String(e?.stack ?? e) };
  }
  results[c.id].seconds = Math.round((Date.now() - t0) / 1000);
}
let e2eUnavailable = false;
if (args.e2e !== null) {
  const t0 = Date.now();
  log('… server.e2e');
  const r = serverE2e(args.e2e);
  if (r.unavailable) e2eUnavailable = true;
  results['server.e2e'] = { ...r, seconds: Math.round((Date.now() - t0) / 1000) };
}
if (args.contract) {
  const t0 = Date.now();
  log('… contract');
  try {
    results.contract = contractSync();
  } catch (e) {
    runError = true;
    results.contract = { error: String(e?.stack ?? e) };
  }
  results.contract.seconds = Math.round((Date.now() - t0) / 1000);
}

// ---------------------------------------------------------------------------
// 比较与报告

const report = compareAll(results, baseline);
printReport(report, head);

if (args.forceBaseline) {
  writeBaseline(results, baseline, true);
} else if (args.writeBaseline) {
  if (report.regressions.length || runError) {
    log('\n✖ 有倒退或运行错误，拒绝写回基线。');
  } else {
    writeBaseline(results, baseline, false);
  }
}

rmSync(TMP, { recursive: true, force: true });
if (args.json) process.stdout.write(JSON.stringify({ head, results, report }, null, 2) + '\n');
process.exit(runError ? 2 : report.regressions.length ? 1 : e2eUnavailable ? 3 : 0);

// ---------------------------------------------------------------------------
// 各项检查

function frontTypecheck() {
  const r = run('pnpm', ['-r', 'typecheck']);
  return { ok: r.code === 0, tail: r.code === 0 ? '' : tail(r.out, 40) };
}

function eslintJson(cwd, targets, extra = []) {
  const out = join(TMP, `eslint-${Math.random().toString(36).slice(2)}.json`);
  const r = run('pnpm', ['exec', 'eslint', ...targets, ...extra, '-f', 'json', '-o', out], { cwd });
  if (!existsSync(out)) throw new Error('eslint 没有产出结果：\n' + tail(r.out, 30));
  const rows = JSON.parse(readFileSync(out, 'utf8'));
  const errors = {};
  let warnings = 0;
  for (const f of rows) {
    const rel = relative(ROOT, f.filePath);
    for (const m of f.messages) {
      if (m.severity === 2) {
        const key = `${rel}|${m.ruleId ?? 'parse'}`;
        errors[key] = (errors[key] ?? 0) + 1;
      } else warnings += 1;
    }
  }
  return { errors, warnings };
}

function frontEslint() {
  return eslintJson(ROOT, ['apps', 'packages'], ['--ignore-pattern', '**/.local/**']);
}

function serverEslint() {
  return eslintJson(SERVER, ['src', 'test', 'scripts', 'prisma/seed']);
}

function prettierList(cwd, targets) {
  const r = run(
    'pnpm',
    [
      'exec',
      'prettier',
      '--list-different',
      ...(process.platform === 'win32' ? ['--end-of-line', 'auto'] : []),
      ...targets,
    ],
    { cwd },
  );
  if (r.code > 1) throw new Error('prettier 运行失败：\n' + tail(r.out, 30));
  // 只认真实存在的文件路径，pnpm 的“Done in …”之类提示行会被过滤掉
  const files = r.out
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('[') && existsSync(join(cwd, l)))
    .map((l) => relative(ROOT, join(cwd, l)))
    .sort();
  // --list-different 只在有文件没格式化时退出 1，并且会列出文件；退出 1 却一个文件都没列，
  // 多半是命令没找到（pnpm 的 “Command "prettier" not found” 也是退出 1），不能当作“全部已格式化”
  if (r.code === 1 && files.length === 0)
    throw new Error('prettier 没有正常运行：\n' + tail(r.out, 30));
  return { unformatted: files };
}

function frontPrettier() {
  return prettierList(ROOT, ['apps', 'packages']);
}

function serverPrettier() {
  return prettierList(SERVER, ['src', 'test', 'scripts/*.ts', 'prisma/seed']);
}

function frontTests() {
  const perPackage = {};
  const failures = [];
  for (const name of FRONT_TEST_PACKAGES) {
    const out = join(TMP, `vitest-${name.replace(/\W/g, '_')}.json`);
    const r = run('pnpm', [
      '--filter',
      name,
      'exec',
      'vitest',
      'run',
      '--passWithNoTests',
      '--reporter=json',
      `--outputFile=${out}`,
    ]);
    let passed = 0,
      failed = 0,
      files = 0;
    if (existsSync(out)) {
      const j = JSON.parse(readFileSync(out, 'utf8'));
      passed = j.numPassedTests ?? 0;
      failed = j.numFailedTests ?? 0;
      files = (j.testResults ?? []).length;
      for (const tr of j.testResults ?? [])
        for (const a of tr.assertionResults ?? [])
          if (a.status === 'failed') failures.push(`${name} › ${a.fullName ?? a.title}`);
    } else if (r.code !== 0) {
      failures.push(`${name} › 测试运行失败：${tail(r.out, 12).replace(/\n/g, ' ⏎ ')}`);
    }
    if (r.code !== 0 && failed === 0 && existsSync(out))
      failures.push(`${name} › vitest 退出码 ${r.code}（无失败用例，检查配置或收集错误）`);
    perPackage[name] = { passed, failed, files };
  }
  return { perPackage, failures: failures.sort() };
}

function jestJson(cwd, nodeArgs, outName) {
  const out = join(TMP, outName);
  const r = run(process.execPath, [...nodeArgs, '--json', `--outputFile=${out}`], { cwd });
  if (!existsSync(out)) return { crashed: true, tail: tail(r.out, 40) };
  const j = JSON.parse(readFileSync(out, 'utf8'));
  const failures = [];
  const files = [];
  for (const tr of j.testResults ?? []) {
    const file = relative(cwd, tr.name ?? tr.testFilePath ?? '');
    files.push(file);
    if ((tr.assertionResults ?? []).length === 0 && tr.status === 'failed')
      failures.push(`${file} › 测试文件无法运行`);
    for (const a of tr.assertionResults ?? [])
      if (a.status === 'failed') failures.push(`${file} › ${a.fullName}`);
  }
  return {
    passed: j.numPassedTests ?? 0,
    failed: j.numFailedTests ?? 0,
    suites: j.numTotalTestSuites ?? 0,
    failures: failures.sort(),
    files: files.sort(),
  };
}

/**
 * 失败的测试文件单独重跑一次：重跑通过的记为“不稳定”（flaky），不算倒退但会在报告里列出。
 * 机器负载高时（例如同时在编译 Docker 镜像）个别带时限的用例会超时，单独跑能通过。
 */
function withRetry(first, rerunFiles) {
  if (first.crashed || !first.failures.length) return { ...first, flaky: [] };
  const files = [...new Set(first.failures.map((f) => f.split(' › ')[0]))];
  const second = rerunFiles(files);
  if (second.crashed) return { ...first, flaky: [] };
  const still = new Set(second.failures);
  const flaky = first.failures.filter((f) => !still.has(f));
  return {
    ...first,
    passed: first.passed + flaky.length,
    failed: Math.max(0, first.failed - flaky.length),
    failures: first.failures.filter((f) => still.has(f)),
    flaky,
  };
}

function serverUnit() {
  const types = run(
    process.execPath,
    [
      'node_modules/typescript/bin/tsc',
      '--outDir',
      join(TMP, 'server'),
      '--sourceMap',
      'false',
      '--inlineSourceMap',
    ],
    { cwd: SERVER },
  );
  if (types.code !== 0) return { crashed: true, tail: tail(types.out, 40) };
  const first = { passed: 0, failed: 0, suites: 0, failures: [], files: [] };
  const total = 4;
  for (let part = 1; part <= total; part++) {
    const shard = jestJson(
      SERVER,
      [...JEST_UNIT, `--shard=${part}/${total}`],
      `server-unit-${part}.json`,
    );
    if (shard.crashed) return shard;
    first.passed += shard.passed;
    first.failed += shard.failed;
    first.suites += shard.suites;
    first.failures.push(...shard.failures);
    first.files.push(...shard.files);
  }
  first.failures.sort();
  first.files.sort();
  return withRetry(first, (files) =>
    jestJson(SERVER, [...JEST_UNIT, ...files], 'server-unit-retry.json'),
  );
}

function serverE2e(pattern) {
  const env = existsSync(join(SERVER, '.env')) ? readFileSync(join(SERVER, '.env'), 'utf8') : '';
  // 允许本机服务。测试入口仍核对专用数据库名称和 Redis 15，连接失败按失败处理。
  if (
    !(process.env.TEST_DATABASE_URL || /^TEST_DATABASE_URL=.+/m.test(env)) ||
    !(process.env.TEST_REDIS_URL || /^TEST_REDIS_URL=.+/m.test(env))
  )
    return {
      unavailable: true,
      note: '环境变量或 server/.env 缺 TEST_DATABASE_URL 或 TEST_REDIS_URL；按 server/README.md 启动依赖后重跑',
    };
  const patterns = pattern === 'all' ? [] : pattern.split(/[\s,]+/).filter(Boolean);
  const first = jestJson(SERVER, ['scripts/e2e.cjs', ...patterns], 'server-e2e.json');
  const r = withRetry(first, (files) =>
    jestJson(SERVER, ['scripts/e2e.cjs', ...files], 'server-e2e-retry.json'),
  );
  // 模式排序后作为“这次跑了哪一组”的标识；与基线的模式不同就只比“有没有新失败”
  return { ...r, pattern: patterns.length ? [...patterns].sort().join(' ') : 'all' };
}

function hashContractFiles() {
  const map = new Map();
  const openapi = join(ROOT, 'contracts', 'openapi.json');
  if (existsSync(openapi)) {
    map.set(
      'contracts/openapi.json',
      createHash('sha256').update(readFileSync(openapi)).digest('hex'),
    );
  }
  for (const file of walk(join(ROOT, 'packages', 'api-types', 'src'), [''])) {
    const rel = relative(ROOT, file);
    map.set(rel, createHash('sha256').update(readFileSync(file)).digest('hex'));
  }
  return map;
}

function contractSync() {
  const before = hashContractFiles();
  const exp = run('pnpm', ['--dir', 'server', 'openapi:export']);
  if (exp.code !== 0) return { ok: false, tail: tail(exp.out, 30) };
  const gen = run('pnpm', ['api:types']);
  if (gen.code !== 0) return { ok: false, tail: tail(gen.out, 30) };
  const after = hashContractFiles();
  const keys = new Set([...before.keys(), ...after.keys()]);
  const drifted = [...keys].filter((k) => before.get(k) !== after.get(k)).sort();
  const diff = git([
    'status',
    '--porcelain',
    '--',
    'contracts/openapi.json',
    'packages/api-types/src',
  ]);
  return {
    ok: true,
    drifted,
    changed: diff
      .split('\n')
      .map((l) => l.slice(3).trim())
      .filter(Boolean),
  };
}

function boundaries() {
  const result = run(process.execPath, ['scripts/module-boundaries.mjs']);
  return { ok: result.code === 0, tail: result.code === 0 ? '' : tail(result.out, 40) };
}

function guards() {
  const counts = {};
  const hits = {};
  for (const g of GUARDS) {
    let n = 0;
    const where = [];
    for (const d of g.dirs) {
      for (const file of walk(join(ROOT, d), g.exts)) {
        const rel = relative(ROOT, file);
        if (g.fileFilter && !g.fileFilter(rel)) continue;
        if (g.countFiles) {
          n += 1;
          continue;
        }
        const text = readFileSync(file, 'utf8');
        const m = text.match(g.pattern);
        if (m) {
          n += m.length;
          where.push(`${rel}×${m.length}`);
        }
      }
    }
    counts[g.id] = n;
    hits[g.id] = where.slice(0, 12);
  }
  return { counts, hits };
}

// ---------------------------------------------------------------------------
// 比较

function compareAll(res, base) {
  const regressions = [];
  const improvements = [];
  const notes = [];
  const b = base?.results ?? {};
  if (!base) notes.push('还没有基线文件 scripts/gate-baseline.json，只能看结果，无法判定倒退。');

  for (const [id, r] of Object.entries(res)) {
    if (r.error) {
      regressions.push(`${id}：门禁运行出错 ${r.error.split('\n')[0]}`);
      continue;
    }
    const prev = b[id];
    switch (id) {
      case 'boundaries':
        if (!r.ok) regressions.push(`boundaries：模块边界检查失败\n${indent(r.tail)}`);
        break;
      case 'front.typecheck':
        if (!r.ok) regressions.push(`front.typecheck：类型检查失败\n${indent(r.tail)}`);
        break;
      case 'front.eslint':
      case 'server.eslint': {
        const before = prev?.errors ?? {};
        for (const [k, n] of Object.entries(r.errors))
          if (n > (before[k] ?? 0))
            regressions.push(`${id}：新增 lint 错误 ${k}（${before[k] ?? 0} → ${n}）`);
        for (const [k, n] of Object.entries(before))
          if ((r.errors[k] ?? 0) < n) improvements.push(`${id}：已修复 ${k}`);
        if (prev && r.warnings > prev.warnings)
          regressions.push(`${id}：lint 警告增加 ${prev.warnings} → ${r.warnings}`);
        else if (prev && r.warnings < prev.warnings)
          improvements.push(`${id}：lint 警告减少 ${prev.warnings} → ${r.warnings}`);
        break;
      }
      case 'front.prettier':
      case 'server.prettier': {
        const before = new Set(prev?.unformatted ?? []);
        for (const f of r.unformatted)
          if (!before.has(f))
            regressions.push(`${id}：新出现未格式化文件 ${f}（运行 prettier --write）`);
        for (const f of before)
          if (!r.unformatted.includes(f)) improvements.push(`${id}：已格式化 ${f}`);
        break;
      }
      case 'front.tests': {
        const knownFail = new Set(prev?.failures ?? []);
        for (const f of r.failures)
          if (!knownFail.has(f)) regressions.push(`front.tests：新失败 ${f}`);
        for (const [pkg, s] of Object.entries(r.perPackage)) {
          const p = prev?.perPackage?.[pkg];
          if (p && s.passed < p.passed)
            regressions.push(
              `front.tests：${pkg} 通过用例数下降 ${p.passed} → ${s.passed}（不许删测试）`,
            );
          if (p && s.files < p.files)
            regressions.push(`front.tests：${pkg} 测试文件数下降 ${p.files} → ${s.files}`);
          if (p && s.passed > p.passed)
            improvements.push(`front.tests：${pkg} 通过用例 ${p.passed} → ${s.passed}`);
        }
        break;
      }
      case 'server.unit':
      case 'server.e2e': {
        if (r.unavailable) {
          notes.push(`server.e2e：未运行——${r.note}`);
          break;
        }
        if (r.crashed) {
          regressions.push(`${id}：测试进程崩溃\n${indent(r.tail)}`);
          break;
        }
        const knownFail = new Set(prev?.failures ?? []);
        for (const f of r.failures) if (!knownFail.has(f)) regressions.push(`${id}：新失败 ${f}`);
        for (const f of r.flaky ?? [])
          notes.push(
            `${id}：不稳定用例（第一次失败、单独重跑通过）${f}——若反复出现，记到计划“发现”里`,
          );
        const ran = new Set(r.files ?? []);
        for (const f of knownFail)
          if (ran.has(f.split(' › ')[0]) && !r.failures.includes(f))
            improvements.push(`${id}：已修好 ${f}`);
        const samePattern = id === 'server.unit' || (prev && prev.pattern === r.pattern);
        if (id === 'server.e2e' && prev && !samePattern)
          notes.push(
            `server.e2e：本次模式「${r.pattern}」与基线「${prev.pattern}」不同，只检查新失败，不比较通过数`,
          );
        if (samePattern && prev && r.passed < prev.passed)
          regressions.push(`${id}：通过用例数下降 ${prev.passed} → ${r.passed}（不许删测试）`);
        if (samePattern && prev && r.passed > prev.passed)
          improvements.push(`${id}：通过用例 ${prev.passed} → ${r.passed}`);
        break;
      }
      case 'guards': {
        for (const g of GUARDS) {
          const now = r.counts[g.id];
          const was = prev?.counts?.[g.id];
          if (was === undefined) continue;
          const label = `${g.id} ${g.title}（${g.card}）`;
          if (g.mode === 'max' && now > was)
            regressions.push(
              `guards：${label} ${was} → ${now}\n${indent(r.hits[g.id].join('\n'))}`,
            );
          if (g.mode === 'min' && now < was) regressions.push(`guards：${label} ${was} → ${now}`);
          if ((g.mode === 'max' && now < was) || (g.mode === 'min' && now > was))
            improvements.push(`guards：${label} ${was} → ${now}`);
        }
        break;
      }
      case 'contract':
        if (!r.ok) regressions.push(`contract：导出或生成失败\n${indent(r.tail)}`);
        else if (r.drifted?.length)
          regressions.push(
            `contract：契约或生成类型与当前服务端代码不同步（已重新导出更新：${r.drifted.join('、')}），请核对差异后随本卡一并提交`,
          );
        else if (r.changed.length)
          notes.push(
            `contract：契约已与当前代码同步；工作区尚有未提交的契约文件：${r.changed.join('、')}（GPT 线负责随本卡提交 contracts/ 与 packages/api-types）`,
          );
        break;
      default:
        break;
    }
  }
  return { regressions, improvements, notes };
}

function printReport(rep, headSha) {
  const base = baseline ? `${baseline.meta?.date ?? '?'} @ ${baseline.meta?.head ?? '?'}` : '无';
  log(`\n门禁结果（当前 ${headSha}；基线 ${base}）`);
  for (const [id, r] of Object.entries(results)) {
    const s = r.seconds !== undefined ? `${r.seconds}s` : '';
    log(`  · ${id.padEnd(16)} ${summary(id, r)} ${s}`);
  }
  if (rep.improvements.length) {
    log('\n▲ 变好（可运行 --write-baseline 收紧基线）：');
    for (const x of rep.improvements) log('  ' + x);
  }
  if (rep.notes.length) {
    log('\n• 说明：');
    for (const x of rep.notes) log('  ' + x);
  }
  if (rep.regressions.length) {
    log('\n✖ 倒退（必须修掉才能提交）：');
    for (const x of rep.regressions) log('  ' + x);
  } else {
    log('\n✔ 没有倒退。');
  }
}

function summary(id, r) {
  if (r.error) return '运行出错';
  if (id === 'front.typecheck' || id === 'boundaries') return r.ok ? '通过' : '失败';
  if (id.endsWith('eslint')) return `错误 ${sum(Object.values(r.errors))}，警告 ${r.warnings}`;
  if (id.endsWith('prettier')) return `未格式化 ${r.unformatted.length}`;
  if (id === 'front.tests')
    return Object.entries(r.perPackage)
      .map(
        ([k, v]) =>
          `${k.replace('@xmarching/', '')} ${v.passed}✓${v.failed ? ` ${v.failed}✗` : ''}`,
      )
      .join('，');
  if (id === 'server.unit' || id === 'server.e2e')
    return r.unavailable ? '未运行' : r.crashed ? '崩溃' : `${r.passed}✓ ${r.failed}✗`;
  if (id === 'guards')
    return Object.entries(r.counts)
      .map(([k, v]) => `${k}=${v}`)
      .join(' ');
  if (id === 'contract')
    return !r.ok
      ? '失败'
      : r.drifted?.length
        ? `失步 ${r.drifted.length} 个文件`
        : `已同步（未提交 ${r.changed?.length ?? 0} 个文件）`;
  return '';
}

function writeBaseline(res, base, force) {
  const next = { meta: {}, results: { ...(base?.results ?? {}) } };
  for (const [id, r] of Object.entries(res)) {
    if (r.error || r.unavailable || r.crashed || id === 'contract') continue;
    const { seconds: _s, hits: _h, tail: _t, flaky: _f, files: _files, ...keep } = r;
    if (force || !base?.results?.[id]) {
      next.results[id] = keep;
      continue;
    }
    next.results[id] = tighten(id, base.results[id], keep);
  }
  next.meta = {
    date: new Date().toLocaleDateString('sv-SE'),
    head: git(['rev-parse', '--short', 'HEAD']),
    node: process.version,
    note: force
      ? '由 --force-baseline 写入：仅负责人可用，须在提交说明里写原因'
      : '由 --write-baseline 收紧',
  };
  writeFileSync(BASELINE_FILE, JSON.stringify(next, null, 2) + '\n');
  log(`\n已写入基线 ${relative(ROOT, BASELINE_FILE)}${force ? '（强制覆盖）' : '（只收紧）'}`);
}

function tighten(id, prev, now) {
  if (id.endsWith('eslint')) {
    const errors = {};
    for (const [k, n] of Object.entries(now.errors)) {
      if (prev.errors && !(k in prev.errors)) continue;
      errors[k] = Math.min(n, prev.errors?.[k] ?? n);
    }
    return { errors, warnings: Math.min(now.warnings, prev.warnings ?? now.warnings) };
  }
  if (id.endsWith('prettier'))
    return { unformatted: now.unformatted.filter((f) => (prev.unformatted ?? []).includes(f)) };
  if (id === 'guards') {
    const counts = {};
    for (const g of GUARDS) {
      const was = prev.counts?.[g.id];
      const cur = now.counts[g.id];
      counts[g.id] =
        was === undefined ? cur : g.mode === 'max' ? Math.min(was, cur) : Math.max(was, cur);
    }
    return { counts };
  }
  if (id === 'front.tests') {
    const perPackage = {};
    for (const [k, v] of Object.entries(now.perPackage)) {
      const p = prev.perPackage?.[k] ?? v;
      perPackage[k] = {
        passed: Math.max(p.passed, v.passed),
        failed: 0,
        files: Math.max(p.files, v.files),
      };
    }
    return { perPackage, failures: now.failures.filter((f) => (prev.failures ?? []).includes(f)) };
  }
  if (id === 'server.e2e' && prev.pattern !== now.pattern) {
    const ran = new Set(now.files ?? []);
    const failures = (prev.failures ?? []).filter(
      (f) => !ran.has(f.split(' › ')[0]) || now.failures.includes(f),
    );
    log(`  server.e2e：模式与基线不同，只从基线去掉本次跑过且已通过的已知失败`);
    return { ...prev, failed: failures.length, failures };
  }
  if (id === 'server.unit' || id === 'server.e2e') {
    const failures = now.failures.filter((f) => (prev.failures ?? []).includes(f));
    const { files: _files, ...rest } = now;
    return {
      ...rest,
      passed: Math.max(prev.passed ?? 0, now.passed),
      failed: failures.length,
      failures,
    };
  }
  return now;
}

// ---------------------------------------------------------------------------
// 工具

function parseArgs(argv) {
  const out = {
    scope: 'all',
    only: [],
    e2e: null,
    contract: false,
    writeBaseline: false,
    forceBaseline: false,
    json: false,
  };
  for (const a of argv) {
    if (a.startsWith('--scope=')) out.scope = a.slice(8);
    else if (a.startsWith('--only=')) out.only = a.slice(7).split(',').filter(Boolean);
    else if (a.startsWith('--e2e=')) out.e2e = a.slice(6);
    else if (a === '--e2e') out.e2e = 'all';
    else if (a === '--contract') out.contract = true;
    else if (a === '--write-baseline') out.writeBaseline = true;
    else if (a === '--force-baseline') out.forceBaseline = true;
    else if (a === '--json') out.json = true;
    else {
      console.error(`未知参数 ${a}`);
      process.exit(2);
    }
  }
  if (!['all', 'front', 'server'].includes(out.scope)) {
    console.error('--scope 只能是 all、front 或 server');
    process.exit(2);
  }
  return out;
}

function buildPath() {
  const parts = (process.env.PATH ?? '').split(delimiter).filter(Boolean);
  const extra = [
    dirname(process.execPath),
    join(homedir(), '.local', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ];
  for (const dir of extra.reverse()) {
    if (existsSync(dir) && !parts.includes(dir)) parts.unshift(dir);
  }
  return parts.join(delimiter);
}

function run(cmd, cmdArgs, opts = {}) {
  // Windows 的 .cmd 包装器无法直接 spawn。优先运行已安装的 pnpm 入口，
  // 将文件名和测试模式始终作为单独的 argv 传递，不拼接 shell 命令。
  if (process.platform === 'win32' && cmd === 'pnpm') {
    const paths = GATE_PATH.split(delimiter);
    const own = process.env.npm_execpath;
    const cli = [
      ...(own && /[\\/]pnpm\.[cm]?js$/i.test(own) ? [own] : []),
      ...paths.flatMap((dir) => [
        join(dir, 'node_modules/pnpm/bin/pnpm.cjs'),
        join(dir, 'node_modules/pnpm/bin/pnpm.mjs'),
        join(dir, 'node_modules/corepack/dist/pnpm.js'),
        join(dir, '../../node/node_modules/pnpm/bin/pnpm.mjs'),
      ]),
    ].find((file) => existsSync(file));
    if (cli) {
      cmd = process.execPath;
      cmdArgs = [cli, ...cmdArgs];
    }
  }
  const r = spawnSync(cmd, cmdArgs, {
    cwd: opts.cwd ?? ROOT,
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
    // 门禁只检查、不改环境：pnpm 11 默认在 exec/run 前发现依赖“过期”就自动 install，
    // 在代理的受限沙箱里这一步会装到一半，把 node_modules/.bin 弄没；这里改成只提示
    env: {
      ...process.env,
      PATH: GATE_PATH,
      FORCE_COLOR: '0',
      NO_COLOR: '1',
      CI: '1',
      pnpm_config_verify_deps_before_run: 'warn',
    },
  });
  return {
    code: r.status ?? 2,
    out: `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? String(r.error) : ''}`,
  };
}

function git(a) {
  return run('git', a).out.trimEnd();
}

function* walk(dir, exts) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) yield* walk(p, exts);
    else if (exts.some((e) => name.endsWith(e))) yield p;
  }
}

function tail(s, n) {
  return s.trim().split('\n').slice(-n).join('\n');
}

function indent(s) {
  return (s ?? '')
    .split('\n')
    .map((l) => '      ' + l)
    .join('\n');
}

function sum(xs) {
  return xs.reduce((a, b) => a + b, 0);
}

function log(s) {
  process.stderr.write(s + '\n');
}
