import { startOfManilaDay, startOfManilaMonth } from '../src/lib/manilaTime.js';

test('month start in Manila', () => {
  // 2026-12-01 03:00 Manila == 2026-11-30T19:00Z
  expect(startOfManilaMonth(new Date('2026-11-30T19:00:00Z')).toISOString()).toBe('2026-11-30T16:00:00.000Z');
  expect(startOfManilaMonth(new Date('2026-11-30T15:59:00Z')).toISOString()).toBe('2026-10-31T16:00:00.000Z');
});

test('day start in Manila', () => {
  // 2026-12-07 01:00 Manila == 2026-12-06T17:00Z
  expect(startOfManilaDay(new Date('2026-12-06T17:00:00Z')).toISOString()).toBe('2026-12-06T16:00:00.000Z');
  expect(startOfManilaDay(new Date('2026-12-06T15:00:00Z')).toISOString()).toBe('2026-12-05T16:00:00.000Z');
});
