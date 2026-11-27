import type { paths } from '@xmarching/api-types';

export interface FieldSchema {
  $ref?: string;
  allOf?: FieldSchema[];
  oneOf?: FieldSchema[];
  type?: string;
  format?: string;
  enum?: (string | number)[];
  properties?: Record<string, FieldSchema>;
  additionalProperties?: FieldSchema | boolean;
  items?: FieldSchema;
  required?: string[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  default?: unknown;
  nullable?: boolean;
}
export type AdminPath = Extract<keyof paths, `/api/admin/v1/${string}`>;
export interface Operation {
  body?: FieldSchema;
  query: Record<string, FieldSchema>;
}
export interface DeskContract {
  schemas: Record<string, FieldSchema>;
  operations: Record<
    string,
    Partial<Record<'get' | 'post' | 'patch' | 'put' | 'delete', Operation>>
  >;
}
