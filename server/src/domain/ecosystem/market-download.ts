import { Injectable } from '@nestjs/common';
import { strToU8, zipSync } from 'fflate';
import { BizException } from '../../common/errors/biz.exception';
import { RateLimit } from '../../common/redis-tools';
import { Env } from '../../config/env';
import { Providers } from '../../infra/providers';
import { Principal } from '../auth/sessions';
import { Market } from './market';
import { MarketOrders } from './market-orders';
import { watermarkMarketAsset } from './market-watermark';
@Injectable()
export class MarketDownload {
  constructor(
    private readonly orders: MarketOrders,
    private readonly market: Market,
    private readonly providers: Providers,
    private readonly env: Env,
    private readonly rate: RateLimit,
  ) {}
  link(p: Principal, id: string) {
    return this.orders.access.run(p, false, async (tx) => {
      await this.orders.downloadable(tx, p, id);
      return {
        id,
        url: new URL('/api/v1/licenses/' + id + '/file', this.env.get('APP_BASE_URL')).href,
      };
    });
  }
  async file(p: Principal, id: string) {
    await this.rate.check('market:download:' + p.id, 5, 60000);
    const { license, files, year } = await this.orders.access.run(p, false, async (tx) => {
      const license = await this.orders.downloadable(tx, p, id),
        files = await this.market.files(tx, license.fileIds as string[]),
        season = await tx.season.findUniqueOrThrow({ where: { id: license.seasonId } });
      return { license, files, year: season.year };
    });
    const mark = {
        license: license.watermarkCode,
        buyer: license.buyerUserId,
        team: license.teamId,
        season: String(year),
      },
      entries: Record<string, Uint8Array> = {
        'LICENSE.txt': strToU8(
          `XMARCHING\nLicense: ${mark.license}\nBuyer: ${mark.buyer}\nTeam: ${mark.team}\nSeason: ${mark.season}\nOnly the named team and season are licensed. Redistribution is not included.\n`,
        ),
      };
    for (const [i, file] of files.entries()) {
      const head = await this.providers.storage.headObject('PRIVATE', file.objectKey);
      if (!head?.etag || head.size !== file.size) throw new BizException('FILE_NOT_READY');
      const bytes = await this.providers.storage.readRange(
        'PRIVATE',
        file.objectKey,
        0,
        head.size - 1,
        head.etag,
      );
      const extension =
        file.mime === 'application/pdf'
          ? 'pdf'
          : file.mime === 'model/gltf-binary'
            ? 'glb'
            : file.mime === 'application/json'
              ? 'json'
              : null;
      if (!extension) throw new BizException('FILE_TYPE_NOT_ALLOWED');
      entries[`${i + 1}-${license.watermarkCode}.${extension}`] = await watermarkMarketAsset(
        bytes,
        file.mime,
        mark,
      );
    }
    const buffer = Buffer.from(zipSync(entries, { level: 3 }));
    await this.orders.access.run(p, false, async (tx) => {
      const current = await this.orders.downloadable(tx, p, id);
      if (current.version !== license.version) throw new BizException('VERSION_CONFLICT');
    });
    return { buffer, name: license.watermarkCode + '.zip', mime: 'application/zip' };
  }
}
