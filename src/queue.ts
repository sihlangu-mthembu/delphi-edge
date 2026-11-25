/**
 * Evidence candidates. Each lives in its own folder:
 *   queue/pending/<id>/item.json   metadata (schema below)
 *   queue/pending/<id>/note.md     the note sent to Delphi, fact first
 *   queue/pending/<id>/<files>     attachments (CSV, PDF, PNG, TXT …)
 * The runner submits only items with "approved": true, then moves them to queue/done/<id>/.
 */
import { existsSync, readdirSync, readFileSync, renameSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Side } from "./state.js";

export const EVIDENCE_TYPES = ["official-data", "calculation", "poll-trend", "news", "document", "schedule", "code-repo"] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

export interface Quote {
  /** Exact text that must appear in the source (whitespace and case are normalized). */
  text: string;
  /** A URL from `links`, or a file name from `files`/`captures`. */
  in: string;
}

export interface Capture {
  url: string;
  /** File name to write inside the item folder, e.g. "post.png". */
  file: string;
}

export interface Item {
  id: string;
  market: string;
  side: Side;
  /** Normalized signature of the single fact this item claims, e.g. "za-cpi-2026-10=3.1%". */
  factKey: string;
  claim: string;
  links: string[];
  files: string[];
  captures?: Capture[];
  quotes: Quote[];
  approved: boolean;
  author: string;
  createdAt: string;
  /** What kind of evidence this is and how sure we are of the direction (0.6-0.99). */
  tags?: { evidenceType: EvidenceType; confidence: number };
  /** Pages cut from an official PDF by the runner (see src/extract.ts). */
  extracts?: { url: string; pages: string; file: string }[];
  /** Calculation rows; `npm run edge -- csv <id>` writes them to working.csv and attaches it. */
  working?: Record<string, string | number>[];
  /** When the newest fact in this item was published (ISO). Facts older than the market are presumed priced. */
  factDate?: string;
  /** Set only when an older fact is still new to the forecaster (e.g. a calculation it cannot do); explain in novelty. */
  allowOld?: boolean;
  /** Why the forecaster is unlikely to have this already (source type, visibility, timing). */
  novelty?: string;
  /** Our own forecast of P(YES) without and with this evidence: the move we expect it to cause. */
  forecast?: { without: number; with: number };
  /** Required for a 2nd/3rd submission on a market: the new dated event that justifies it. */
  newEvent?: { date: string; what: string };
  /** Do not submit before this time (e.g. a slot reserved for a pre-cutoff catalyst). */
  notBefore?: string;
}

export interface LoadedItem {
  item: Item;
  note: string;
  dir: string;
}

export function loadItems(root: string, stage: "pending" | "done" = "pending"): LoadedItem[] {
  const base = join(root, "queue", stage);
  if (!existsSync(base)) return [];
  return readdirSync(base, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const dir = join(base, d.name);
      const item = JSON.parse(readFileSync(join(dir, "item.json"), "utf8")) as Item;
      const note = existsSync(join(dir, "note.md")) ? readFileSync(join(dir, "note.md"), "utf8").trim() : "";
      return { item: { ...item, market: item.market.toLowerCase() }, note, dir };
    })
    .sort((a, b) => a.item.createdAt.localeCompare(b.item.createdAt));
}

export function moveToDone(root: string, li: LoadedItem): void {
  const dest = join(root, "queue", "done", li.item.id);
  mkdirSync(join(root, "queue", "done"), { recursive: true });
  renameSync(li.dir, dest);
}

/** Every file the submission will carry (attachments plus rendered captures). */
export const allFiles = (i: Item): string[] => [...i.files, ...(i.captures ?? []).map((c) => c.file), ...(i.extracts ?? []).map((x) => x.file)];

/** Items count: the note, each link and each file count as 1 (max 3). */
export const itemCount = (i: Item, note: string): number => (note ? 1 : 0) + i.links.length + allFiles(i).length;
