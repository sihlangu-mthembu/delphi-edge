/**
 * Durable state, committed to the repo by the runner so every session (and every research run)
 * sees the same truth: positions per market (side lock, slots used, facts), idempotency keys,
 * and submission results.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type Side = "yes" | "no";

export interface Position {
  side: Side;
  /** Submissions that got an id (they count toward the 3 per market, whatever the verdict). */
  slotsUsed: number;
  factKeys: string[];
  notes: string[];
  submissionIds: string[];
}

export interface SubmissionRecord {
  itemId: string;
  market: string;
  side: Side;
  factKey: string;
  idempotencyKey: string;
  submissionId: string | null;
  status: string;
  sentAt: string;
  final: boolean;
  verdict?: string | null;
  reason?: string | null;
  bountyBaseUnits?: string | null;
  bountyState?: string | null;
  zeroPayReason?: string | null;
  settlementUpTo?: string | null;
  code?: string | null;
  /** Tags for the scorecard, copied from the item and the market at send time. */
  category?: string | null;
  evidenceType?: string | null;
  confidence?: number | null;
  yesAtSubmit?: number | null;
  potAtSubmit?: string | null;
}

export interface State {
  positions: Record<string, Position>;
  idempotency: Record<string, string>;
  submissions: SubmissionRecord[];
}

const readJson = <T>(p: string, fallback: T): T => (existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as T) : fallback);

export function writeJson(p: string, v: unknown): void {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, `${JSON.stringify(v, null, 2)}\n`);
}

export function loadState(root: string): State {
  return {
    positions: readJson(join(root, "state/positions.json"), {}),
    idempotency: readJson(join(root, "state/idempotency.json"), {}),
    submissions: readJson(join(root, "state/submissions.json"), []),
  };
}

export function saveState(root: string, s: State): void {
  writeJson(join(root, "state/positions.json"), s.positions);
  writeJson(join(root, "state/idempotency.json"), s.idempotency);
  writeJson(join(root, "state/submissions.json"), s.submissions);
}

/** Append-only event log, for debugging and for the feedback reports. */
export function logEvent(root: string, event: Record<string, unknown>): void {
  const p = join(root, "state/events.jsonl");
  mkdirSync(dirname(p), { recursive: true });
  appendFileSync(p, `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`);
}

export function position(s: State, market: string): Position | undefined {
  return s.positions[market.toLowerCase()];
}
