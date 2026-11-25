/**
 * Submit approved queue items that pass the gate. Safe to run on a schedule:
 *  - the Idempotency-Key is derived from the content and saved before sending, so a retry after
 *    a timeout returns the first submission instead of spending a second slot;
 *  - items that fail the gate stay pending with a gate.json report explaining why;
 *  - positions (side lock, slots used, facts) are updated from every submission that got an id.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { EvidenceApiError, type EntryState, type EvidenceClient, type Submission } from "@gensyn-ai/gensyn-delphi-sdk";
import { renderCaptures } from "./capture.js";
import { renderExtracts } from "./extract.js";
import { checkItem } from "./gate.js";
import type { Market } from "./markets.js";
import { allFiles, itemCount, loadItems, moveToDone, type LoadedItem } from "./queue.js";
import { fileText, readSources } from "./sources.js";
import { readCard } from "./research.js";
import { logEvent, type State, type SubmissionRecord } from "./state.js";

export function idempotencyKeyFor(li: LoadedItem): string {
  const h = createHash("sha256");
  h.update(li.item.market);
  h.update("\0");
  h.update(li.note);
  for (const l of li.item.links) h.update(`\0${l}`);
  for (const f of allFiles(li.item)) h.update(readFileSync(join(li.dir, f)));
  return `de-${li.item.id.slice(0, 40)}-${h.digest("hex").slice(0, 32)}`;
}

export const isFinal = (s: Submission): boolean =>
  s.status === "judged" || s.status === "rejected" || s.status === "unmatched" || (s.status === "failed" && !s.canRetry);

export function applyResult(rec: SubmissionRecord, s: Submission): void {
  rec.status = s.status;
  rec.code = s.code ?? null;
  rec.final = isFinal(s);
  const line = s.markets.find((m) => m.marketAddress.toLowerCase() === rec.market) ?? s.markets[0];
  if (line) {
    rec.verdict = line.verdict;
    rec.reason = line.reason;
    rec.bountyBaseUnits = line.bounty?.amount ?? null;
    rec.bountyState = line.bounty?.state ?? null;
    rec.zeroPayReason = line.zeroPayReason ?? null;
    rec.settlementUpTo = line.settlementUpTo;
  }
}

export const lastSent = (state: State, market: string): string | null =>
  state.submissions
    .filter((r) => r.market === market && r.submissionId)
    .map((r) => r.sentAt)
    .sort()
    .pop() ?? null;

export interface ProcessDeps {
  client: EvidenceClient;
  markets: Market[];
  state: State;
  root: string;
  fetch?: typeof fetch;
  now?: number;
  /** Skip Playwright (tests, or environments without a browser). */
  noCapture?: boolean;
  log?: (...a: unknown[]) => void;
}

