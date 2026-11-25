/**
 * Pot history: the API never shows the forecaster's odds or anyone else's submissions, but each
 * market's remaining judgment pot is public to us (entry state). A drop means someone was just
 * paid for evidence on that market; a pot that never moved suggests an untouched market.
 * Every snapshot appends one line per market to state/pots.jsonl.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface PotPoint {
  at: string;
  m: string;
  pot: number | null;
  yes: number | null;
}

export function recordPots(root: string, points: PotPoint[]): void {
  if (points.length === 0) return;
  appendFileSync(join(root, "state/pots.jsonl"), points.map((p) => JSON.stringify(p)).join("\n") + "\n");
}

export function readPots(root: string): PotPoint[] {
  const p = join(root, "state/pots.jsonl");
  if (!existsSync(p)) return [];
  return readFileSync(p, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as PotPoint);
}

export interface PotSignal {
  firstPot: number | null;
  pot: number | null;
  /** Number of observed drops (each is one or more paid submissions between two snapshots). */
  drops: number;
  lastDropAt: string | null;
  /** Drops that happened right after one of our own submissions (so not someone else). */
  ownDrops: number;
  yesFirst: number | null;
  yesNow: number | null;
}

/** Summarise each market's pot history. `ownSentAt` lists when we submitted to each market. */
export function potSignals(points: PotPoint[], ownSentAt: Record<string, string[]> = {}): Record<string, PotSignal> {
  const out: Record<string, PotSignal> = {};
  const prev: Record<string, PotPoint> = {};
  for (const p of points) {
    const s = (out[p.m] ??= { firstPot: p.pot, pot: p.pot, drops: 0, lastDropAt: null, ownDrops: 0, yesFirst: p.yes, yesNow: p.yes });
    const before = prev[p.m];
    if (before && before.pot !== null && p.pot !== null && p.pot < before.pot - 1) {
      s.drops++;
      s.lastDropAt = p.at;
      const ours = (ownSentAt[p.m] ?? []).some((t) => t > before.at && t <= p.at);
      if (ours) s.ownDrops++;
    }
    if (p.pot !== null) s.pot = p.pot;
    if (p.yes !== null) s.yesNow = p.yes;
    prev[p.m] = p;
  }
  return out;
}

/** Short board label: "untouched", "3 drops, last 2h ago (1 ours)". */
export function potLabel(s: PotSignal | undefined, now = Date.now()): string {
  if (!s) return "new";
  if (s.drops === 0) return "no drops seen";
  const h = s.lastDropAt ? Math.round((now - Date.parse(s.lastDropAt)) / 3.6e6) : null;
  const others = s.drops - s.ownDrops;
  return `${others} other drop${others === 1 ? "" : "s"}${h !== null ? `, last ${h}h ago` : ""}${s.ownDrops ? ` (+${s.ownDrops} ours)` : ""}`;
}
