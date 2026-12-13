import { PublicReview } from '../review/public-review';
import { Products } from '../products/products';
import { PublicProducts } from '../products/products-public';
import { Events } from '../events/events';
import { EventPreviewVersion } from '../events/event-draft';
import { PublicEvents } from '../events/events-public';
import { PublicCatalog } from './catalog-public';
import { ContentCatalog } from './catalog';
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Env } from '../../config/env';
import { BizException } from '../../common/errors/biz.exception';
import { Principal } from '../auth/sessions';
import { AdminAuth } from '../auth/admin-auth';
import { Articles } from './articles';
import { Pages } from './pages';
export const PREVIEW_TYPES = [
  'article',
  'page',
  'base',
  'expert',
  'event',
  'product',
  'team',
  'work',
] as const;
export type PreviewType = (typeof PREVIEW_TYPES)[number];
@Injectable()
export class Previews {
  private readonly jwt = new JwtService();
  constructor(
    private readonly env: Env,
    private readonly admins: AdminAuth,
    private readonly articles: Articles,
    private readonly pages: Pages,
    private readonly catalog: ContentCatalog,
    private readonly publicCatalog: PublicCatalog,
    private readonly products: Products,
    private readonly publicProducts: PublicProducts,
    private readonly events: Events,
    private readonly publicEvents: PublicEvents,
    private readonly review: PublicReview,
  ) {}
  async issue(
    type: PreviewType,
    id: string,
    principal: Principal,
    expected: Partial<EventPreviewVersion> = {},
  ) {
    const permissions = (await this.admins.me(principal.id)).permissions;
    if (!permissions.includes((type === 'base' ? 'about' : type) + ':read'))
      throw new BizException('FORBIDDEN');
    if (
      type !== 'event' &&
      (expected.eventVersion !== undefined || expected.draftVersion !== undefined)
    )
      throw new BizException('VALIDATION_FAILED');
    const row =
      type === 'article'
        ? await this.articles.adminDetail(id)
        : type === 'page'
          ? await this.pages.detail(id)
          : type === 'product'
            ? await this.products.detail(id)
            : type === 'event'
              ? await this.events.previewVersion(id, expected)
              : await this.catalog.detail(
                  type === 'base'
                    ? 'BASE'
                    : type === 'team'
                      ? 'TEAM'
                      : type === 'work'
                        ? 'WORK'
                        : 'EXPERT',
                  id,
                );
    if ('deletedAt' in row && row.deletedAt) throw new BizException('NOT_FOUND');
    const exp = Math.floor(Date.now() / 1000) + 1800;
    const token = this.jwt.sign(
      { type, id, exp, ...(type === 'event' ? { event: row } : {}) },
      { secret: this.env.get('PREVIEW_SECRET'), algorithm: 'HS256' },
    );
    return {
      token,
      expiresAt: new Date(exp * 1000),
      previewPath: `/preview/${type}/${encodeURIComponent(id)}?token=${encodeURIComponent(token)}`,
    };
  }
  async view(type: string, id: string, token: string, lang: string) {
    let event: EventPreviewVersion | undefined;
    try {
      const payload = this.jwt.verify<{
        type: string;
        id: string;
        exp: number;
        event?: EventPreviewVersion;
      }>(token, {
        secret: this.env.get('PREVIEW_SECRET'),
        algorithms: ['HS256'],
      });
      if (payload.type !== type || payload.id !== id || !Number.isFinite(payload.exp))
        throw new Error('Invalid preview scope');
      event = payload.event;
      if (
        type === 'event' &&
        (!Number.isInteger(event?.eventVersion) || !Number.isInteger(event?.draftVersion))
      )
        throw new Error('Missing event preview version');
    } catch {
      throw new BizException('UNAUTHENTICATED');
    }
    if (type === 'team') return this.review.team(id, lang, true);
    if (type === 'work') return this.review.work(id, lang, undefined, true);
    if (type === 'article') return this.articles.detail(id, lang, true, true);
    if (type === 'page') return this.pages.publicView(id, lang, undefined, true);
    if (type === 'product') return this.publicProducts.detail(id, lang, true);
    if (type === 'event') return this.publicEvents.detail(id, lang, event);
    if (type === 'base') return this.publicCatalog.base(id, lang, true);
    if (type === 'expert') return this.publicCatalog.expert(id, lang, true);
    throw new BizException('NOT_FOUND');
  }
}
