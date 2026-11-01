import { OpenAPIObject } from '@nestjs/swagger';
import type { SchemaObject } from '@nestjs/swagger/dist/interfaces/open-api-spec.interface';
import { ERROR_STATUS } from './errors/codes';
const str: SchemaObject = { type: 'string' },
  bool: SchemaObject = { type: 'boolean' },
  integer: SchemaObject = { type: 'integer' };
const object = (
  properties: Record<string, SchemaObject>,
  required = Object.keys(properties),
): SchemaObject => ({ type: 'object', properties, required });
const array = (items: SchemaObject): SchemaObject => ({ type: 'array', items });
const ref = (name: string): SchemaObject =>
  ({ $ref: `#/components/schemas/${name}` }) as SchemaObject;
const nullable = (schema: SchemaObject) => ({ ...schema, nullable: true });
export function describeP0(doc: OpenAPIObject) {
  const schemas = doc.components!.schemas!;
  doc.components!.securitySchemes!.xm_admin_rt = {
    type: 'apiKey',
    in: 'cookie',
    name: 'xm_admin_rt',
  };
  doc.components!.securitySchemes!.xm_rt = { type: 'apiKey', in: 'cookie', name: 'xm_rt' };
  schemas.ErrorResponse = object({
    error: object(
      { code: { type: 'string', enum: Object.keys(ERROR_STATUS) }, message: str, details: {} },
      ['code', 'message'],
    ),
    requestId: str,
  });
  schemas.AdminMe = object({
    id: str,
    username: str,
    displayName: str,
    roles: array(object({ code: str, name: str })),
    permissions: array(str),
    totpEnabled: bool,
    mustChangePassword: bool,
  });
  schemas.Role = object({
    id: str,
    code: str,
    name: str,
    description: nullable(str),
    permissions: array(str),
    builtIn: bool,
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  });
  const admin = object({
    id: str,
    username: str,
    displayName: str,
    email: nullable(str),
    phone: nullable(str),
    status: { type: 'string', enum: ['ACTIVE', 'DISABLED'] },
    totpEnabled: bool,
    mustChangePassword: bool,
    failedLoginCount: integer,
    lockedUntil: nullable({ type: 'string', format: 'date-time' }),
    lastLoginAt: nullable({ type: 'string', format: 'date-time' }),
    lastLoginIp: nullable(str),
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  });
  schemas.AdminListItem = admin;
  schemas.AdminDetail = object({
    ...admin.properties,
    roles: array(object({ id: str, code: str, name: str })),
  });
  schemas.Health = object(
    Object.fromEntries(
      ['status', 'db', 'redis', 'search', 'storage'].map((k) => [
        k,
        { type: 'string', enum: ['ok', 'error'] },
      ]),
    ),
  );
  schemas.SiteP0 = object({
    name: str,
    defaultLocale: str,
    locales: array(
      object({
        code: str,
        nativeName: str,
        englishName: str,
        direction: { type: 'string', enum: ['LTR', 'RTL'] },
        defaultCurrency: str,
      }),
    ),
    currencies: array(object({ code: str, symbol: str, name: str, exponent: integer })),
    features: { type: 'object', additionalProperties: { type: 'boolean' } },
    shop: object({
      orderMode: { type: 'string', enum: ['CONTACT_ONLY', 'OFFLINE_CONFIRM', 'ONLINE_PAYMENT'] },
    }),
  });
  schemas.AuditLog = object({
    id: str,
    adminId: nullable(str),
    action: str,
    resourceType: str,
    resourceId: nullable(str),
    before: { nullable: true },
    after: { nullable: true },
    reason: nullable(str),
    ip: str,
    ua: str,
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  });
  const paginated = (name: string) =>
    object({ items: array(ref(name)), total: integer, page: integer, pageSize: integer });
  for (const [path, item] of Object.entries(doc.paths))
    for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
      const operation = item[method];
      if (!operation) continue;
      if (
        [
          '/api/v1/health',
          '/api/v1/site',
          '/api/admin/v1/auth/login',
          '/api/admin/v1/auth/login/mfa',
        ].includes(path)
      )
        operation.security = [];
      else if (path.endsWith('/auth/refresh'))
        operation.security = [{ [path.startsWith('/api/admin/') ? 'xm_admin_rt' : 'xm_rt']: [] }];
      else
        operation.security = [
          { [path.startsWith('/api/admin/') ? 'xm_admin_at' : 'xm_at']: [] },
          { bearer: [] },
        ];
      let data: SchemaObject | undefined;
      if (path === '/api/v1/health') data = ref('Health');
      else if (path === '/api/v1/site') data = ref('SiteP0');
      else if (path.endsWith('/auth/me')) data = ref('AdminMe');
      else if (path.endsWith('/auth/login'))
        data = {
          oneOf: [
            object({ admin: ref('AdminMe') }),
            object({ mfaRequired: { type: 'boolean', enum: [true] }, mfaTicket: str }),
          ],
        };
      else if (path.endsWith('/auth/login/mfa')) data = object({ admin: ref('AdminMe') });
      else if (path.endsWith('/auth/refresh'))
        data = object({ ok: { type: 'boolean', enum: [true] } });
      else if (path.endsWith('/auth/2fa/setup')) data = object({ secret: str, otpauthUrl: str });
      else if (path.endsWith('/reset-password')) data = object({ temporaryPassword: str });
      else if (path.endsWith('/audit-logs')) data = paginated('AuditLog');
      else if (path.includes('/roles'))
        data = path.endsWith('/roles') && method === 'get' ? paginated('Role') : ref('Role');
      else if (path.includes('/admins'))
        data =
          path.endsWith('/admins') && method === 'get'
            ? paginated('AdminListItem')
            : ref('AdminDetail');
      for (const [status, response] of Object.entries(operation.responses)) {
        if (status === '204') continue;
        if (data && response && 'description' in response)
          operation.responses[status] = {
            description: response.description || 'Success',
            content: { 'application/json': { schema: object({ data }) } },
          };
      }
      for (const status of [400, 401, 403, 404, 409, 422, 429, 500, 503])
        operation.responses[status] = {
          description: 'Standard error envelope',
          content: { 'application/json': { schema: ref('ErrorResponse') } },
        };
      if (path === '/api/v1/health')
        operation.responses['503'] = {
          description: 'One or more dependencies unavailable',
          content: { 'application/json': { schema: object({ data: ref('Health') }) } },
        };
      if (!['get'].includes(method))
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
              'Required for cookie authentication (Referer is accepted as fallback). Bearer requests are exempt.',
            schema: str,
          },
        ];
    }
  return doc;
}
