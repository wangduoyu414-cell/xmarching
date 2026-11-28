import { serviceLink, validateServiceLink } from '../src/domain/content/customer-service-links';
describe('customer service scene links', () => {
  const link = 'https://work.weixin.qq.com/kfid/example?enc_scene=a%2Bb';
  test('preserves provider query bytes and encodes only explicit public context', () => {
    expect(serviceLink(link, '{scene}:{targetId}', 'SHOP', '01M8H000000000000000000000')).toBe(
      link + '&scene_param=SHOP%3A01M8H000000000000000000000',
    );
    expect(serviceLink(null, null, 'SHOP')).toBeNull();
    expect(serviceLink(link, '{targetId}', 'SHOP')).toBe(link);
  });
  test('rejects unsafe links, legacy scene parameters and oversized encoded templates', () => {
    expect(() => validateServiceLink(link, 'a'.repeat(128))).not.toThrow();
    for (const template of ['a'.repeat(129), '中'.repeat(15), '{phone}', '{broken'])
      expect(() => validateServiceLink(link, template)).toThrow();
    for (const url of [
      'javascript:alert(1)',
      'https://work.weixin.qq.com.evil.test/kfid/a',
      'https://work.weixin.qq.com/kfid/a?encScene=legacy',
      link + '&scene_param=old',
    ])
      expect(() => validateServiceLink(url, '{targetId}')).toThrow();
  });
});
