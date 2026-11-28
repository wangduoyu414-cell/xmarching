import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { disclosureActive } from '../src/domain/ecosystem/disclosures';
import { OrganizationPatchDto } from '../src/domain/ecosystem/organizations.dto';

test('disclosure windows include the start and exclude expiry, hidden and removed records', () => {
  const now = new Date('2026-11-28T12:00:00Z');
  const row = { public: true, deletedAt: null, startsAt: now, endsAt: new Date(+now + 1) };
  expect(disclosureActive(row, now)).toBe(true);
  expect(disclosureActive({ ...row, endsAt: now }, now)).toBe(false);
  expect(disclosureActive({ ...row, public: false }, now)).toBe(false);
  expect(disclosureActive({ ...row, deletedAt: now }, now)).toBe(false);
});

test('organization owners cannot submit the administrator-only founding partner fields', async () => {
  const errors = await validate(
    plainToInstance(OrganizationPatchDto, {
      version: 1,
      foundingPartner: true,
      foundingBenefits: 'self awarded',
    }),
    { whitelist: true, forbidNonWhitelisted: true },
  );
  expect(errors.map((e) => e.property).sort()).toEqual(['foundingBenefits', 'foundingPartner']);
});
