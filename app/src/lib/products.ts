import { api } from "./api";
import type {
  CustomerRate,
  CustomerRateMap,
  Fulfillment,
  WaterProduct,
} from "@/types/product";

export async function listWaterProducts(): Promise<WaterProduct[]> {
  const { products } = await api.get<{ products: WaterProduct[] }>(
    "/api/products/water",
  );
  return products;
}

/** Fetch a customer's special rates, keyed by product code. */
export async function listCustomerRates(
  cuscode: string,
): Promise<CustomerRateMap> {
  const { rates } = await api.get<{ rates: CustomerRate[] }>(
    `/api/products/water/rates?cuscode=${encodeURIComponent(cuscode)}`,
  );
  const map: CustomerRateMap = {};
  for (const r of rates) map[r.cr_code] = r;
  return map;
}

/**
 * The customer's special price for this product and mode, or null when
 * the customer has no rate for it (the standard price then applies).
 */
export function customerRateFor(
  product: WaterProduct,
  mode: Fulfillment,
  rates?: CustomerRateMap | null,
): number | null {
  const rate = rates?.[product.wr_code];
  if (!rate) return null;
  const usePickupPricing = mode === "pickup" || mode === "walkin";
  const price = usePickupPricing ? rate.cr_pup_uprice : rate.cr_del_uprice;
  // 0 is the column default, not a real rate: treat it as "no rate".
  if (price === null || price === undefined || Number(price) <= 0) return null;
  return Number(price);
}

/**
 * Unit price for a product. A customer rate, when present, overrides both
 * the standard and the volume price.
 */
export function unitPriceFor(
  product: WaterProduct,
  mode: Fulfillment,
  qty: number,
  rates?: CustomerRateMap | null,
): number {
  const special = customerRateFor(product, mode, rates);
  if (special !== null) return special;
  const usePickupPricing = mode === "pickup" || mode === "walkin";
  const base = usePickupPricing
    ? product.wr_pup_uprice
    : product.wr_del_uprice;
  const volPrice = usePickupPricing
    ? product.wr_vol_pup_uprice
    : product.wr_vol_del_uprice;
  if (
    product.wr_vol_minqty &&
    volPrice !== null &&
    qty >= product.wr_vol_minqty
  ) {
    return Number(volPrice);
  }
  return Number(base);
}

export function formatPeso(amount: number): string {
  return `₱${amount.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
