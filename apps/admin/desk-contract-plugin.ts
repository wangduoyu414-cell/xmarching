import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import type { DeskContract, FieldSchema } from './src/management/contract.ts';

const specFile = fileURLToPath(new URL('../../contracts/openapi.json', import.meta.url));

/** Ship field definitions for management forms without bundling the full OpenAPI document. */
export function deskContract(): Plugin {
  const id = 'virtual:desk-contract';
  return {
    name: 'admin-desk-contract',
    resolveId(source) {
      return source === id ? '\0' + id : undefined;
    },
    load(source) {
      if (source !== '\0' + id) return;
      this.addWatchFile(specFile);
      interface ApiOperation {
        parameters?: { name: string; in: string; schema?: FieldSchema }[];
        requestBody?: { content?: { 'application/json'?: { schema: FieldSchema } } };
      }
      const spec = JSON.parse(readFileSync(specFile, 'utf8')) as {
        paths: Record<string, Record<string, ApiOperation>>;
        components: { schemas: Record<string, FieldSchema> };
      };
      const data: DeskContract = { schemas: {}, operations: {} };
      function include(schema: FieldSchema | undefined) {
        if (!schema) return;
        const name = schema.$ref?.split('/').pop();
        if (name && !data.schemas[name]) {
          data.schemas[name] = spec.components.schemas[name];
          include(data.schemas[name]);
        }
        for (const child of [
          ...Object.values(schema.properties ?? {}),
          ...(schema.allOf ?? []),
          ...(schema.oneOf ?? []),
          schema.items,
          typeof schema.additionalProperties === 'object' ? schema.additionalProperties : undefined,
        ])
          include(child);
      }
      for (const [full, ops] of Object.entries(spec.paths)) {
        if (!full.startsWith('/api/admin/v1/')) continue;
        const path = full.substring('/api/admin/v1/'.length);
        data.operations[path] = {};
        for (const [method, op] of Object.entries(ops)) {
          const body = op.requestBody?.content?.['application/json']?.schema;
          const query = Object.fromEntries(
            (op.parameters ?? [])
              .filter((p) => p.in === 'query')
              .map((p) => [p.name, p.schema ?? {}]),
          );
          data.operations[path][method as keyof (typeof data.operations)[string]] = { body, query };
          include(body);
        }
      }
      for (const name of Object.keys(spec.components.schemas))
        if (name.endsWith('SettingDto') || name === 'SocialSettingItemDto')
          include({ $ref: '#/components/schemas/' + name });
      return 'export default ' + JSON.stringify(data);
    },
  };
}
