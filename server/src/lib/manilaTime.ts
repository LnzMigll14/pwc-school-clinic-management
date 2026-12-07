// Asia/Manila is UTC+8 all year (no DST), so a fixed offset is exact.
const OFFSET_MS = 8 * 60 * 60 * 1000;

export function startOfManilaDay(d: Date): Date {
  const m = new Date(d.getTime() + OFFSET_MS);
  return new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), m.getUTCDate()) - OFFSET_MS);
}

export function startOfManilaMonth(d: Date): Date {
  const m = new Date(d.getTime() + OFFSET_MS);
  return new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), 1) - OFFSET_MS);
}
