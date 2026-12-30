import { BizException } from '../../common/errors/biz.exception';
import { RfqAnswerDto, RfqFieldDto } from './matching.dto';
function invalid(field?: string): never {
  throw new BizException('VALIDATION_FAILED', 400, { field });
}
export function rfqTemplate(fields: RfqFieldDto[], requiredAttachments: string[]) {
  const keys = new Set<string>();
  if (!fields.length || fields.length > 200) invalid('fields');
  for (const f of fields) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(f.key) || keys.has(f.key) || !f.label.trim())
      invalid(f.key);
    keys.add(f.key);
    if (['SINGLE_SELECT', 'MULTI_SELECT'].includes(f.type)) {
      const options = f.options ?? [];
      if (
        !options.length ||
        new Set(options.map((o) => o.value)).size !== options.length ||
        options.some((o) => !o.value.trim() || !o.label.trim())
      )
        invalid(f.key);
    } else if (f.options?.length) invalid(f.key);
  }
  if (
    new Set(requiredAttachments).size !== requiredAttachments.length ||
    requiredAttachments.some((k) => !fields.some((f) => f.key === k && f.type === 'FILE'))
  )
    invalid('requiredAttachments');
}
export function rfqAnswers(
  fields: RfqFieldDto[],
  requiredAttachments: string[],
  input: RfqAnswerDto[],
) {
  const all = new Map(fields.map((f) => [f.key, f]));
  if (new Set(input.map((a) => a.key)).size !== input.length) invalid('fields');
  for (const a of input) {
    const f = all.get(a.key);
    if (!f) invalid(a.key);
    const properties = {
      TEXT: ['text'],
      NUMBER: ['number'],
      SINGLE_SELECT: ['choices'],
      MULTI_SELECT: ['choices'],
      DATE: ['date'],
      FILE: ['fileIds'],
      DIMENSIONS: ['width', 'height', 'depth'],
    }[f.type];
    if (
      Object.keys(a).some(
        (k) => k !== 'key' && a[k as keyof RfqAnswerDto] !== undefined && !properties.includes(k),
      )
    )
      invalid(a.key);
    if (
      f.type === 'TEXT' &&
      (typeof a.text !== 'string' || !a.text.trim() || a.text.length > 20000)
    )
      invalid(a.key);
    if (
      f.type === 'NUMBER' &&
      (typeof a.number !== 'number' || !Number.isFinite(a.number) || a.number < 0)
    )
      invalid(a.key);
    if (
      f.type === 'DATE' &&
      (!a.date ||
        !/^\d{4}-\d{2}-\d{2}$/.test(a.date) ||
        !Number.isFinite(+new Date(a.date)) ||
        new Date(a.date).toISOString().slice(0, 10) !== a.date)
    )
      invalid(a.key);
    if (f.type === 'FILE' && (!a.fileIds?.length || new Set(a.fileIds).size !== a.fileIds.length))
      invalid(a.key);
    if (
      ['SINGLE_SELECT', 'MULTI_SELECT'].includes(f.type) &&
      (!a.choices?.length ||
        (f.type === 'SINGLE_SELECT' && a.choices.length !== 1) ||
        new Set(a.choices).size !== a.choices.length ||
        a.choices.some((v) => !f.options?.some((o) => o.value === v)))
    )
      invalid(a.key);
    if (
      f.type === 'DIMENSIONS' &&
      (!Number.isFinite(a.width) ||
        !Number.isFinite(a.height) ||
        !(a.width! > 0) ||
        !(a.height! > 0) ||
        (a.depth !== undefined && (!Number.isFinite(a.depth) || !(a.depth > 0))))
    )
      invalid(a.key);
  }
  for (const f of fields)
    if ((f.required || requiredAttachments.includes(f.key)) && !input.some((a) => a.key === f.key))
      invalid(f.key);
  return input;
}
export function storedAnswers(fields: unknown): RfqAnswerDto[] {
  if (Array.isArray(fields)) return fields as RfqAnswerDto[];
  if (!fields || typeof fields !== 'object') return [];
  const legacy = fields as Record<string, unknown>;
  return ['title', 'description'].flatMap((key) => {
    const text = legacy[key];
    return typeof text === 'string' && text.trim() ? [{ key, text }] : [];
  });
}
export const requestFileIds = (r: { attachments: unknown; fields: unknown }) => [
  ...new Set([
    ...(r.attachments as string[]),
    ...storedAnswers(r.fields).flatMap((f) => f.fileIds ?? []),
  ]),
];
export const terminalRequest = (status: string) =>
  ['AWARDED', 'COMPLETED', 'CANCELLED', 'EXPIRED'].includes(status);
