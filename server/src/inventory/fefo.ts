import { startOfManilaDay } from '../lib/manilaTime.js';

export type BatchView = { id: string; quantity: number; expiryDate: Date; receivedAt: Date };
export type Allocation = { batchId: string; quantity: number };

const DAY = 86_400_000;
const EXPIRING_SOON_DAYS = 30;

export class InsufficientStockError extends Error {
  constructor(
    public requested: number,
    public onHand: number,
    public expired: number,
  ) {
    super(`Only ${onHand} on hand (requested ${requested})`);
  }
}

/** A batch is usable through its expiry date (Manila). */
export const isExpired = (expiryDate: Date, now: Date): boolean => expiryDate < startOfManilaDay(now);

const usable = (batches: BatchView[], now: Date) => batches.filter((b) => b.quantity > 0 && !isExpired(b.expiryDate, now));
const total = (batches: BatchView[]) => batches.reduce((s, b) => s + b.quantity, 0);

/** Earliest expiry first (FEFO), ties by earliest receivedAt. Throws when non-expired stock is short. */
export function allocateFefo(batches: BatchView[], quantity: number, now: Date): Allocation[] {
  const ok = usable(batches, now).sort((a, b) => a.expiryDate.getTime() - b.expiryDate.getTime() || a.receivedAt.getTime() - b.receivedAt.getTime());
  const onHand = total(ok);
  if (onHand < quantity) throw new InsufficientStockError(quantity, onHand, total(batches.filter((b) => b.quantity > 0 && isExpired(b.expiryDate, now))));
  const out: Allocation[] = [];
  let left = quantity;
  for (const b of ok) {
    if (left === 0) break;
    const take = Math.min(left, b.quantity);
    out.push({ batchId: b.id, quantity: take });
    left -= take;
  }
  return out;
}

export function summarizeStock(batches: BatchView[], lowStockThreshold: number, now: Date) {
  const ok = usable(batches, now);
  const expired = batches.filter((b) => b.quantity > 0 && isExpired(b.expiryDate, now));
  const onHand = total(ok);
  const nearest = ok.reduce<Date | null>((min, b) => (!min || b.expiryDate < min ? b.expiryDate : min), null);
  const soonLimit = startOfManilaDay(now).getTime() + EXPIRING_SOON_DAYS * DAY;
  return {
    onHand,
    expiredQuantity: total(expired),
    nearestExpiry: nearest,
    lowStock: onHand <= lowStockThreshold,
    expiringSoon: nearest !== null && nearest.getTime() <= soonLimit,
    hasExpired: expired.length > 0,
  };
}
export type StockSummary = ReturnType<typeof summarizeStock>;