export async function processQueue(d: ProcessDeps): Promise<{ submitted: number; held: number }> {
  const log = d.log ?? console.log;
  let submitted = 0;
  let held = 0;
  for (const li of loadItems(d.root, "pending")) {
    const { item } = li;
    if (!item.approved) {
      held++;
      continue;
    }
    if (!d.noCapture && item.captures?.length) {
      try {
        const made = await renderCaptures(li.dir, item.captures);
        if (made.length) log(`captured ${made.join(", ")} for ${item.id}`);
      } catch (e) {
        log(`capture failed for ${item.id}: ${String(e)}`);
      }
    }
    if (item.extracts?.length) {
      try {
        const made = await renderExtracts(li.dir, item.extracts, d.fetch);
        if (made.length) log(`extracted ${made.join(", ")} for ${item.id}`);
      } catch (e) {
        log(`extract failed for ${item.id}: ${String(e)}`);
        logEvent(d.root, { type: "extract_failed", item: item.id, error: String(e).slice(0, 200) });
      }
    }
    let entry: EntryState | undefined;
    try {
      entry = (await d.client.getEntryState(item.market)).data;
    } catch (e) {
      log(`entry-state failed for ${item.market}: ${String(e)}`);
    }
    const { sources, unreadableLinks } = await readSources(item, li.dir, d.fetch);
    // Auto-capture: a link a basic fetch cannot read gets a screenshot + text sidecar, so the judge
    // has a copy and quotes can be audited. Only when the 3-item limit leaves room.
    if (!d.noCapture && unreadableLinks.length && !(item.captures ?? []).length && itemCount(item, li.note) < 3) {
      const url = unreadableLinks[0]!;
      const cap = { url, file: "capture-1.png" };
      try {
        const made = await renderCaptures(li.dir, [cap]);
        if (made.length) {
          item.captures = [cap];
          writeFileSync(join(li.dir, "item.json"), `${JSON.stringify(item, null, 2)}\n`);
          const text = fileText(li.dir, cap.file);
          if (sources[url] === null) sources[url] = text;
          sources[cap.file] = text;
          unreadableLinks.splice(0, 1);
          log(`auto-captured ${url} for ${item.id}`);
          logEvent(d.root, { type: "auto_capture", item: item.id, url });
        }
      } catch (e) {
        log(`auto-capture failed for ${item.id}: ${String(e)}`);
      }
    }
    const gate = checkItem(item, li.note, {
      market: d.markets.find((m) => m.address === item.market),
      entry,
      position: d.state.positions[item.market],
      sources,
      unreadableLinks,
      itemDir: li.dir,
      card: readCard(d.root, item.market),
      lastSentAt: lastSent(d.state, item.market),
      now: d.now,
    });
    writeFileSync(join(li.dir, "gate.json"), `${JSON.stringify({ at: new Date().toISOString(), ...gate }, null, 2)}\n`);
    if (!gate.ok) {
      held++;
      log(`held ${item.id}: ${gate.problems.join("; ")}`);
      logEvent(d.root, { type: "gate_held", item: item.id, problems: gate.problems });
      continue;
    }

    const key = (d.state.idempotency[item.id] ??= idempotencyKeyFor(li));
    const files = allFiles(item).map((f) => new File([readFileSync(join(li.dir, f))], basename(f)));
    let s: Submission;
    try {
      s = (await d.client.submitEvidence({ note: li.note, links: item.links, files, marketAddress: item.market, idempotencyKey: key })).data;
    } catch (e) {
      if (e instanceof EvidenceApiError) {
        log(`refused ${item.id}: ${e.status} ${e.code} ${e.message}`);
        logEvent(d.root, { type: "submit_error", item: item.id, status: e.status, code: e.code, message: e.message, requestId: e.requestId });
        // An error saves nothing and counts nothing; the item stays pending with the reason.
        writeFileSync(join(li.dir, "gate.json"), `${JSON.stringify({ at: new Date().toISOString(), ok: false, problems: [`API ${e.code}: ${e.message}`], warnings: [] }, null, 2)}\n`);
      } else {
        // No answer: it may have arrived. The saved key makes the next run's resend safe.
        log(`no answer for ${item.id}; will resend with the same key`);
        logEvent(d.root, { type: "submit_no_answer", item: item.id, key });
      }
      held++;
      continue;
    }

    const pos = (d.state.positions[item.market] ??= { side: item.side, slotsUsed: 0, factKeys: [], notes: [], submissionIds: [] });
    if (!pos.submissionIds.includes(s.id)) {
      pos.slotsUsed++;
      pos.factKeys.push(item.factKey);
      pos.notes.push(li.note);
      pos.submissionIds.push(s.id);
    }
    const rec: SubmissionRecord = {
      itemId: item.id,
      market: item.market,
      side: item.side,
      factKey: item.factKey,
      idempotencyKey: key,
      submissionId: s.id,
      status: s.status,
      sentAt: new Date().toISOString(),
      final: false,
      category: d.markets.find((m) => m.address === item.market)?.category ?? null,
      evidenceType: item.tags?.evidenceType ?? null,
      confidence: item.tags?.confidence ?? null,
      yesAtSubmit: d.markets.find((m) => m.address === item.market)?.yes ?? null,
      potAtSubmit: entry?.judgementPotRemainingBaseUnits ?? null,
    };
    applyResult(rec, s);
    if (!d.state.submissions.some((x) => x.submissionId === s.id)) d.state.submissions.push(rec);
    logEvent(d.root, { type: "submitted", item: item.id, id: s.id, status: s.status });
    log(`submitted ${item.id} → ${s.id} (${s.status})`);
    moveToDone(d.root, li);
    submitted++;
  }
  return { submitted, held };
}

/** Read results of submissions that are not final yet. */
export async function pollResults(client: EvidenceClient, state: State, root: string, log = console.log): Promise<number> {
  let changed = 0;
  for (const rec of state.submissions.filter((r) => !r.final && r.submissionId)) {
    try {
      const { data } = await client.getSubmission(rec.submissionId!);
      const before = `${rec.status}/${rec.verdict}`;
      applyResult(rec, data);
      if (`${rec.status}/${rec.verdict}` !== before) {
        changed++;
        log(`${rec.itemId}: ${rec.status} ${rec.verdict ?? ""} ${rec.bountyBaseUnits ?? ""} ${rec.zeroPayReason ?? ""}`);
        logEvent(root, { type: "result", item: rec.itemId, status: rec.status, verdict: rec.verdict, reason: rec.reason, bounty: rec.bountyBaseUnits });
      }
    } catch (e) {
      log(`poll failed for ${rec.submissionId}: ${String(e)}`);
    }
  }
  return changed;
}
