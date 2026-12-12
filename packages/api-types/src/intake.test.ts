import { describe, expect, it } from 'vitest';
import { intakeBlock, type IntakeStatus } from './intake';

const status: IntakeStatus = {
  writeEnabled: true,
  registrationEnabled: false,
  oauthEnabled: false,
  closedOrderTypes: [
    'ORDER',
    'MARKET_ORDER',
    'LEARN_ORDER',
    'MATCHING_DEAL',
    'REGISTRATION',
    'ORG_SUBSCRIPTION',
  ],
};
describe('client intake boundaries', () => {
  it('waits for confirmed availability without assuming unknown means open', () => {
    expect(intakeBlock(undefined, { kind: 'registration' })).toBe('unknown');
    expect(intakeBlock(undefined, { kind: 'order', business: 'ORDER' })).toBe('unknown');
  });
  it('leaves invited existing users writable while registration and OAuth remain closed', () => {
    expect(intakeBlock(status, { kind: 'registration' })).toBe('registration');
    expect(intakeBlock(status, { kind: 'oauth' })).toBe('oauth');
    expect(intakeBlock(status, { kind: 'write' })).toBeNull();
  });
  it.each(['LEARN_ORDER', 'REGISTRATION', 'ORG_SUBSCRIPTION'] as const)(
    'preserves free %s paths but closes paid creation',
    (business) => {
      expect(intakeBlock(status, { kind: 'order', business, amount: 0 })).toBeNull();
      expect(intakeBlock(status, { kind: 'order', business, amount: 1 })).toBe('order');
      expect(intakeBlock(status, { kind: 'order', business })).toBe('order');
    },
  );
  it.each(['ORDER', 'MARKET_ORDER', 'MATCHING_DEAL'] as const)(
    'closes new %s even with zero amount, preserves existing orders',
    (business) => {
      expect(intakeBlock(status, { kind: 'order', business, amount: 0 })).toBe('order');
      expect(intakeBlock(status, { kind: 'order', business, existing: true })).toBeNull();
    },
  );
  it('account write restrictions still apply to free or existing order mutations', () => {
    expect(
      intakeBlock(
        { ...status, writeEnabled: false },
        { kind: 'order', business: 'LEARN_ORDER', amount: 0 },
      ),
    ).toBe('write');
    expect(
      intakeBlock(
        { ...status, writeEnabled: false },
        { kind: 'order', business: 'ORDER', existing: true },
      ),
    ).toBe('write');
  });
});
