import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Prisma } from '../../generated/prisma/client';
import { HttpRequest } from '../../common/http';
import { requestLocale } from '../../common/i18n';
export interface AuthPolicy {
  minorAgeThreshold: number;
  minorPolicy: 'BLOCK' | 'GUARDIAN_DECLARATION';
  passwordMinLength: number;
  smsLoginAutoRegister: boolean;
  allowedSmsCallingCodes: '*' | string[];
  deletionCoolingOffDays: number;
}
@Injectable()
export class Settings {
  constructor(private readonly db: Db) {}
  async get<T>(key: string, tx: Prisma.TransactionClient = this.db.client): Promise<T> {
    return (await tx.siteSetting.findUniqueOrThrow({ where: { key } })).value as T;
  }
  async language(req: HttpRequest) {
    const locales = await this.db.client.locale.findMany();
    return requestLocale(
      locales,
      typeof req.query.lang === 'string' ? req.query.lang : undefined,
      req.get('accept-language'),
    );
  }
}
export function businessDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
