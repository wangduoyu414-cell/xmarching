// Read source imports only. This check needs no API, database, build output or generated client.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const owner = (file) => file.match(/^(?:apps\/[^/]+|packages\/[^/]+|server)(?=\/|$)/)?.[0];

function sharedPackages() {
  const packages = new Map();
  for (const dir of readdirSync(join(root, 'packages'), { withFileTypes: true })) {
    if (!dir.isDirectory() || dir.name.startsWith('.') || dir.name === 'node_modules') continue;
    const location = 'packages/' + dir.name;
    const pkg = JSON.parse(readFileSync(join(root, location, 'package.json'), 'utf8'));
    packages.set(pkg.name, { location, entries: new Set(Object.keys(pkg.exports ?? { '.': '' })) });
  }
  return packages;
}

const packages = sharedPackages();
const applications = new Set(['apps/web', 'apps/learn', 'apps/admin']);

// Rules with their own tests. Keep UI, clients and persistence outside these decisions.
const rules = new Set([
  'apps/learn/src/components/manage/manage-scope.ts',
  'apps/learn/src/components/studio/drill/drill-warnings.ts',
  'apps/admin/src/events/scheduleRecipients.ts',
  'apps/admin/src/management/results/workspace.ts',
  'server/src/domain/events/schedule-changes-policy.ts',
  'server/src/domain/results/official-ranking.ts',
  'server/src/domain/results/result-revisions.ts',
]);

export function violation(file, specifier, typeOnly = false) {
  const source = owner(file);
  if (!source) return;
  const packageName = specifier.split('/').slice(0, 2).join('/');
  const shared = packages.get(packageName);
  const target = specifier.startsWith('.')
    ? posix.join(posix.dirname(file), specifier)
    : specifier.startsWith('@/')
      ? posix.join(source, 'src', specifier.slice(2))
      : specifier;
  const destination = owner(target);
  if (/^@xmarching\/(web|learn|admin|server)(?:\/|$)/.test(specifier))
    return '应用不作为其他模块的共享包';

  if (shared) {
    const entry = '.' + specifier.slice(packageName.length);
    if (!shared.entries.has(entry)) return '使用共享包在 package.json 中声明的公开入口';
  } else if (destination && source !== destination) {
    return destination.startsWith('packages/')
      ? '通过共享包的公开入口引用，禁止直接跨目录读取源码'
      : '官网、学堂、后台和服务端通过契约协作，不能互相导入源码';
  }

  if (file.startsWith('server/src/domain/') && target.startsWith('server/src/api/'))
    return '领域模块不能反向依赖接口控制器';
  if (
    rules.has(file) &&
    !typeOnly &&
    (specifier === '@xmarching/api-types' ||
      /\/src\/(?:management\/model|lib\/teach)(?:\.[tj]s)?$/.test(target) ||
      /^(?:react|react-dom|next|antd|@tanstack\/react-query|@nestjs\/core)(?:\/|$)/.test(
        specifier,
      ) ||
      /\/src\/(?:infra|api|app)(?:\/|$)|\/src\/lib\/client(?:\.|$)/.test(target) ||
      (destination && (target.endsWith('.tsx') || existsSync(join(root, target + '.tsx')))) ||
      /\/domain\/(?:results\/(?:rankings|results)|events\/schedule-changes)(?:\.[tj]s)?$/.test(
        target,
      ))
  )
    return '规则模块不能反向引用页面、请求客户端、持久层或调用它的业务服务';
}

// Pure rules may depend on shared shapes without loading their modules at runtime.
function typeOnlyImports(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
  const positions = new Set();
  for (const node of source.statements) {
    if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) continue;
    const clause = ts.isImportDeclaration(node) ? node.importClause : node;
    if (!node.moduleSpecifier || !clause) continue;
    const named = ts.isImportDeclaration(node)
      ? node.importClause?.namedBindings
      : node.exportClause;
    if (
      clause.isTypeOnly ||
      (!node.importClause?.name &&
        named?.elements?.length &&
        named.elements.every((entry) => entry.isTypeOnly))
    ) {
      positions.add(node.moduleSpecifier.getStart(source));
    }
  }
  return positions;
}

const ownedWrites = new Map([
  [
    'server/src/domain/registrations/transitions.ts',
    new Set(['team', 'seasonChecklist', 'seasonChecklistItem']),
  ],
  [
    'server/src/domain/payments/payments.ts',
    new Set(['order', 'orderItem', 'product', 'registration']),
  ],
  [
    'server/src/domain/content/news-grants.ts',
    new Set(['article', 'articleVersion', 'file', 'admin', 'adminSession']),
  ],
  ['server/src/domain/content/news-revisions.ts', new Set(['article', 'articleVersion', 'file'])],
  [
    'server/src/domain/auth/account-deletion.ts',
    new Set([
      'groupSeat',
      'groupActivation',
      'entitlement',
      'camp',
      'campEnrollment',
      'homework',
      'homeworkSubmission',
      'liveSession',
      'liveAttendance',
      'liveMessage',
      'cloudBandMix',
      'cloudBandTrack',
      'orgMember',
      'teamMember',
      'person',
      'resultsInquiry',
      'file',
    ]),
  ],
]);
const mutations = new Set([
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'delete',
  'deleteMany',
  'upsert',
]);
function inspectWrites(file, text, problems) {
  const models = ownedWrites.get(file);
  if (!models) return;
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const { name, expression } = node.expression;
      if (
        mutations.has(name.text) &&
        ts.isPropertyAccessExpression(expression) &&
        models.has(expression.name.text)
      ) {
        const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
        problems.push(
          `${file}:${line} → ${expression.name.text}.${name.text} 请通过所属模块的事务入口写入`,
        );
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
}

export function inspect(file, text) {
  const typeOnly = rules.has(file) ? typeOnlyImports(file, text) : null;
  const problems = [];
  inspectWrites(file, text, problems);
  for (const ref of ts.preProcessFile(text, true, true).importedFiles) {
    const reason = violation(file, ref.fileName, typeOnly?.has(ref.pos));
    if (reason) {
      const line = text.slice(0, ref.pos).split('\n').length;
      problems.push(`${file}:${line} → ${ref.fileName}  ${reason}`);
    }
  }
  return problems;
}

function check() {
  const pending = [
    ...applications,
    'server',
    ...Array.from(packages.values(), (p) => p.location),
  ].map((dir) => dir + '/src');
  const missing = new Set([...rules, ...ownedWrites.keys()]);
  const failures = [];
  let count = 0;
  for (const dir of pending) {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      const name = dir + '/' + entry.name;
      if (entry.isDirectory() && name !== 'server/src/generated') pending.push(name);
      if (!entry.isFile() || !/\.[cm]?[jt]sx?$/.test(name) || name.endsWith('.d.ts')) continue;
      missing.delete(name);
      failures.push(...inspect(name, readFileSync(join(root, name), 'utf8')));
      count++;
    }
  }
  for (const name of missing) failures.push('规则文件已迁移，请同步入口及边界检查 ' + name);
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(
      `模块边界通过，检查 ${count} 个源文件、${packages.size} 个共享包和 ${rules.size} 个规则入口`,
    );
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) check();
