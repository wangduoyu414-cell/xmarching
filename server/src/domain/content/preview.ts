import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Env } from '../../config/env';
import { BizException } from '../../common/errors/biz.exception';
import { Principal } from '../auth/sessions';
import { AdminAuth } from '../auth/admin-auth';
import { Articles } from './articles';
import { Pages } from './pages';
export const PREVIEW_TYPES = ['article', 'page'] as const;
export type PreviewType = (typeof PREVIEW_TYPES)[number];
@Injectable()
export class Previews {
  private readonly jwt = new JwtService();
  constructor(
    private readonly env: Env,
    private readonly admins: AdminAuth,
    private readonly articles: Articles,
    private readonly pages: Pages,
  ) {}
  async issue(type: PreviewType, id: string, principal: Principal) {
    const permissions = (await this.admins.me(principal.id)).permissions;
    if (!permissions.includes(type + ':read')) throw new BizException('FORBIDDEN');
    const row =
      type === 'article' ? await this.articles.adminDetail(id) : await this.pages.detail(id);
    if ('deletedAt' in row && row.deletedAt) throw new BizException('NOT_FOUND');
    const exp = Math.floor(Date.now() / 1000) + 1800;
    const token = this.jwt.sign(
      { type, id, exp },
      { secret: this.env.get('PREVIEW_SECRET'), algorithm: 'HS256' },
    );
    return {
      token,
      expiresAt: new Date(exp * 1000),
      previewPath: `/preview/${type}/${encodeURIComponent(id)}?token=${encodeURIComponent(token)}`,
    };
  }
  async view(type: string, id: string, token: string, lang: string) {
    try {
      const payload = this.jwt.verify<{ type: string; id: string; exp: number }>(token, {
        secret: this.env.get('PREVIEW_SECRET'),
        algorithms: ['HS256'],
      });
      if (payload.type !== type || payload.id !== id || !Number.isFinite(payload.exp))
        throw new Error('Invalid preview scope');
    } catch {
      throw new BizException('UNAUTHENTICATED');
    }
    if (type === 'article') return this.articles.detail(id, lang, 'preview', true, true);
    if (type === 'page') return this.pages.publicView(id, lang, undefined, true);
    throw new BizException('NOT_FOUND');
  }
}
