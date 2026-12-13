import { createContext, useContext } from 'react';

// The server decides availability. Default to disabled while loading or if the site request fails.
export const ExchangeRatesEnabled = createContext(false);
export function useExchangeRates() {
  return useContext(ExchangeRatesEnabled);
}

const conversionSlots = new Set([
  'event.compareCurrency',
  'event.fxNote',
  'learning.refPrice',
  'shop.refPrice',
  'me.preferredCurrency',
  'me.currencyFollowLocale',
  'nav.currency',
  'registration.paymentNote',
]);

// Keep edits and drafts stored for the other mode without offering inactive text to editors.
export function visibleCurrencyCopy(slot: string, enabled: boolean) {
  return slot === 'registration.paymentNoteCny' ? !enabled : enabled || !conversionSlots.has(slot);
}
