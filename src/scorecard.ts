/**
 * Scorecard and logs built from our own results:
 *  - state/SCORECARD.md: every submission with its tags and result, plus averages by evidence type
 *    and market category, so later research copies what the judge rewards;
 *  - state/LESSONS.md: one auto line per final verdict (interpretation is added by hand);
 *  - state/FEEDBACK_LOG.md: reproducible anomalies for the feedback bounty (slow judging so far).
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Market } from "./markets.js";
import type { State, SubmissionRecord } from "./state.js";

const usdc = (b: string | null | undefined): number => (b ? Number(b) / 1e6 : 0);
const pct = (x: number | null | undefined): string => (x === null || x === undefined ? "?" : `${Math.round(x * 100)}%`);

function group(rows: SubmissionRecord[], key: (r: SubmissionRecord) => string): string[] {
  const g: Record<string, SubmissionRecord[]> = {};
  for (const r of rows) (g[key(r)] ??= []).push(r);
  return Object.entries(g)
    .sort((a, b) => b[1].length - a[1].length)
    .map(([k, rs]) => {
      const judged = rs.filter((r) => r.verdict);
      const acc = judged.filter((r) => /accept/i.test(r.verdict ?? ""));
      const paid = judged.filter((r) => usdc(r.bountyBaseUnits) > 0);
      const total = rs.reduce((s, r) => s + usdc(r.bountyBaseUnits), 0);
      return `| ${k} | ${rs.length} | ${judged.length} | ${judged.length ? pct(acc.length / judged.length) : "-"} | ${judged.length ? pct(paid.length / judged.length) : "-"} | ${total.toFixed(2)} | ${judged.length ? (total / judged.length).toFixed(2) : "-"} |`;
    });
}

export function renderScorecard(state: State, markets: Market[], now = Date.now()): string {
  const rows = state.submissions;
  const q = (m: string) => markets.find((x) => x.address === m)?.question.slice(0, 70) ?? m.slice(0, 10);
  const total = rows.reduce((s, r) => s + usdc(r.bountyBaseUnits), 0);
  const judged = rows.filter((r) => r.verdict).length;
  const marketsUsed = new Set(rows.map((r) => r.market)).size;
  const head = `| group | sent | judged | accepted | paid | reward | per judged |\n|---|---|---|---|---|---|---|`;
  return [
    `# Scorecard`,
    ``,
    `Updated ${new Date(now).toISOString()}. ${rows.length} sent, ${judged} judged, on ${marketsUsed} markets. Judgment rewards so far: ${total.toFixed(2)} USDC.e. Activity minimum: 10 judged on 3+ markets.`,
    ``,
    `## By evidence type`,
    ``,
    head,
    ...group(rows, (r) => r.evidenceType ?? "untagged"),
    ``,
    `## By market category`,
    ``,
    head,
    ...group(rows, (r) => r.category ?? "?"),
    ``,
    `## By stated confidence`,
    ``,
    head,
    ...group(rows, (r) => (r.confidence ? (r.confidence >= 0.75 ? ">=75%" : "60-74%") : "?")),
    ``,
    `## Every submission`,
    ``,
    `| sent (UTC) | item | market | side | conf | evidence | yes at send | pot at send | status | verdict | reward | zero-pay | settle up to | reason |`,
    `|---|---|---|---|---|---|---|---|---|---|---|---|---|---|`,
    ...rows.map(
      (r) =>
        `| ${r.sentAt.slice(0, 16)} | ${r.itemId} | ${q(r.market).replace(/\|/g, "/")} | ${r.side} | ${r.confidence ? pct(r.confidence) : "?"} | ${r.evidenceType ?? "?"} | ${pct(r.yesAtSubmit)} | ${r.potAtSubmit ? usdc(r.potAtSubmit).toFixed(2) : "?"} | ${r.status} | ${r.verdict ?? ""} | ${r.bountyBaseUnits ? usdc(r.bountyBaseUnits).toFixed(2) : ""} | ${r.zeroPayReason ?? ""} | ${r.settlementUpTo ? usdc(r.settlementUpTo).toFixed(2) : ""} | ${(r.reason ?? "").replace(/\|/g, "/").replace(/\n/g, " ").slice(0, 160)} |`,
    ),
    ``,
  ].join("\n");
}

/** Append one lesson line per verdict we have not logged yet. Returns how many were added. */
export function appendLessons(root: string, state: State, markets: Market[]): number {
  const p = join(root, "state/LESSONS.md");
  const text = existsSync(p) ? readFileSync(p, "utf8") : "# Lessons\n\n";
  let added = 0;
  for (const r of state.submissions) {
    if (!r.final || !r.submissionId || text.includes(r.submissionId)) continue;
    const q = markets.find((m) => m.address === r.market)?.question.slice(0, 80) ?? r.market;
    appendFileSync(
      p,
      `- ${new Date().toISOString().slice(0, 10)} | ${r.itemId} | ${q} | ${r.side} | ${r.evidenceType ?? "?"} | ${r.verdict ?? r.status} | ${usdc(r.bountyBaseUnits).toFixed(2)} USDC.e${r.zeroPayReason ? ` (${r.zeroPayReason})` : ""} | judge: ${(r.reason ?? "").replace(/\n/g, " ").slice(0, 200)} | lesson: TODO | ${r.submissionId}\n`,
    );
    added++;
  }
  return added;
}

/** Log submissions that have waited too long for a verdict (once each). */
export function logSlowJudging(root: string, state: State, now = Date.now(), minutes = 30): number {
  const p = join(root, "state/FEEDBACK_LOG.md");
  const text = existsSync(p) ? readFileSync(p, "utf8") : "# Feedback log\n\nReproducible issues for the feedback bounty: what, when (UTC), ids.\n\n";
  if (!existsSync(p)) writeFileSync(p, text);
  let added = 0;
  for (const r of state.submissions) {
    if (r.final || !r.submissionId || !r.sentAt) continue;
    const waited = (now - Date.parse(r.sentAt)) / 60000;
    const tag = `slow:${r.submissionId}`;
    if (waited < minutes || text.includes(tag)) continue;
    appendFileSync(p, `- ${new Date(now).toISOString()} | slow judging | submission ${r.submissionId} (${r.itemId}) still \`${r.status}\` ${Math.round(waited)} min after sending at ${r.sentAt}; docs say judging takes a few minutes | ${tag}\n`);
    added++;
  }
  return added;
}
