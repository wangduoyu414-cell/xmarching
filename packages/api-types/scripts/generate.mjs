// 从 contracts/openapi.json 生成前端类型 src/schema.d.ts。
import { readFile, writeFile } from 'node:fs/promises';
import openapiTS, { astToString } from 'openapi-typescript';
import { format, resolveConfig } from 'prettier'; // Pinned workspace-root build tool.

const source = new URL('../../../contracts/openapi.json', import.meta.url);
const target = new URL('../src/schema.d.ts', import.meta.url);
const doc = JSON.parse(await readFile(source, 'utf8'));

// X-Requested-With 和 Origin 是传输层要求：由请求封装统一添加（浏览器自动带 Origin），
// 不让每个调用点重复传。
const TRANSPORT_HEADERS = new Set(['x-requested-with', 'origin']);

for (const item of Object.values(doc.paths)) {
  for (const op of Object.values(item)) {
    if (!op || !Array.isArray(op.parameters)) continue;
    op.parameters = op.parameters.filter(
      (p) => !(p.in === 'header' && TRANSPORT_HEADERS.has(p.name.toLowerCase())),
    );
  }
}

const banner =
  '// 由 scripts/generate.mjs 根据 contracts/openapi.json 生成，不要手改。\n' +
  '// 更新：pnpm api:types\n\n';
await writeFile(target, banner + astToString(await openapiTS(doc)));
console.log('已生成 src/schema.d.ts');
const ecosystem = await readFile(
  new URL('../../../contracts/ecosystem-catalog.json', import.meta.url),
  'utf8',
);
const ecosystemTarget = new URL('../src/ecosystem.ts', import.meta.url);
await writeFile(
  ecosystemTarget,
  await format(
    '// 由 contracts/ecosystem-catalog.json 生成。不要手改。\n' +
      'export const ecosystemCatalog = ' +
      ecosystem.trim() +
      ' as const;\n' +
      'export type EcosystemFeature = keyof typeof ecosystemCatalog.featureDefaults;\n' +
      "export type EcosystemPolicyKey = (typeof ecosystemCatalog.policies)[number]['key'];\n" +
      "export type EcosystemNotification = (typeof ecosystemCatalog.notifications)[number]['key'];\n",
    { ...(await resolveConfig(ecosystemTarget)), parser: 'typescript' },
  ),
);
