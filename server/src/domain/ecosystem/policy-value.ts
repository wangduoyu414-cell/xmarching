import { registerDecorator, ValidationArguments } from 'class-validator';
import { OpenAPIObject, SchemaObject } from '@nestjs/swagger';

const payloads: Record<string, string[]> = {
  BOOL: ['boolean'],
  ENUM: ['choice'],
  NUMBER: ['number'],
  DURATION: ['number'],
  TIME_RANGE: ['start', 'end', 'timezone'],
  OBJECT: ['fields'],
};
export function validPolicyValue(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  const fields =
    typeof v.kind === 'string' && Object.hasOwn(payloads, v.kind) ? payloads[v.kind] : undefined;
  if (
    !fields ||
    fields.some((key) => v[key] === undefined) ||
    Object.keys(v).some((key) => v[key] !== undefined && !['kind', ...fields].includes(key))
  )
    return false;
  if (v.kind === 'BOOL') return typeof v.boolean === 'boolean';
  if (v.kind === 'ENUM')
    return typeof v.choice === 'string' && v.choice.length > 0 && v.choice.length <= 200;
  if (v.kind === 'NUMBER' || v.kind === 'DURATION')
    return typeof v.number === 'number' && Number.isFinite(v.number) && v.number >= 0;
  if (v.kind === 'TIME_RANGE') {
    if (
      ![v.start, v.end].every(
        (time) => typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time),
      ) ||
      typeof v.timezone !== 'string'
    )
      return false;
    try {
      new Intl.DateTimeFormat('en', { timeZone: v.timezone });
      return true;
    } catch {
      return false;
    }
  }
  if (!Array.isArray(v.fields) || !v.fields.length || v.fields.length > 200) return false;
  const keys = new Set<string>();
  for (const item of v.fields) {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof item.key !== 'string' ||
      !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(item.key) ||
      typeof item.value !== 'string' ||
      item.value.length > 200 ||
      keys.has(item.key)
    )
      return false;
    keys.add(item.key);
  }
  return true;
}
export function PolicyValueShape(): PropertyDecorator {
  return (target, property) =>
    registerDecorator({
      name: 'policyValueShape',
      target: target.constructor,
      propertyName: String(property),
      validator: {
        validate(_value: unknown, args: ValidationArguments) {
          return validPolicyValue(args.object);
        },
        defaultMessage() {
          return 'Policy kind must have exactly its required payload, with valid time and unique object fields';
        },
      },
    });
}

/** Swagger cannot infer a discriminated value envelope from decorated optional properties. */
export function documentPolicyValues(doc: OpenAPIObject): OpenAPIObject {
  const schema = doc.components?.schemas?.PolicyValueDto;
  if (!schema || '$ref' in schema) return doc;
  schema.oneOf = Object.entries(payloads).map(([kind, fields]): SchemaObject => ({
    type: 'object',
    additionalProperties: false,
    required: ['kind', ...fields],
    properties: {
      kind: { type: 'string', enum: [kind] },
      ...Object.fromEntries(fields.map((key) => [key, schema.properties![key]])),
      ...(kind === 'TIME_RANGE' ? { windows: schema.properties!.windows } : {}),
    },
  }));
  return doc;
}
