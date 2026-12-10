import type {
  OperationObject,
  ReferenceObject,
  SchemaObject,
} from '@nestjs/swagger/dist/interfaces/open-api-spec.interface';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'reflect-metadata';
import {
  ACTIVITY_EVENTS,
  NOTIFICATION_CATALOG,
  NOTIFICATION_RULES,
} from '../src/domain/ecosystem/activity.catalog';
import {
  PersonaInputDto,
  PersonaPatchDto,
  PolicySettingInputDto,
} from '../src/domain/ecosystem/identity.dto';
import { DealReviewInputDto } from '../src/domain/ecosystem/matching.dto';
import { ActivityEventInputDto } from '../src/domain/ecosystem/operations.dto';
import { FEATURE_DEFAULTS, POLICY_CATALOG } from '../src/domain/ecosystem/policy.catalog';
import { PolicyValueDto } from '../src/domain/ecosystem/shared.dto';

const read = (path: string) => readFileSync(resolve(__dirname, '../..', path), 'utf8');
const plan = read('docs/10-开发总计划-v1.md');
const manifest = JSON.parse(read('contracts/plan-10-routes.json')) as {
  operations: {
    method: string;
    path: string;
    implementation: string;
    audience: string;
    operationId: string;
  }[];
};
const openapi = JSON.parse(read('contracts/openapi.json'));

test('FR-37 public topic response references items with title and link slug', () => {
  const schemas = openapi.components.schemas;
  const deref = (schema: { $ref: string }) => schemas[schema.$ref.split('/').pop()!];
  const response = deref(
    openapi.paths['/api/v1/topics/{slug}'].get.responses['200'].content['application/json'].schema,
  );
  const topic = deref(response.properties.data.allOf[0]);
  const item = deref(topic.properties.items.items);
  for (const key of ['title', 'slug']) {
    expect(item.properties[key].type).toBe('string');
    expect(item.required).toContain(key);
  }
  // Write inputs keep server-resolved labels out of stored topic items.
  expect(schemas.TopicItemDto.properties).not.toHaveProperty('title');
  expect(schemas.TopicItemDto.properties).not.toHaveProperty('slug');
});

test('FR-34 every anonymous public GET documents the shared lang parameter', () => {
  for (const [path, item] of Object.entries(openapi.paths)) {
    const op = (item as { get?: OperationObject }).get;
    if (path.startsWith('/api/v1/') && op?.security?.length === 0)
      expect(op.parameters).toContainEqual(
        expect.objectContaining({ in: 'query', name: 'lang', required: false }),
      );
  }
});

