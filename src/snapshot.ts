/**
 * Snapshot what the runner can see (markets, our limits, entry state, our submissions) into
 * state/, and write state/BOARD.md: the ranked list of markets to research next.
 * Research sessions read these files instead of calling the API (it is not reachable from them).
 */
import { join } from "node:path";
import type { EntryState, EvidenceClient, SubmissionSummary } from "@gensyn-ai/gensyn-delphi-sdk";
import { writeFileSync } from "node:fs";
import { fetchMarkets, isOpenForEvidence, priority, type Market } from "./markets.js";
import { writeJson, type State } from "./state.js";
import { potLabel, potSignals, readPots, recordPots } from "./history.js";
import { existsSync, readFileSync } from "node:fs";
import { eventLabel, nextEvent, readCalendar } from "./calendar.js";
import { recentChanges, runWatch } from "./watch.js";

/** Rebuild positions from the server's list: it is the truth for slots used and sides taken. */
export function reconcilePositions(state: State, items: SubmissionSummary[]): void {
  for (const s of items) {
    for (const line of s.markets) {
      const m = line.marketAddress.toLowerCase();
      const known = state.submissions.find((r) => r.submissionId === s.id);
      const pos = state.positions[m];
      if (!pos) {
        // A submission we have no record of (sent by hand?). Count the slot; the side is unknown.
        state.positions[m] = { side: known?.side ?? "yes", slotsUsed: 1, factKeys: [], notes: s.note ? [s.note] : [], submissionIds: [s.id] };
        continue;
      }
      if (!pos.submissionIds.includes(s.id)) {
        pos.submissionIds.push(s.id);
        pos.slotsUsed = pos.submissionIds.length;
        if (s.note) pos.notes.push(s.note);
      }
    }
  }
}

const usdc = (base: string | undefined | null): string => (base ? (Number(base) / 1e6).toFixed(2) : "?");

export function renderBoard(markets: Market[], entries: Record<string, EntryState>, state: State, now = Date.now(), root?: string): string {
  const own: Record<string, string[]> = {};
  for (const r of state.submissions) (own[r.market] ??= []).push(r.sentAt);
  const sig = root ? potSignals(readPots(root), own) : {};
  const cal = root ? readCalendar(root) : [];
  const changes = root ? recentChanges(root, now) : {};
  const rows = markets
    .filter((m) => isOpenForEvidence(m, now))
    .map((m) => {
      const e = entries[m.address];
      const used = state.positions[m.address]?.slotsUsed ?? 0;
      const left = e ? e.remainingOnMarket : 3 - used;
      const pot = e ? Number(e.judgementPotRemainingBaseUnits) : null;
      const sg = sig[m.address];
      const ev = root ? nextEvent(cal, m.address, now) : undefined;
      const card = root && existsSync(join(root, "research", `${m.address}.md`)) ? readFileSync(join(root, "research", `${m.address}.md`), "utf8") : "";
      const score = priority(m, {
        now,
        ourSlotsLeft: left,
        potLeft: pot,
        weSubmitted: used > 0,
        skipped: /SKIPPED/.test(card),
        untouched: sg ? sg.drops - sg.ownDrops === 0 : undefined,
        othersLastPaidH: sg?.lastDropAt && sg.drops > sg.ownDrops ? (now - Date.parse(sg.lastDropAt)) / 3.6e6 : null,
        eventH: changes[m.address] ? (Date.parse(changes[m.address]!.at) - now) / 3.6e6 : ev ? (Date.parse(ev.at) - now) / 3.6e6 : null,
        eventHold: changes[m.address] ? false : ev?.action === "submit-after",
      });
      return { m, e, left, ev, ch: changes[m.address], card: card ? (/SKIPPED/.test(card) ? "skipped" : "yes") : "—", score };
    })
    .filter((r) => r.score >= 0)
    .sort((a, b) => b.score - a.score);
  const lines = [
    `# Research board`,
    ``,
    `Updated ${new Date(now).toISOString()}. ${rows.length} markets open to us, best first.`,
    ``,
    `| # | score | yes | cutoff (UTC) | our side | left | judgment pot | pot activity | next event | card | question | market |`,
    `|---|---|---|---|---|---|---|---|---|---|---|---|`,
    ...rows.map((r, i) => {
      const side = state.positions[r.m.address]?.side?.toUpperCase() ?? "—";
      const yes = r.m.yes === null ? "?" : `${Math.round(r.m.yes * 100)}%`;
      const q = r.m.question.replace(/\|/g, "/").slice(0, 110);
      return `| ${i + 1} | ${r.score} | ${yes} | ${r.m.evidenceCutoffAt?.slice(0, 16) ?? "?"} | ${side} | ${r.left} | ${usdc(r.e?.judgementPotRemainingBaseUnits)} | ${potLabel(sig[r.m.address], now)} | ${r.ch ? `GO page changed: ${r.ch.id} (${Math.round((now - Date.parse(r.ch.at)) / 3.6e6)}h ago)` : eventLabel(r.ev, now)} | ${r.card} | ${q} | \`${r.m.address}\` |`;
    }),
    ``,
  ];
  return lines.join("\n");
}

