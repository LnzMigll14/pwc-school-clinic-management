import { allocateFefo, InsufficientStockError, isExpired, summarizeStock, type BatchView } from '../src/inventory/fefo.js';

const now = new Date('2026-12-07T02:00:00Z'); // 10:00 Manila
const m = (day: string) => new Date(`${day}T00:00:00+08:00`); // Manila start of day
const batch = (id: string, quantity: number, expiry: string, received = '2026-06-01'): BatchView => ({ id, quantity, expiryDate: m(expiry), receivedAt: m(received) });

test('allocates from earliest expiry first', () => {
  expect(allocateFefo([batch('A', 5, '2027-03-01'), batch('B', 5, '2027-01-01')], 7, now)).toEqual([
    { batchId: 'B', quantity: 5 },
    { batchId: 'A', quantity: 2 },
  ]);
});

test('ties on expiry use earliest receivedAt', () => {
  const later = batch('L', 5, '2027-03-01', '2026-09-01');
  const earlier = batch('E', 5, '2027-03-01', '2026-07-01');
  expect(allocateFefo([later, earlier], 6, now)).toEqual([
    { batchId: 'E', quantity: 5 },
    { batchId: 'L', quantity: 1 },
  ]);
});

test('skips expired and empty batches', () => {
  expect(allocateFefo([batch('C', 10, '2026-12-06'), batch('Z', 0, '2026-12-20'), batch('A', 3, '2027-03-01')], 3, now)).toEqual([{ batchId: 'A', quantity: 3 }]);
});

test('batch expiring today is still usable', () => {
  expect(isExpired(m('2026-12-07'), now)).toBe(false);
  expect(isExpired(m('2026-12-06'), now)).toBe(true);
  expect(allocateFefo([batch('T', 2, '2026-12-07')], 2, now)).toEqual([{ batchId: 'T', quantity: 2 }]);
});

test('throws InsufficientStockError with onHand and expired counts', () => {
  try {
    allocateFefo([batch('C', 10, '2026-12-06')], 1, now);
    expect.unreachable();
  } catch (e) {
    expect(e).toBeInstanceOf(InsufficientStockError);
    expect(e).toMatchObject({ requested: 1, onHand: 0, expired: 10 });
  }
});

test('summarizeStock flags', () => {
  const low = summarizeStock([batch('A', 5, '2027-06-01')], 5, now);
  expect(low).toMatchObject({ onHand: 5, lowStock: true, expiringSoon: false, hasExpired: false, expiredQuantity: 0 });
  expect(low.nearestExpiry).toEqual(m('2027-06-01'));
  expect(summarizeStock([batch('A', 50, '2027-01-06')], 5, now).expiringSoon).toBe(true);
  expect(summarizeStock([batch('A', 50, '2027-01-07')], 5, now).expiringSoon).toBe(false);
  expect(summarizeStock([batch('A', 50, '2027-06-01'), batch('X', 3, '2026-12-01')], 5, now)).toMatchObject({
    onHand: 50,
    hasExpired: true,
    expiredQuantity: 3,
    lowStock: false,
  });
  expect(summarizeStock([], 0, now)).toMatchObject({ onHand: 0, lowStock: true, nearestExpiry: null });
});
