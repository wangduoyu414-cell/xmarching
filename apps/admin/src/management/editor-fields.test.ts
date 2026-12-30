import { expect, it } from 'vitest';
import { editorSchema } from './editor-fields';
import { fieldSpec, fieldsFor } from './desk-schema';

it('展示资料只开放已核对字段，原契约的必填项仍然可编辑', () => {
  for (const resource of [
    'banners',
    'partners',
    'about-stats',
    'bases',
    'leaders',
    'experts',
    'expert-specialties',
    'courses',
    'customer-services',
    'locales',
    'currencies',
    'countries',
    'glossary-terms',
    'notification-templates',
  ]) {
    for (const method of ['post', 'patch', 'put'] as const) {
      const key = method === 'post' ? resource : resource + '/{id}';
      const schema = fieldsFor(key, method);
      if (!schema.properties) continue;
      const copy = {
        ...schema,
        properties: { ...schema.properties, internalOnly: { type: 'string' } },
      };
      const edited = fieldSpec(editorSchema(resource, copy));
      expect(Object.keys(edited.properties ?? {}).sort(), resource).toEqual(
        Object.keys(schema.properties).sort(),
      );
      expect(edited.properties).not.toHaveProperty('internalOnly');
      expect(edited.required).toEqual(schema.required);
    }
  }
});
