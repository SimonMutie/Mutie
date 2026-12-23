/**
 * The Daily Review's collection day (23 Dec 2026): from 16:00 to 16:00 Nairobi time, named by the day it closes on,
 * so the end-of-day sweep at 16:00 leaves the evening for the analyst's review. Rows collected from 16:00 on
 * 22 December to 15:59 on 23 December are the batch of 23 December.
 */
export const CLOSE_HOUR_EAT = 16;

/** The batch (YYYY-MM-DD) a moment falls in. */
export function collectionDay(ms: number = Date.now()): string {
  return new Date(ms + (3 + 24 - CLOSE_HOUR_EAT) * 3600_000).toISOString().slice(0, 10);
}

/** When a batch closes (16:00 Nairobi on its day), in ms. */
export function collectionClose(day: string): number {
  return Date.parse(`${day}T${String(CLOSE_HOUR_EAT - 3).padStart(2, "0")}:00:00Z`);
}

/** The batch before the one a moment falls in: the last one to have closed. */
export function lastClosedDay(ms: number = Date.now()): string {
  return new Date(Date.parse(`${collectionDay(ms)}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}
