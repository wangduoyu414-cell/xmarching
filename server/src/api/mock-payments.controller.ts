import { Body, Controller, Get, Param, Post, Query, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { IsIn, IsString, MaxLength } from 'class-validator';
import { Response } from 'express';
import { Public, ProviderCallback } from '../common/security';
import { BizException } from '../common/errors/biz.exception';
import { Db } from '../infra/prisma';
import { MockPayments } from '../domain/payments/mock-payments';
import { Payments } from '../domain/payments/payments';
class MockCompleteDto {
  @IsString() @MaxLength(100) ticket!: string;
  @IsIn(['PAID', 'FAILED', 'REFUNDED']) decision!: string;
}
@ApiExcludeController()
@Public()
@Controller('api/internal/mock-payments')
export class MockPaymentsController {
  constructor(
    private readonly db: Db,
    private readonly mock: MockPayments,
    private readonly payments: Payments,
  ) {}
  @Get(':id')
  async page(@Param('id') id: string, @Query('ticket') ticket: string, @Res() res: Response) {
    const action = this.mock.checkout(id, ticket ?? ''),
      row = await this.db.client.payment.findUnique({ where: { id } });
    if (!row || row.channelMode !== 'MOCK') throw new BizException('NOT_FOUND');
    const currency = await this.db.client.currency.findUniqueOrThrow({
        where: { code: row.currency },
      }),
      amount = (
        (action === 'REFUND' ? row.refundAmount! : row.amount) /
        10 ** currency.exponent
      ).toFixed(currency.exponent);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    return res
      .type('html')
      .send(
        `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>本地模拟支付</title><h1>本地 MOCK：${row.provider}</h1><p>此页面不收取或退还真实资金。</p><p>${action === 'REFUND' ? '退款' : '支付'}金额：${amount} ${row.currency}</p><form method="post"><input type="hidden" name="ticket" value="${ticket}">${action === 'REFUND' ? '<button name="decision" value="REFUNDED">模拟退款成功</button>' : '<button name="decision" value="PAID">模拟支付成功</button> <button name="decision" value="FAILED">模拟支付失败</button>'}</form></html>`,
      );
  }
  // Only a valid, short-lived HMAC checkout capability can invoke the local platform simulator.
  @ProviderCallback()
  @Post(':id')
  async complete(@Param('id') id: string, @Body() input: MockCompleteDto, @Res() res: Response) {
    const url = await this.payments.complete(id, input.ticket, input.decision);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.redirect(303, url);
  }
}
