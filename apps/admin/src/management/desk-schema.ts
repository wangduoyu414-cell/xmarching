import contract from 'virtual:desk-contract';
import type { FieldSchema } from './contract';

export type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';
export const fieldSpec = (schema: FieldSchema): FieldSchema => {
  const ref = schema.$ref ?? schema.allOf?.[0]?.$ref;
  return ref ? { ...contract.schemas[ref.split('/').pop()!], ...schema } : schema;
};
export const fieldsFor = (path: string, method: Method) =>
  fieldSpec(contract.operations[path]?.[method]?.body ?? {});
export const queryFor = (path: string) => contract.operations[path]?.get?.query ?? {};
export const supports = (path: string, method: Method) => !!contract.operations[path]?.[method];
