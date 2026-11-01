import { specKey } from '../src/domain/products/specs';
const specs = [
  { code: 'size', name: { en: 'Size' }, values: [{ code: 'S', name: { en: 'Small' } }] },
  { code: 'color', name: { en: 'Color' }, values: [{ code: 'red', name: { en: 'Red' } }] },
];
describe('Product combination integrity', () => {
  it('builds a stable key independently of object key order', () => {
    expect(specKey(specs, { size: 'S', color: 'red' })).toBe('color=red|size=S');
    expect(specKey(specs, { color: 'red', size: 'S' })).toBe('color=red|size=S');
  });
  it('requires all dimensions with only defined values', () => {
    for (const values of [
      { size: 'S' },
      { size: 'S', color: 'blue' },
      { size: 'S', color: 'red', other: 'x' },
    ])
      expect(() => specKey(specs, values as Record<string, string>)).toThrow();
  });
  it('supports one SKU without specifications', () => {
    expect(specKey([], {})).toBe('');
    expect(() => specKey([], { size: 'S' })).toThrow();
  });
});
