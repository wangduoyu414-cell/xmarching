import { BizException } from '../../common/errors/biz.exception';
export interface ProductSpec {
  code: string;
  name: Record<string, string>;
  values: { code: string; name: Record<string, string> }[];
}
export function specKey(specs: ProductSpec[], input: Record<string, string>) {
  const entries = Object.entries(input).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (
    entries.length !== specs.length ||
    entries.some(
      ([code, value]) =>
        !specs.some((s) => s.code === code && s.values.some((v) => v.code === value)),
    )
  )
    throw new BizException('VALIDATION_FAILED', 400, [
      {
        field: 'specValues',
        message: 'Select exactly one defined value per specification dimension',
      },
    ]);
  return entries.map(([key, value]) => key + '=' + value).join('|');
}
