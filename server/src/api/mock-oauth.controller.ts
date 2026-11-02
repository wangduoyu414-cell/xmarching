import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '../common/security';
import { BizException } from '../common/errors/biz.exception';
import { OAuth } from '../domain/auth/oauth';
@ApiExcludeController()
@Public()
@Controller('api/internal/mock-oauth')
export class MockOAuthController {
  constructor(private readonly oauth: OAuth) {}
  @Get(':provider')
  async authorize(
    @Param('provider') provider: string,
    @Query('state') state: string,
    @Query('account') account: string | undefined,
    @Res() res: Response,
  ) {
    this.oauth.mockOnly();
    await this.oauth.enabled(this.oauth.provider(provider));
    if (!/^[A-Za-z0-9_-]{20,128}$/.test(state ?? '')) throw new BizException('VALIDATION_FAILED');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (account !== undefined)
      return res.redirect(303, await this.oauth.mockGrant(provider, state, account));
    return res
      .type('html')
      .send(
        `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>本地模拟授权</title><h1>本地 MOCK：${provider}</h1><p>此页面仅模拟平台授权，不连接真实账号。相同标识表示同一模拟用户。</p><form method="get"><input type="hidden" name="state" value="${state}"><label>模拟用户标识 <input name="account" value="demo" pattern="[A-Za-z0-9_-]{1,64}" required></label><button type="submit">模拟授权并返回</button></form></html>`,
      );
  }
}
