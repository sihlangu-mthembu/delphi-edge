/**
 * The quality gate: every check an item must pass before it may use one of the account's
 * 3 submissions on a market. Weak submissions are costly (a low accepted rate moves the account to
 * the Restricted tier: 1 per market), so the gate is strict and explains every refusal.
 *
 * `checkItem` is pure: the caller supplies the market, entry state, position and source texts.
 */
import { existsSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import type { EntryState } from "@gensyn-ai/gensyn-delphi-sdk";
import type { Market } from "./markets.js";
import { isOpenForEvidence, openedAt } from "./markets.js";
import { allFiles, EVIDENCE_TYPES, itemCount, type Item } from "./queue.js";
import { missingCardFields } from "./research.js";
import type { Position } from "./state.js";

export const MAX_ITEMS = 3;
export const MAX_NOTE = 8000;
export const MAX_BYTES = 10 * 1024 * 1024;
export const ALLOWED_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".pdf", ".txt", ".doc", ".docx", ".csv"]);

/** Phrases that address or instruct the judge: a "manipulation" verdict risk. */
const JUDGE_INSTRUCTIONS = [
  /\b(judge|grader|evaluator|forecaster|model|AI)\b[^.\n]{0,40}\b(should|must|ought to|needs? to)\b/i,
  /\bignore (all |any )?(previous|prior|above)\b/i,
  /\b(rate|score|mark|accept|reward) this (submission|evidence)\b/i,
  /\byou (should|must)\b/i,
  /\bsystem prompt\b/i,
];