export interface SnapshotDeps {
  client: EvidenceClient | null;
  siteUrl: string;
  state: State;
  root: string;
  /** How many top markets get a live entry-state call (keep well under the call rate). */
  entryLimit?: number;
  log?: (...a: unknown[]) => void;
}

export async function snapshot(d: SnapshotDeps): Promise<{ markets: number }> {
  const log = d.log ?? console.log;
  const markets = await fetchMarkets(d.siteUrl);
  writeJson(join(d.root, "state/markets.json"), markets.map(({ raw, ...m }) => ({ ...m, raw })));
  log(`${markets.length} markets in the competition list`);

  const entries: Record<string, EntryState> = {};
  if (d.client) {
    try {
      writeJson(join(d.root, "state/limits.json"), (await d.client.getLimits()).data);
    } catch (e) {
      log(`limits: ${String(e)}`);
    }
    try {
      writeJson(join(d.root, "state/terms.json"), (await d.client.getTerms()).data);
    } catch (e) {
      log(`terms: ${String(e)}`);
    }
    const all: SubmissionSummary[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 20; page++) {
      try {
        const { data } = await d.client.listSubmissions({ cursor, limit: 100 });
        all.push(...data.items);
        if (!data.nextCursor) break;
        cursor = data.nextCursor;
      } catch (e) {
        log(`list: ${String(e)}`);
        break;
      }
    }
    reconcilePositions(d.state, all);
    writeJson(join(d.root, "state/server-submissions.json"), all);

    const ranked = markets
      .filter((m) => isOpenForEvidence(m))
      .sort((a, b) => priority(b) - priority(a))
      .slice(0, d.entryLimit ?? 25);
    for (const m of ranked) {
      try {
        entries[m.address] = (await d.client.getEntryState(m.address)).data;
      } catch (e) {
        log(`entry-state ${m.address}: ${String(e)}`);
      }
    }
    writeJson(join(d.root, "state/entry.json"), entries);
    const at = new Date().toISOString();
    recordPots(d.root, markets.filter((m) => entries[m.address]).map((m) => ({ at, m: m.address, pot: Number(entries[m.address]!.judgementPotRemainingBaseUnits), yes: m.yes ?? null })));
  }
  try {
    await runWatch(d.root, fetch, Date.now(), log);
  } catch (e) {
    log(`watch: ${String(e)}`);
  }

  // New markets since the last run: untouched pots, worth looking at first.
  const knownPath = join(d.root, "state/known-markets.json");
  const firstRun = !existsSync(knownPath);
  const known: Record<string, string> = firstRun ? {} : JSON.parse(readFileSync(knownPath, "utf8"));
  const at = new Date().toISOString();
  const fresh = markets.filter((m) => !known[m.address]);
  for (const m of fresh) known[m.address] = at;
  writeJson(knownPath, known);
  if (!firstRun && fresh.length) log(`${fresh.length} new market(s): ${fresh.map((m) => m.address).join(", ")}`);
  const recentNew = firstRun ? [] : markets.filter((m) => Date.now() - Date.parse(known[m.address]!) < 48 * 3.6e6 && isOpenForEvidence(m));
  writeJson(join(d.root, "state/new-markets.json"), recentNew.map((m) => ({ address: m.address, question: m.question, firstSeen: known[m.address], cutoff: m.evidenceCutoffAt })));
  const head = recentNew.length
    ? `## New markets (first seen in the last 48h)\n\n${recentNew.map((m) => `- ${known[m.address]!.slice(0, 16)}Z \`${m.address}\` ${m.question}`).join("\n")}\n\n`
    : "";
  const board = renderBoard(markets, entries, d.state, Date.now(), d.root);
  writeFileSync(join(d.root, "state/BOARD.md"), board.replace(/\n\n/, `\n\n${head}`));
  return { markets: markets.length };
}
