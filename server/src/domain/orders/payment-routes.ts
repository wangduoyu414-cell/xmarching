import { OrderPaymentRoute } from '../../generated/prisma/client';
import type { OrderSettingDto } from '../site/settings.dto';

export function transferAccount(config: OrderSettingDto) {
  if (config.mode === 'CONTACT_ONLY' || !config.bankTransferEnabled) return null;
  const holder = config.bankAccountName?.trim();
  const bank = config.bankName?.trim();
  const account = config.bankAccountNumber?.replace(/ /g, '');
  if (!holder || !bank || !account || !/^\d{6,34}$/.test(account)) return null;
  return { bankAccountName: holder, bankName: bank, bankAccountNumber: account };
}

export function orderRoutes(config: OrderSettingDto, methods: string[]) {
  const routes: OrderPaymentRoute[] = [];
  if (config.mode === 'ONLINE_PAYMENT' && methods.some((m) => m !== 'PAYPAL'))
    routes.push('ONLINE_PAYMENT');
  if (transferAccount(config)) routes.push('BANK_TRANSFER');
  if (config.mode === 'OFFLINE_CONFIRM' && !config.bankTransferEnabled)
    routes.push('OFFLINE_CONFIRM');
  return routes;
}
