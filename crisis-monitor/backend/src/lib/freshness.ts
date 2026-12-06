/**
 * Alerts are about what is happening now. An event is announced only on the day it happens (Nairobi time), or,
 * for something that happened overnight and was reported in the morning, until OVERNIGHT_UNTIL_HOUR the next
 * day. An event with a time of day is announced for ALERT_FRESH_HOURS after it. Anything older, however newly it
 * was reported, stays on the map and in the feed but raises no alert and sends no message.
 */
export const ALERT_FRESH_HOURS = 12;
export const OVERNIGHT_UNTIL_HOUR = 9;
const EAT_OFFSET_MS = 3 * 3_600_000;

const eatDay = (t: number) => new Date(t + EAT_OFFSET_MS).toISOString().slice(0, 10);

/** Whether an event date (a day, "2026-12-04", or a full timestamp) is recent enough to alert on. No date: current. */
export function isFreshEvent(date: string | null | undefined, now = Date.now()): boolean {
  if (!date) return true;
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const today = eatDay(now);
    if (date >= today) return true;
    const overnight = new Date(now + EAT_OFFSET_MS).getUTCHours() < OVERNIGHT_UNTIL_HOUR;
    return overnight && date === eatDay(now - 86_400_000);
  }
  const t = Date.parse(date);
  if (!Number.isFinite(t)) return true;
  return now - t <= ALERT_FRESH_HOURS * 3_600_000;
}