test('every planned operation has an exact OpenAPI method, DTO and implementation status', () => {
  const routes = new Set<string>();
  for (const operation of manifest.operations) {
    const key = operation.method + ' ' + operation.path.replace(/\{[^}]+\}/g, '{}');
    expect(routes.has(key)).toBe(false);
    routes.add(key);
    const spec = openapi.paths[operation.path]?.[operation.method.toLowerCase()];
    expect(spec?.operationId).toBe(operation.operationId);
    if (operation.implementation === 'draft') {
      if (operation.method !== 'GET')
        expect(spec.parameters).toContainEqual(
          expect.objectContaining({ in: 'header', name: 'Idempotency-Key', required: true }),
        );
      expect(spec['x-implementation']).toBe('draft');
      expect(spec.responses['501'].content['application/json'].schema.$ref).toBe(
        '#/components/schemas/ErrorResponseDto',
      );
      expect(spec.responses['200']).toBeDefined();
      if (operation.audience === 'public') expect(spec.security).toEqual([]);
      if (operation.audience === 'admin') expect(spec.security).toContainEqual({ xm_admin_at: [] });
    }
  }
  const normalized = Object.keys(openapi.paths).map((path) => path.replace(/\{[^}]+\}/g, '{}'));
  expect(new Set(normalized).size).toBe(normalized.length);
  // All B9 resources must have at least one route; Chinese course-workbench label maps to courses.
  const b9 = plan.split('### B9 ')[1].split('\n---')[0];
  for (const match of b9.matchAll(/`([^`]+)`/g)) {
    const prefix = '/api/admin/v1/' + match[1];
    if (match[1].startsWith('/')) continue;
    expect(
      manifest.operations.some((op) => op.path === prefix || op.path.startsWith(prefix + '/')),
    ).toBe(true);
  }
});

test('Appendix C defaults and Appendix D events are complete without enabling new features', () => {
  const keys = [
    ...plan
      .split('## 附录 C：')[1]
      .split('## 附录 D：')[0]
      .matchAll(/`([\w.]+)`/g),
  ].map((m) => m[1]);
  expect(POLICY_CATALOG.map((p) => p.key).sort()).toEqual(
    [
      ...keys,
      'school.inviteDefaults',
      'guardian.requests',
      'learning.attendance',
      'learning.commerce',
      'community.contributions',
      'org.subscription',
      'matching.checklistReminderDays',
      'live.limits',
      'ai.usage',
      'im.operations',
      'im.channelPosting',
      'matching.payments',
      'assessment.storage',
      'market.commerce',
      'knowledge.review',
      'cloudBand.limits',
    ].sort(),
  );
  expect(new Set(keys).size).toBe(keys.length);
  expect(Object.values(FEATURE_DEFAULTS).every((enabled) => !enabled)).toBe(true);
  const events = [
    ...plan
      .split('### D1 ')[1]
      .split('### D2 ')[0]
      .matchAll(/`([a-z_]+)`/g),
  ].map((m) => m[1]);
  expect(Object.values(ACTIVITY_EVENTS).flat().sort()).toEqual(events.sort());
  expect(NOTIFICATION_CATALOG).toHaveLength(31);
  expect(NOTIFICATION_CATALOG.map((notice) => notice.key)).toEqual(
    expect.arrayContaining([
      'claim_result',
      'clinic_update',
      'verification_result',
      'learning_entitlement',
      'moderation_result',
      'checklist_due',
      'inquiry_result',
      'participation_card',
      'certificate_issued',
      'deal_payment',
    ]),
  );
  expect(POLICY_CATALOG.find((p) => p.key === 'matching.checklistReminderDays')?.adult.number).toBe(
    3,
  );
  expect(NOTIFICATION_RULES.honorQuietHours).toBe(true);
  expect(NOTIFICATION_RULES.honorCategoryUnsubscribe).toBe(true);
  expect(POLICY_CATALOG.find((p) => p.key === 'matching.commissionRate')?.adult.number).toBe(0);
  expect(POLICY_CATALOG.find((p) => p.key === 'purchase.maxPrepaidMonths')?.adult.number).toBe(3);
});

test('input DTOs reject invented identity, missing concurrency version and out-of-range ratings', async () => {
  expect(
    await validate(plainToInstance(PersonaInputDto, { persona: 'SUPER_ADMIN', primary: true })),
  ).not.toHaveLength(0);
  expect(await validate(plainToInstance(PersonaPatchDto, { primary: true }))).not.toHaveLength(0);
  expect(
    await validate(plainToInstance(PersonaPatchDto, { primary: true, version: 1 })),
  ).toHaveLength(0);
  expect(
    await validate(
      plainToInstance(DealReviewInputDto, {
        quality: 6,
        timeliness: 5,
        communication: 5,
        value: 5,
        text: 'test',
      }),
    ),
  ).not.toHaveLength(0);
  // Clients must not create server-owned events used for trust, money or the north-star metric.
  expect(
    await validate(
      plainToInstance(ActivityEventInputDto, { type: 'deal_completed', idempotencyKey: 'test' }),
    ),
  ).not.toHaveLength(0);
});

test('policy values require the correct discriminated payload, clock and unique fields', async () => {
  for (const value of [
    undefined,
    { kind: 'BOOL' },
    { kind: 'constructor' },
    { kind: '__proto__' },
    { kind: 'BOOL', choice: 'ON' },
    { kind: 'TIME_RANGE', start: '25:00', end: 'noon', timezone: 'Mars' },
    {
      kind: 'OBJECT',
      fields: [
        { key: 'x', value: 'true' },
        { key: 'x', value: 'false' },
      ],
    },
  ]) {
    expect(
      await validate(plainToInstance(PolicySettingInputDto, { value, reason: 'test', version: 0 })),
    ).not.toHaveLength(0);
  }
  for (const definition of POLICY_CATALOG)
    for (const value of [definition.minor, definition.adult]) {
      expect(await validate(plainToInstance(PolicyValueDto, value))).toHaveLength(0);
    }
  const region = openapi.components.schemas.RegionDto;
  expect(region.required).toContain('version');
});

test('article activity configuration remains distinct from client analytics events', () => {
  const doc = JSON.parse(read('contracts/openapi.json'));
  expect(doc.components.schemas.ActivityInputDto.properties).toHaveProperty('registrationMode');
  expect(doc.components.schemas.ActivityInputDto.properties).toHaveProperty('startAt');
  expect(doc.components.schemas.ActivityInputDto.properties).not.toHaveProperty('targetType');
  expect(doc.components.schemas.ActivityEventInputDto.properties.type.enum).toEqual([
    'lesson_started',
    'digest_opened',
    'notification_clicked',
  ]);
});

test('request schemas never describe typed fields as bare objects', () => {
  const visited = new Set<string>(),
    invalid: string[] = [];
  const walk = (schema: SchemaObject | ReferenceObject | undefined, path: string) => {
    if (!schema) return;
    if ('$ref' in schema) {
      const name = schema.$ref.split('/').pop()!;
      if (!visited.has(name)) {
        visited.add(name);
        walk(openapi.components.schemas[name], name);
      }
      return;
    }
    if (
      schema.type === 'object' &&
      !['properties', 'additionalProperties', '$ref', 'allOf', 'oneOf', 'anyOf'].some(
        (key) => key in schema,
      )
    )
      invalid.push(path);
    for (const [key, child] of Object.entries(schema.properties ?? {}))
      walk(child, path + '.' + key);
    if (schema.items) walk(schema.items, path + '[]');
    for (const key of ['allOf', 'oneOf', 'anyOf'] as const)
      for (const child of schema[key] ?? []) walk(child, path);
  };
  for (const path of Object.values(openapi.paths) as Record<string, OperationObject>[])
    for (const operation of Object.values(path))
      if (operation.requestBody && !('$ref' in operation.requestBody))
        for (const content of Object.values(operation.requestBody.content))
          walk(content.schema, operation.operationId ?? 'request');
  expect(invalid).toEqual([]);
});
