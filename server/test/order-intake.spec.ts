import { requireOrderIntake } from '../src/domain/orders/intake';
import { MarketOrders } from '../src/domain/ecosystem/market-orders';
import { Orders } from '../src/domain/orders/orders';

test('intake closes only explicitly selected businesses', () => {
  expect(() => requireOrderIntake(' ORDER, MARKET_ORDER ', 'ORDER')).toThrow('FEATURE_DISABLED');
  expect(() => requireOrderIntake('ORDER', 'MARKET_ORDER')).not.toThrow();
  expect(() => requireOrderIntake('', 'ORDER')).not.toThrow();
});

test('closed shop intake rejects before verification, stock or order writes', async () => {
  const quotes = { config: jest.fn() };
  const service = new Orders(
    ...([
      {},
      quotes,
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      { get: () => 'ORDER' },
    ] as unknown as ConstructorParameters<typeof Orders>),
  );
  await expect(service.create({} as never, {} as never, 'en')).rejects.toMatchObject({
    details: { reason: 'ORDER_INTAKE_CLOSED', businessType: 'ORDER' },
  });
  expect(quotes.config).not.toHaveBeenCalled();
});

test('market intake blocks a new license but keeps existing orders and valid buyer downloads', async () => {
  const license = {
    id: 'license',
    buyerUserId: 'buyer',
    teamId: 'team',
    seasonId: 'season',
    status: 'PAID',
    itemId: 'item',
    title: 'Music',
    amount: 0,
    currency: 'CNY',
  };
  const create = jest.fn();
  const transaction = { marketLicense: { findFirst: jest.fn().mockResolvedValue(null), create } };
  const access = {
    run: (_p: unknown, _w: unknown, fn: (tx: unknown) => unknown) => fn(transaction),
    buyer: jest.fn(),
    profile: async () => ({ status: 'ACTIVE' }),
  };
  const service = new MarketOrders(
    access as never,
    {} as never,
    { get: (key: string) => (key === 'ORDER_INTAKE_CLOSED' ? 'MARKET_ORDER' : 'MOCK') } as never,
    { register: jest.fn() } as never,
    {} as never,
  );
  jest.spyOn(service, 'quote').mockResolvedValue({
    item: { version: 1, price: 0, currency: 'CNY' },
    buyer: { guardianRequired: false },
  } as never);
  const principal = { typ: 'user', id: 'buyer' } as never;
  const purchase = () =>
    service.purchase(
      principal,
      'item',
      { teamId: 'team', seasonId: 'season' } as never,
      {} as never,
    );
  await expect(purchase()).rejects.toMatchObject({ details: { reason: 'ORDER_INTAKE_CLOSED' } });
  expect(create).not.toHaveBeenCalled();
  transaction.marketLicense.findFirst.mockResolvedValue(license as never);
  await expect(purchase()).resolves.toMatchObject({ id: 'license', status: 'ACTIVE' });
  await expect(service.downloadable(transaction as never, principal, 'license')).resolves.toEqual(
    license,
  );
  expect(access.buyer).toHaveBeenCalledWith(transaction, 'buyer', 'team', 'season');
});
