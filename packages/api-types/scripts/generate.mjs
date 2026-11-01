// 从 contracts/openapi.json 生成前端类型 src/schema.d.ts。
// 生成前先做两处处理，处理规则写在下面，契约修好后删掉对应规则。
import { readFile, writeFile } from 'node:fs/promises';
import openapiTS, { astToString } from 'openapi-typescript';

const source = new URL('../../../contracts/openapi.json', import.meta.url);
const target = new URL('../src/schema.d.ts', import.meta.url);
const doc = JSON.parse(await readFile(source, 'utf8'));

// 1. X-Requested-With 和 Origin 是传输层要求：由请求封装统一添加（浏览器自动带 Origin），
//    不让每个调用点重复传。
const TRANSPORT_HEADERS = new Set(['x-requested-with', 'origin']);
// 2. page、pageSize、deleted 被误标成空对象时，按 03 文档改回整数和布尔值。
//    P0 的接口已修好（frontend-requests.md FR-3），目前只剩 /membership-levels 的 deleted（FR-5）。
const QUERY_FIXES = {
  page: { type: 'integer', minimum: 1, default: 1 },
  pageSize: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
  deleted: { type: 'boolean' },
};

for (const item of Object.values(doc.paths)) {
  for (const op of Object.values(item)) {
    if (!op || !Array.isArray(op.parameters)) continue;
    op.parameters = op.parameters
      .filter((p) => !(p.in === 'header' && TRANSPORT_HEADERS.has(p.name.toLowerCase())))
      .map((p) => {
        const isObjectRef = JSON.stringify(p.schema ?? {}).includes('#/components/schemas/Object');
        return p.in === 'query' && isObjectRef && QUERY_FIXES[p.name]
          ? { ...p, schema: QUERY_FIXES[p.name] }
          : p;
      });
  }
}

const banner =
  '// 由 scripts/generate.mjs 根据 contracts/openapi.json 生成，不要手改。\n' +
  '// 更新：pnpm api:types\n\n';
await writeFile(target, banner + astToString(await openapiTS(doc)));
console.log('已生成 src/schema.d.ts');
