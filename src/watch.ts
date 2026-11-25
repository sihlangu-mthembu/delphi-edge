/**
 * Page-change monitor. state/watch.json lists official pages/APIs whose change before a market's
 * cutoff can settle it or carry a near-deterministic fact (release lists, ballots, agendas):
 *   [{ "id": "node-index", "market": "0x…", "url": "https://nodejs.org/dist/index.json",
 *      "json": "0.version" }                       // value = a field of a JSON response
 *    { "id": "ietf-ballot", "market": "0x…", "url": "…/ballot/", "match": "Discuss|DISCUSS" }
 *                                                  // value = every regex match in the page text
 *    { "id": "wiki-count", "market": "0x…", "url": "…siteinfo…", "json": "query.statistics.articles",
 *      "series": true }]                           // series: log every value, never alert
 * Each run reads every entry once (one GET, like the judge). A changed value is logged to
 * state/WATCH.md and state/events.jsonl and marks the market GO on the board for 12 hours.
 * Series values go to state/series/<id>.csv for `calc trend`.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { htmlToText } from "./sources.js";
import { logEvent, writeJson } from "./state.js";

export interface WatchEntry {
  id: string;
  market: string;
  url: string;
  /** Dot path into a JSON response, e.g. "0.version" or "query.statistics.articles". */
  json?: string;
  /** Regex (case-insensitive); the value is all matches joined. */
  match?: string;
  /** Record every value as a time series instead of alerting on change. */
  series?: boolean;
  note?: string;
  /** Stop watching after this time (usually the market's cutoff). */
  until?: string;
}

export interface WatchState {
  value: string;
  hash: string;
  checkedAt: string;
  changedAt: string | null;
  error?: string;
}

export function pick(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o === null || o === undefined ? undefined : (o as Record<string, unknown>)[k]), obj);
}

export function extractValue(e: WatchEntry, body: string, contentType: string): string {
  if (e.json) {
    const v = pick(JSON.parse(body), e.json);
    return typeof v === "string" ? v : JSON.stringify(v);
  }
  const text = contentType.includes("html") || /<html/i.test(body.slice(0, 500)) ? htmlToText(body) : body;
  if (e.match) {
    const m = text.match(new RegExp(e.match, "gi"));
    return m ? m.join(" | ") : "";
  }
  return text;
}

export function readWatch(root: string): WatchEntry[] {
  const p = join(root, "state/watch.json");
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as WatchEntry[]) : [];
}

export function readWatchState(root: string): Record<string, WatchState> {
  const p = join(root, "state/watch-state.json");
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as Record<string, WatchState>) : {};
}

/** Markets with a watched change in the last `hours`: market -> latest change. */
export function recentChanges(root: string, now = Date.now(), hours = 12): Record<string, { id: string; at: string }> {
  const entries = readWatch(root);
  const st = readWatchState(root);
  const out: Record<string, { id: string; at: string }> = {};
  for (const e of entries) {
    const s = st[e.id];
    if (!s?.changedAt || e.series || now - Date.parse(s.changedAt) > hours * 3.6e6) continue;
    const m = e.market.toLowerCase();
    if (!out[m] || out[m]!.at < s.changedAt) out[m] = { id: e.id, at: s.changedAt };
  }
  return out;
}

export async function runWatch(root: string, f: typeof fetch = fetch, now = Date.now(), log = console.log): Promise<number> {
  const entries = readWatch(root).filter((e) => !e.until || Date.parse(e.until) > now);
  if (!entries.length) return 0;
  const st = readWatchState(root);
  const at = new Date(now).toISOString();
  let changed = 0;
  for (const e of entries) {
    try {
      const res = await f(e.url, {
        redirect: "follow",
        signal: AbortSignal.timeout(20_000),
        headers: {
          "user-agent": "Mozilla/5.0 (compatible; delphi-edge-watch/1.0)",
          accept: e.json ? "application/json" : "text/html,*/*",
          ...(e.url.startsWith("https://api.github.com/") && process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const value = extractValue(e, await res.text(), res.headers.get("content-type") ?? "");
      if (e.series) {
        const dir = join(root, "state/series");
        mkdirSync(dir, { recursive: true });
        const p = join(dir, `${e.id}.csv`);
        if (!existsSync(p)) appendFileSync(p, "at,value\n");
        appendFileSync(p, `${at},${value}\n`);
        st[e.id] = { value, hash: "", checkedAt: at, changedAt: st[e.id]?.changedAt ?? null };
        continue;
      }
      const hash = createHash("sha256").update(value).digest("hex").slice(0, 16);
      const prev = st[e.id];
      if (prev && prev.hash && prev.hash !== hash) {
        changed++;
        const short = (s: string) => s.replace(/\s+/g, " ").slice(0, 160);
        appendFileSync(join(root, "state/WATCH.md"), `- ${at} | ${e.id} | ${e.market} | ${e.url} | was: ${short(prev.value)} | now: ${short(value)}\n`);
        logEvent(root, { type: "watch_change", id: e.id, market: e.market, url: e.url, now: short(value) });
        log(`watch: ${e.id} changed`);
      }
      st[e.id] = { value: value.slice(0, 2000), hash, checkedAt: at, changedAt: prev && prev.hash && prev.hash !== hash ? at : (prev?.changedAt ?? null) };
    } catch (err) {
      st[e.id] = { ...(st[e.id] ?? { value: "", hash: "", changedAt: null }), checkedAt: at, error: String(err).slice(0, 200) };
    }
  }
  writeJson(join(root, "state/watch-state.json"), st);
  return changed;
}
