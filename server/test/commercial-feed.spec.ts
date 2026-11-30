import { commercialReduced } from '../src/domain/ecosystem/commercial-feed';
test('low usefulness and frequent hides reduce only sufficiently observed content', () => {
  expect(commercialReduced(19, 10, 0)).toBe(false);
  expect(commercialReduced(20, 4, 0)).toBe(true);
  expect(commercialReduced(20, 4, 1)).toBe(false);
});
