import type { Schemas } from '@xmarching/api-types';
import type { OrderQuote } from './types';

export type SavedAddress = Schemas['AddressViewDto'];

export function shippingSnapshot(address: SavedAddress): Schemas['OrderAddressDto'] {
  return {
    receiverName: address.receiverName,
    phone: { countryCode: address.phone.countryCode, number: address.phone.number },
    country: address.country,
    province: address.province,
    city: address.city,
    ...(address.district ? { district: address.district } : {}),
    addressLine: address.addressLine,
    ...(address.postcode ? { postcode: address.postcode } : {}),
  };
}

export function matchesAddress(confirmed: SavedAddress, addresses: readonly SavedAddress[]) {
  const saved = addresses.find((item) => item.id === confirmed.id);
  return (
    !!saved &&
    JSON.stringify(shippingSnapshot(confirmed)) === JSON.stringify(shippingSnapshot(saved))
  );
}

export function checkoutSelection(params: Pick<URLSearchParams, 'getAll'>) {
  const ids = params.getAll('sku');
  const quantities = params.getAll('qty');
  if (ids.length !== 1 || ids[0].length !== 26 || quantities.length > 1) return;
  const quantity = quantities[0] ?? '1';
  if (!/^[1-9][0-9]?$/.test(quantity)) return;
  return { skuId: ids[0], quantity: Number(quantity) };
}

export function matchesCheckout(
  items: ReadonlyArray<Pick<OrderQuote['items'][number], 'skuId' | 'quantity'>>,
  skuId: string,
  quantity: number,
) {
  return items.length === 1 && items[0].skuId === skuId && items[0].quantity === quantity;
}
