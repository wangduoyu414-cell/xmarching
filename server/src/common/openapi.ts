import { applyDecorators, Type } from '@nestjs/common';
import {
  ApiExtraModels,
  ApiProperty,
  ApiResponse,
  getSchemaPath,
  OpenAPIObject,
} from '@nestjs/swagger';
import { ErrorResponseDto, PageMetaDto } from './response.dto';

// Only transport wrappers are shared here. Business fields live in domain response DTOs.
const models = new Map<string, Type<unknown>>();
export function ApiDataResponse(
  type: Type<unknown> | Type<unknown>[],
  options: { status?: number; array?: boolean; page?: boolean; nullable?: boolean } = {},
) {
  const types = Array.isArray(type) ? type : [type];
  const name =
    types.map((t) => t.name).join('Or') +
    (options.page ? 'Page' : options.array ? 'List' : '') +
    (options.nullable ? 'Nullable' : '') +
    'Response';
  let envelope = models.get(name);
  if (!envelope) {
    let dataType = types[0];
    if (options.page) {
      class Page extends PageMetaDto {
        @ApiProperty({ type: types[0], isArray: true }) items!: unknown[];
      }
      Object.defineProperty(Page, 'name', { value: types[0].name + 'PageDto' });
      dataType = Page;
    }
    class Envelope {
      @ApiProperty(
        types.length > 1
          ? { oneOf: types.map((t) => ({ $ref: getSchemaPath(t) })) }
          : {
              type: dataType,
              isArray: options.array ?? false,
              nullable: options.nullable ?? false,
            },
      )
      data!: unknown;
    }
    Object.defineProperty(Envelope, 'name', { value: name });
    envelope = Envelope;
    models.set(name, envelope);
  }
  return applyDecorators(
    ApiExtraModels(...types),
    ApiResponse({ status: options.status ?? 200, type: envelope }),
  );
}
export const ApiEmptyResponse = () => ApiResponse({ status: 204, description: 'No content' });
export function documentTransport(doc: OpenAPIObject) {
  doc.security = [{ xm_at: [] }, { bearer: [] }];
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
      const operation = item[method];
      if (!operation) continue;
      if (operation.security?.some((requirement) => Object.keys(requirement).length === 0))
        operation.security = [];
      if (
        method === 'get' &&
        path.startsWith('/api/v1/') &&
        operation.security?.length === 0 &&
        !operation.parameters?.some((p) => 'name' in p && p.in === 'query' && p.name === 'lang')
      )
        operation.parameters = [
          ...(operation.parameters ?? []),
          {
            in: 'query',
            name: 'lang',
            required: false,
            description: '请求语言；无多语言内容时忽略，多语言字段沿用站点回退规则。',
            schema: { type: 'string', maxLength: 35 },
          },
        ];
      for (const status of [400, 401, 403, 404, 409, 422, 429, 500, 503]) {
        operation.responses[status] ??= {
          description: 'Standard error envelope',
          content: { 'application/json': { schema: { $ref: getSchemaPath(ErrorResponseDto) } } },
        };
      }
      if (
        method !== 'get' &&
        !(operation as unknown as Record<string, unknown>)['x-provider-callback']
      )
        operation.parameters = [
          ...(operation.parameters ?? []),
          {
            in: 'header',
            name: 'X-Requested-With',
            required: true,
            schema: {
              type: 'string',
              enum: [path.startsWith('/api/admin/') ? 'xmarching-admin' : 'xmarching-web'],
            },
          },
          {
            in: 'header',
            name: 'Origin',
            required: false,
            description:
              'Required for Cookie requests; Referer is accepted. Bearer requests are exempt.',
            schema: { type: 'string' },
          },
        ];
    }
  }
  return doc;
}