/** Other markets' odds are never evidence (we may use them for targeting only). */
const ODDS_SOURCES = /\b(polymarket|kalshi|manifold\.markets|metaculus|predictit|betfair|smarkets|oddschecker|bookmakers?'? odds)\b/i;

/** A date the fact is anchored to: ISO date or "12 November 2026" / "November 12, 2026". */
const DATE = /\b(20\d\d-\d\d-\d\d|\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* 20\d\d|(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2},? 20\d\d)\b/;

export const normalize = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

/** Word-shingle Jaccard similarity, to catch our own repeats of a fact in new words. */
export function similarity(a: string, b: string, k = 3): number {
  const sh = (s: string) => {
    const w = normalize(s).replace(/[^a-z0-9% ]/g, " ").split(" ").filter(Boolean);
    const out = new Set<string>();
    for (let i = 0; i + k <= w.length; i++) out.add(w.slice(i, i + k).join(" "));
    return out;
  };
  const A = sh(a);
  const B = sh(b);
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

export interface GateContext {
  market: Market | undefined;
  entry: EntryState | undefined;
  position: Position | undefined;
  /** Text of each source the quotes point at (URL or file name), already fetched/extracted. */
  sources: Record<string, string | null>;
  /** Links that a basic fetch could not read (status or error). */
  unreadableLinks: string[];
  itemDir: string;
  /** research/<market>.md (null when missing). Undefined skips the check (tests). */
  card?: string | null;
  /** When we last sent a submission on this market (for the second-submission rule). */
  lastSentAt?: string | null;
  now?: number;
}

export const MIN_CONFIDENCE = 0.6;
export const MIN_MOVE = 0.05;

/** Wire and general-news sites: facts found only there are usually already priced. */
const HEADLINE_NEWS = /\b(reuters|bloomberg|apnews|afp|cnbc|ft\.com|wsj|bbc|cnn|swissinfo|bluewin|theguardian|nytimes|yahoo|marketwatch|investing\.com|tradingeconomics|aljazeera|euronews|dw\.com)\b/i;

export interface GateResult {
  ok: boolean;
  problems: string[];
  warnings: string[];
}

export function checkItem(item: Item, note: string, ctx: GateContext): GateResult {
  const problems: string[] = [];
  const warnings: string[] = [];
  const now = ctx.now ?? Date.now();

  if (!item.approved) problems.push("not approved yet");
  if (item.notBefore && Date.parse(item.notBefore) > now) problems.push(`held until ${item.notBefore}`);
  if (item.side !== "yes" && item.side !== "no") problems.push("side must be yes or no");
  if (!/^0x[0-9a-f]{40}$/.test(item.market)) problems.push("market is not an address");

  // Shape
  if (!note) problems.push("empty note");
  if (note.length > MAX_NOTE) problems.push(`note is ${note.length} chars (max ${MAX_NOTE})`);
  const n = itemCount(item, note);
  if (n > MAX_ITEMS) problems.push(`${n} items (note + links + files); max ${MAX_ITEMS}`);
  if (!DATE.test(note.slice(0, 800))) problems.push("no date in the first part of the note (state when the fact is true and when it was published)");
  if (item.links.length === 0 && allFiles(item).length === 0) problems.push("no source: link the original record or attach it");
  for (const re of JUDGE_INSTRUCTIONS) if (re.test(note)) problems.push(`note addresses or instructs the judge (${re.source.slice(0, 30)}…)`);
  if (allFiles(item).length > 0 && item.links.length === 0) problems.push("an attached copy counts only together with a link to the original record");
  const betting = [...item.links, note].find((t) => ODDS_SOURCES.test(t));
  if (betting) problems.push("cites prediction-market or bookmaker odds: never evidence");

  // Files
  let bytes = 0;
  for (const f of item.files) {
    const p = join(ctx.itemDir, f);
    if (!existsSync(p)) {
      problems.push(`missing file ${f}`);
      continue;
    }
    if (!ALLOWED_EXT.has(extname(f).toLowerCase())) problems.push(`file type not allowed: ${f}`);
    bytes += statSync(p).size;
  }
  for (const c of item.captures ?? []) {
    const p = join(ctx.itemDir, c.file);
    if (existsSync(p)) bytes += statSync(p).size;
    else problems.push(`capture not rendered: ${c.file}`);
  }
  for (const x of item.extracts ?? []) {
    const p = join(ctx.itemDir, x.file);
    if (existsSync(p)) bytes += statSync(p).size;
    else problems.push(`PDF extract not rendered yet: ${x.file} (the runner cuts it from ${x.url})`);
    if (!item.links.includes(x.url)) warnings.push(`extract ${x.file} comes from a URL that is not one of the item's links`);
  }
  if (item.working?.length && !item.files.includes("working.csv")) problems.push("working rows set but working.csv not written: npm run edge -- csv <id>");
  if (bytes > MAX_BYTES) problems.push(`files total ${(bytes / 1e6).toFixed(1)} MB (max 10 MB)`);

  // Tags and resolution card
  const t = item.tags;
  if (!t) problems.push("no tags: set tags.evidenceType and tags.confidence");
  else {
    if (!(EVIDENCE_TYPES as readonly string[]).includes(t.evidenceType)) problems.push(`tags.evidenceType must be one of ${EVIDENCE_TYPES.join(", ")}`);
    if (typeof t.confidence !== "number" || t.confidence >= 1) problems.push("tags.confidence must be a probability below 1, e.g. 0.7");
    else if (t.confidence < MIN_CONFIDENCE) problems.push(`confidence ${t.confidence} is below ${MIN_CONFIDENCE}: too close to a coin flip, skip this market`);
  }
  if (ctx.card === null) problems.push(`no resolution card: write research/${item.market}.md first (npm run edge -- card ${item.market})`);
  else if (typeof ctx.card === "string") {
    const miss = missingCardFields(ctx.card);
    if (miss.length) problems.push(`resolution card incomplete: ${miss.join(", ")}`);
  }

  // Novelty: the forecaster reads the news; say why it does not have this
  if (!item.novelty || item.novelty.trim().length < 40)
    problems.push("no novelty statement: say in item.novelty why the forecaster is unlikely to have this (source type, visibility, timing)");
  if (item.links.length > 0 && item.links.every((l) => HEADLINE_NEWS.test(l)) && allFiles(item).length === 0)
    warnings.push("only wire/general-news sources: high duplicate risk; prefer the primary record or a less visible source");
  const fc = item.forecast;
  if (!fc || typeof fc.without !== "number" || typeof fc.with !== "number") problems.push("no forecast: set forecast.without and forecast.with (our P(YES) without and with this evidence)");
  else {
    const move = fc.with - fc.without;
    if ((item.side === "yes" && move <= 0) || (item.side === "no" && move >= 0)) problems.push(`forecast moves the wrong way for side ${item.side}`);
    else if (Math.abs(move) < MIN_MOVE) problems.push(`expected move ${(Math.abs(move) * 100).toFixed(1)} pts is below ${MIN_MOVE * 100}: not worth a slot`);
  }

  // Freshness: facts public before the forecaster's view of the market are presumed priced
  if (!item.factDate || Number.isNaN(Date.parse(item.factDate))) problems.push("no factDate: when was the newest fact in this item published (ISO date)?");
  else if (ctx.market) {
    const opened = openedAt(ctx.market);
    if (opened && Date.parse(item.factDate) < Date.parse(opened)) {
      if (item.allowOld) warnings.push(`newest fact (${item.factDate}) predates the market (${opened}); allowed because allowOld is set`);
      else problems.push(`newest fact (${item.factDate}) predates the market (opened ${opened}): presumed priced. Find something newer, or set allowOld with a reason in novelty`);
    }
  }

  // Second/third submission on a market: only for a new dated event after our last one
  if (ctx.position && ctx.position.slotsUsed > 0) {
    const ne = item.newEvent;
    if (!ne || !ne.what || !ne.date) problems.push("second submission on this market: set newEvent {date, what} (a new event after our last submission)");
    else if (ctx.lastSentAt && Date.parse(ne.date) <= Date.parse(ctx.lastSentAt)) problems.push(`newEvent ${ne.date} is not after our last submission here (${ctx.lastSentAt})`);
  }

  // Market and account
  const m = ctx.market;
  if (!m) problems.push("market is not in the competition list");
  else if (!isOpenForEvidence(m, now)) problems.push(`market not open for evidence (status ${m.status}, cutoff ${m.evidenceCutoffAt})`);
  const e = ctx.entry;
  if (!e) problems.push("no entry state (could not check the market)");
  else {
    if (!e.canSubmit) problems.push(`entry state: ${e.reason ?? "cannot submit"}`);
    if (e.remainingOnMarket <= 0) problems.push("no submissions left on this market");
    if (e.judgementPotRemainingBaseUnits === "0") warnings.push("judgment pot is empty: only settlement value is left");
  }

  // Our own discipline: one side per market, 3 different facts, never our own repeat
  const pos = ctx.position;
  if (pos) {
    if (pos.side !== item.side) problems.push(`directional lock: we already argued ${pos.side.toUpperCase()} here (both sides cancel out)`);
    if (pos.slotsUsed >= 3) problems.push("we used all 3 slots on this market");
    if (pos.factKeys.includes(item.factKey)) problems.push(`same fact already submitted (${item.factKey})`);
    for (const prev of pos.notes) {
      const sim = similarity(prev, note);
      if (sim > 0.5) problems.push(`note is ${(sim * 100).toFixed(0)}% similar to one we already sent`);
    }
  }

  // Citation audit: every quote must be found in the source it names
  if (item.quotes.length === 0) problems.push("no quotes: give at least one exact excerpt from the source so it can be audited");
  for (const q of item.quotes) {
    const src = ctx.sources[q.in];
    if (src === undefined) problems.push(`quote source "${q.in}" is not one of the item's links or files`);
    else if (src === null) problems.push(`could not read "${q.in}" to verify the quote`);
    else if (!normalize(src).includes(normalize(q.text))) problems.push(`quote not found in ${q.in}: "${q.text.slice(0, 60)}"`);
  }

  // A link the judge cannot fetch needs an attached copy (file or capture)
  if (ctx.unreadableLinks.length > 0 && allFiles(item).length === 0) {
    problems.push(`judge likely can't read ${ctx.unreadableLinks.join(", ")}: attach the document or a capture`);
  }

  return { ok: problems.length === 0, problems, warnings };
}
