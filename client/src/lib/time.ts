const TZ = 'Asia/Manila';
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFmt = new Intl.DateTimeFormat('en-PH', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const shortDate = new Intl.DateTimeFormat('en-PH', { timeZone: TZ, month: 'short', day: 'numeric' });
const longDate = new Intl.DateTimeFormat('en-PH', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' });
const fullDate = new Intl.DateTimeFormat('en-PH', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

export const formatTime = (iso: string) => timeFmt.format(new Date(iso));
export const formatFullDate = (d: Date) => fullDate.format(d);
/** "Mar 1, 2027" in Manila. */
export const formatLongDate = (iso: string) => longDate.format(new Date(iso));

/** "Today", "Yesterday", "Dec 2", or "Dec 2, 2025" for other years (Manila days). */
export function formatDate(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const key = dayKey.format(d);
  if (key === dayKey.format(now)) return 'Today';
  if (key === dayKey.format(new Date(now.getTime() - 86_400_000))) return 'Yesterday';
  return key.slice(0, 4) === dayKey.format(now).slice(0, 4) ? shortDate.format(d) : longDate.format(d);
}

export const formatDateTime = (iso: string, now = new Date()) => `${formatDate(iso, now)}, ${formatTime(iso)}`;

/** A Manila calendar date (YYYY-MM-DD) → UTC instants for the start and end of that day. */
export function manilaDayRange(date: string): { from: string; to: string } {
  const start = new Date(`${date}T00:00:00+08:00`);
  return { from: start.toISOString(), to: new Date(start.getTime() + 86_400_000 - 1).toISOString() };
}
