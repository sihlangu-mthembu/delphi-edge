/**
 * Release calendar: the scheduled events that decide or inform each market (statistics releases,
 * polls, votes, sessions, earlier indicators). state/calendar.json is kept by hand during research:
 *   [{ "market": "0x…", "at": "2026-12-01T07:00:00Z", "event": "ITO Istanbul Nov retail prices",
 *      "source": "https://…", "action": "submit-after" | "research" | "settles", "note": "…" }]
 * "submit-after" means: hold our slot until this event, then research and submit quickly.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface CalEvent {
  market: string;
  at: string;
  event: string;
  source?: string;
  action: "submit-after" | "research" | "settles";
  note?: string;
}

export function readCalendar(root: string): CalEvent[] {
  const p = join(root, "state/calendar.json");
  if (!existsSync(p)) return [];
  return (JSON.parse(readFileSync(p, "utf8")) as CalEvent[]).map((e) => ({ ...e, market: e.market.toLowerCase() }));
}

/** The next event for a market that is still ahead (or happened within `graceH` hours). */
export function nextEvent(cal: CalEvent[], market: string, now = Date.now(), graceH = 12): CalEvent | undefined {
  return cal
    .filter((e) => e.market === market && Date.parse(e.at) > now - graceH * 3.6e6)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0];
}

/** Events that just happened (act now) or come up within `aheadH` hours. */
export function dueEvents(cal: CalEvent[], now = Date.now(), aheadH = 24, graceH = 12): { now: CalEvent[]; soon: CalEvent[] } {
  const t = (e: CalEvent) => Date.parse(e.at);
  cal = [...cal].sort((a, b) => t(a) - t(b));
  return {
    now: cal.filter((e) => t(e) <= now && t(e) > now - graceH * 3.6e6 && e.action !== "settles"),
    soon: cal.filter((e) => t(e) > now && t(e) <= now + aheadH * 3.6e6),
  };
}

export function eventLabel(e: CalEvent | undefined, now = Date.now()): string {
  if (!e) return "—";
  const h = Math.round((Date.parse(e.at) - now) / 3.6e6);
  const when = h >= 0 ? `in ${h}h` : `${-h}h ago`;
  return `${e.action === "submit-after" ? (h >= 0 ? "WAIT " : "GO ") : ""}${e.event.slice(0, 40)} (${when})`;
}
