import 'reflect-metadata';
import {
  featureAvailability,
  ProviderConnection,
} from '../src/domain/ecosystem/feature-availability';
import { EcosystemFeatures, FEATURE_LABELS } from '../src/domain/ecosystem/features';
import { FEATURE_DEFAULTS, FeatureKey } from '../src/domain/ecosystem/policy.catalog';
import { ImProviders } from '../src/infra/im-provider';
import { CompanionProviders } from '../src/infra/companion-provider';
import { PaymentChannels } from '../src/domain/payments/channels';
import { Env } from '../src/config/env';
import { Db } from '../src/infra/prisma';

const allOff: ProviderConnection = { IM: false, COMPANION: false, PAYMENT: false };
const allOn: ProviderConnection = { IM: true, COMPANION: true, PAYMENT: true };

test('hard dependencies: im/companion across flag on/off x provider connected/disconnected', () => {
  for (const [key, provider] of [
    ['im', 'IM'],
    ['companion', 'COMPANION'],
  ] as const) {
    const on = { ...allOff, [provider]: true };
    expect(featureAvailability(key, true, on)).toEqual({ available: true });
    expect('missingProviders' in featureAvailability(key, true, on)).toBe(false);
    expect('unavailableReason' in featureAvailability(key, true, on)).toBe(false);
    expect(featureAvailability(key, true, allOff)).toEqual({
      available: false,
      unavailableReason: 'PROVIDER_OFF',
      missingProviders: [provider],
    });
    expect(featureAvailability(key, false, on)).toEqual({
      available: false,
      unavailableReason: 'FLAG_OFF',
    });
    // Flag off wins the reason, but missing providers are still reported for the admin warning.
    expect(featureAvailability(key, false, allOff)).toEqual({
      available: false,
      unavailableReason: 'FLAG_OFF',
      missingProviders: [provider],
    });
  }
});

test('soft dependency: market/commercial stay available without PAYMENT, only listed as missing', () => {
  for (const key of ['market', 'commercial'] as const) {
    expect(featureAvailability(key, true, allOff)).toEqual({
      available: true,
      missingProviders: ['PAYMENT'],
    });
    expect('unavailableReason' in featureAvailability(key, true, allOff)).toBe(false);
    expect(featureAvailability(key, true, allOn)).toEqual({ available: true });
    expect(featureAvailability(key, false, allOff)).toEqual({
      available: false,
      unavailableReason: 'FLAG_OFF',
      missingProviders: ['PAYMENT'],
    });
    expect(featureAvailability(key, false, allOn)).toEqual({
      available: false,
      unavailableReason: 'FLAG_OFF',
    });
  }
});

test('features without dependencies (incl. live) depend only on enabled', () => {
  for (const key of Object.keys(FEATURE_DEFAULTS) as FeatureKey[]) {
    if (['im', 'companion', 'market', 'commercial'].includes(key)) continue;
    expect(featureAvailability(key, true, allOff)).toEqual({ available: true });
    expect(featureAvailability(key, false, allOn)).toEqual({
      available: false,
      unavailableReason: 'FLAG_OFF',
    });
  }
  expect(featureAvailability('live', true, allOff)).toEqual({ available: true });
});

const fakeEnv = (values: Record<string, string>) =>
  ({ get: (key: string) => values[key] ?? '' }) as unknown as Env;

test('provider connected getters follow existing config modes', () => {
  expect(new ImProviders(fakeEnv({ IM_PROVIDER: 'OFF' })).connected).toBe(false);
  expect(new ImProviders(fakeEnv({ IM_PROVIDER: 'MOCK' })).connected).toBe(true);
  expect(new CompanionProviders(fakeEnv({ COMPANION_MODE: 'OFF' })).connected).toBe(false);
  expect(new CompanionProviders(fakeEnv({ COMPANION_MODE: 'MOCK' })).connected).toBe(true);
  const channels = (mode: string) =>
    new PaymentChannels(fakeEnv({ PAYMENT_MODE: mode }), {} as never, {} as never, {} as never)
      .connected;
  expect(channels('OFF')).toBe(false);
  expect(channels('MOCK')).toBe(true);
  expect(channels('GATEWAY')).toBe(true);
});

function makeFeatures(
  connected: ProviderConnection,
  rows: { key: string; enabled: boolean; version: number }[],
) {
  const db = {
    client: {
      featureFlag: { findMany: async () => rows },
      $transaction: async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          $executeRaw: async () => 0,
          featureFlag: {
            findUnique: async () => null,
            upsert: async () => ({
              key: 'im',
              enabled: true,
              version: 1,
              updatedBy: 'admin-1',
            }),
          },
        }),
    },
  } as unknown as Db;
  const provider = (value: boolean) => ({ connected: value }) as never;
  return new EcosystemFeatures(
    db,
    { write: async () => undefined } as never,
    { kick: async () => undefined } as never,
    { invalidate: async () => undefined } as never,
    provider(connected.IM),
    provider(connected.COMPANION),
    provider(connected.PAYMENT),
  );
}

test('list() (public + admin GET /features) matches the table and keeps original fields', async () => {
  const rows = [
    { key: 'im', enabled: true, version: 2 },
    { key: 'companion', enabled: true, version: 1 },
    { key: 'market', enabled: true, version: 3 },
    { key: 'commercial', enabled: false, version: 0 },
    { key: 'learning', enabled: true, version: 5 },
    { key: 'live', enabled: false, version: 0 },
  ];
  const list = await makeFeatures(allOff, rows).list();
  expect(list).toHaveLength(Object.keys(FEATURE_DEFAULTS).length);
  for (const item of list) {
    const row = rows.find((r) => r.key === item.key);
    expect(item).toMatchObject({
      key: item.key,
      enabled: row?.enabled ?? false,
      description: FEATURE_LABELS[item.key as FeatureKey],
      version: row?.version ?? 0,
    });
    expect({
      available: item.available,
      unavailableReason: item.unavailableReason,
      missingProviders: item.missingProviders,
    }).toEqual({
      ...featureAvailability(item.key as FeatureKey, item.enabled, allOff),
      unavailableReason: item.unavailableReason,
      missingProviders: item.missingProviders,
    });
    expect(item).toMatchObject(featureAvailability(item.key as FeatureKey, item.enabled, allOff));
  }
  expect(list.find((i) => i.key === 'im')).toEqual({
    key: 'im',
    enabled: true,
    description: '频道与聊天',
    version: 2,
    available: false,
    unavailableReason: 'PROVIDER_OFF',
    missingProviders: ['IM'],
  });
  expect(list.find((i) => i.key === 'market')).toEqual({
    key: 'market',
    enabled: true,
    description: '创作者市场',
    version: 3,
    available: true,
    missingProviders: ['PAYMENT'],
  });
  expect(list.find((i) => i.key === 'live')).toEqual({
    key: 'live',
    enabled: false,
    description: '直播',
    version: 0,
    available: false,
    unavailableReason: 'FLAG_OFF',
  });
});

test('save() (admin PUT /features/{key}) still succeeds when provider is off, and reports PROVIDER_OFF', async () => {
  const features = makeFeatures({ ...allOff, COMPANION: true, PAYMENT: true }, []);
  const result = await features.save(
    'im',
    { enabled: true, reason: '聊天开放', version: 0 },
    { adminId: 'admin-1', ip: '', ua: '' },
  );
  expect(result).toEqual({
    key: 'im',
    enabled: true,
    description: '频道与聊天',
    version: 1,
    available: false,
    unavailableReason: 'PROVIDER_OFF',
    missingProviders: ['IM'],
  });
});
