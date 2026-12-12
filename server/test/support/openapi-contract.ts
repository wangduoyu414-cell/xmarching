import { INestApplication } from '@nestjs/common';
import { OpenAPIObject } from '@nestjs/swagger';
import Ajv, { ValidateFunction } from 'ajv';
import addFormats from 'ajv-formats';
import request, { Response } from 'supertest';
import { document } from '../../src/bootstrap';

function jsonSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(jsonSchema);
  if (!value || typeof value !== 'object') return value;
  const input = value as Record<string, unknown>;
  const output = Object.fromEntries(
    Object.entries(input)
      .filter(([key]) => key !== 'nullable')
      .map(([key, child]) => [key, jsonSchema(child)]),
  );
  if (input.type === 'object' && input.properties && input.additionalProperties === undefined)
    output.additionalProperties = false;
  return input.nullable === true ? { anyOf: [output, { type: 'null' }] } : output;
}
export class ResponseContract {
  private readonly ajv = addFormats(new Ajv({ allErrors: true, strict: false }));
  private readonly validators = new Map<string, ValidateFunction>();
  private readonly components: unknown;
  constructor(private readonly doc: OpenAPIObject) {
    // Thousands of shared DTOs only need conversion once per OpenAPI document.
    this.components = jsonSchema(doc.components);
    this.ajv.addFormat('matching-file', {
      type: 'string',
      validate: (value: string) => value.length > 0 && value.length <= 64,
    });
  }
  assert(
    method: string,
    url: string,
    response: Pick<Response, 'status' | 'body' | 'text'> & Partial<Pick<Response, 'headers'>>,
  ) {
    const pathname = new URL(url, 'http://localhost').pathname;
    const path = Object.keys(this.doc.paths)
      .sort((a, b) => (a.match(/\{/g)?.length ?? 0) - (b.match(/\{/g)?.length ?? 0))
      .find((p) => {
        const pattern = p
          .split('/')
          .map((s) => (s.startsWith('{') ? '[^/]+' : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
          .join('/');
        return new RegExp('^' + pattern + '$').test(pathname);
      });
    if (!path) throw new Error(`Undocumented path: ${method} ${pathname}`);
    const operation = this.doc.paths[path][method as 'get'];
    const spec = operation?.responses[String(response.status)];
    if (!spec || !('description' in spec))
      throw new Error(`Undocumented status: ${method} ${path} ${response.status}`);
    if (response.status === 204) {
      if (response.text) throw new Error('204 response contains a body');
      return;
    }
    const mime = response.headers?.['content-type']?.split(';')[0];
    const media = mime ? spec.content?.[mime]?.schema : undefined;
    if (media && 'format' in media && media.format === 'binary') {
      if (!Buffer.isBuffer(response.body) || !response.body.length)
        throw new Error('Binary response must contain bytes');
      return;
    }
    const schema = spec.content?.['application/json']?.schema;
    if (!schema) throw new Error(`Missing response schema: ${method} ${path} ${response.status}`);
    const key = `${method} ${path} ${response.status}`;
    let validate = this.validators.get(key);
    if (!validate) {
      validate = this.ajv.compile({
        ...(jsonSchema(schema) as object),
        components: this.components,
      });
      this.validators.set(key, validate);
    }
    if (!validate(response.body))
      throw new Error(
        `${key} violates OpenAPI: ${this.ajv.errorsText(validate.errors)} ${(validate.errors ?? [])
          .filter((e) => e.keyword === 'additionalProperties')
          .map((e) => e.params.additionalProperty)
          .join(', ')}`,
      );
  }
}
export function contractRequest(app: INestApplication) {
  const contract = new ResponseContract(document(app));
  const agent = request(app.getHttpServer());
  return new Proxy(agent, {
    get(target, key, receiver) {
      const original = Reflect.get(target, key, receiver);
      if (typeof key === 'string' && ['get', 'post', 'put', 'patch', 'delete'].includes(key)) {
        return (url: string) =>
          original
            .call(target, url)
            .expect((response: Response) => contract.assert(key, url, response));
      }
      return original;
    },
  });
}
