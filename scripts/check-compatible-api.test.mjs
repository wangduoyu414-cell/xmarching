import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareContracts } from './check-compatible-api.mjs';
import { readFileSync } from 'node:fs';
const current = JSON.parse(
  readFileSync(new URL('../contracts/openapi.json', import.meta.url), 'utf8'),
);
const article = '/api/v1/articles';
const model = 'HomeworkInputDto';
const old = {
  paths: { [article]: current.paths[article] },
  components: { schemas: { [model]: current.components.schemas[model] } },
};
test('兼容性检查保留原接口，识别必填项、字段、枚举、权限和响应变化', () => {
  const next = structuredClone(old);
  next.components.schemas[model].properties.extension = { type: 'string' };
  next.paths[article].get.parameters.push({ in: 'query', name: 'extra', required: false });
  assert.deepEqual(compareContracts(old, next), []);
  next.components.schemas[model].required.push('extension');
  next.components.schemas[model].properties.title.nullable = true;
  delete next.components.schemas[model].properties.instructions;
  next.paths[article].get.parameters.at(-1).required = true;
  next.paths[article].get.security = [{ admin: [] }];
  delete next.paths[article].get.responses['200'];
  const fields = compareContracts(old, next).join(' ');
  for (const field of ['required', 'title', 'instructions', 'extra', 'security', '200'])
    assert.ok(fields.includes(field), field);
  assert.deepEqual(compareContracts(old, { ...old, paths: {} }), ['paths/' + article]);
});
