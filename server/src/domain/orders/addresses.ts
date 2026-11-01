import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Prisma, UserAddress } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { lockAccount } from '../auth/account-state';
import { Principal } from '../auth/sessions';
import { Verification } from '../auth/verification';
import { AddressInputDto, AddressPatchDto } from './address.dto';
@Injectable()
export class Addresses {
  constructor(
    private readonly db: Db,
    private readonly verification: Verification,
  ) {}
  view(row: UserAddress) {
    return {
      id: row.id,
      receiverName: row.receiverName,
      phone: { countryCode: row.phoneCountryCode, number: row.phone },
      country: row.country,
      province: row.province,
      city: row.city,
      ...(row.district === null ? {} : { district: row.district }),
      addressLine: row.addressLine,
      ...(row.postcode === null ? {} : { postcode: row.postcode }),
      isDefault: row.isDefault,
    };
  }
  async list(userId: string) {
    return (
      await this.db.client.userAddress.findMany({
        where: { userId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      })
    ).map((row) => this.view(row));
  }
  async validate(input: AddressPatchDto) {
    if (input.phone !== undefined) await this.verification.target('SMS', input.phone);
    if (
      input.country !== undefined &&
      !(await this.db.client.country.findUnique({ where: { code: input.country } }))
    )
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'country', message: 'Unknown country' },
      ]);
  }
  // Caller must hold the user's account lock when composing this with an order transaction.
  async createInTransaction(tx: Prisma.TransactionClient, userId: string, input: AddressInputDto) {
    if (input.isDefault)
      await tx.userAddress.updateMany({
        where: { userId, isDefault: true },
        data: { isDefault: false },
      });
    const { phone, ...data } = input;
    return tx.userAddress.create({
      data: {
        ...data,
        id: ulid(),
        userId,
        phoneCountryCode: phone.countryCode,
        phone: phone.number,
        isDefault: input.isDefault ?? false,
      },
    });
  }
  async save(p: Principal, input: AddressInputDto | AddressPatchDto, id?: string) {
    await this.validate(input);
    const row = await this.db.client.$transaction(
      async (tx) => {
        await lockAccount(tx, p.id, { active: true, sessionId: p.sessionId });
        if (!id) return this.createInTransaction(tx, p.id, input as AddressInputDto);
        const old = await tx.userAddress.findFirst({ where: { id, userId: p.id } });
        if (!old) throw new BizException('NOT_FOUND');
        if (input.isDefault)
          await tx.userAddress.updateMany({
            where: { userId: p.id, isDefault: true },
            data: { isDefault: false },
          });
        const { phone, ...data } = input;
        return tx.userAddress.update({
          where: { id: old.id },
          data: { ...data, phoneCountryCode: phone?.countryCode, phone: phone?.number },
        });
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return this.view(row);
  }
  async remove(p: Principal, id: string) {
    await this.db.client.$transaction(
      async (tx) => {
        await lockAccount(tx, p.id, { active: true, sessionId: p.sessionId });
        if (!(await tx.userAddress.deleteMany({ where: { id, userId: p.id } })).count)
          throw new BizException('NOT_FOUND');
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}
