import { demoEnabled } from '../prisma/seed/demo';
import { demoId } from '../prisma/seed/demo-assets';
describe('Demo seed boundary', () => {
  test('requires an explicit flag and an explicit nonproduction environment', () => {
    expect(demoEnabled({ NODE_ENV: 'development' })).toBe(false);
    expect(demoEnabled({ NODE_ENV: 'test', SEED_DEMO: 'true' })).toBe(true);
    expect(() => demoEnabled({ NODE_ENV: 'production', SEED_DEMO: 'true' })).toThrow('restricted');
    expect(() => demoEnabled({ SEED_DEMO: 'true' })).toThrow('restricted');
  });
  test('uses stable valid ULIDs without colliding across entity labels', () => {
    expect(demoId('user:approved')).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
    expect(demoId('user:approved')).toBe(demoId('user:approved'));
    expect(demoId('user:approved')).not.toBe(demoId('membership:approved'));
  });
});
