/**
 * Feedback to Gensyn (https://feedback.delphi.fyi). The 5 most useful entries of the competition
 * win USD 250 each, so good reports are worth sending as they happen. Drafts live in
 * feedback/pending/<id>.json and are sent only with "approved": true (max 20 per day).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Config } from "./config.js";

export const AREAS = ["api", "keys", "markets", "judging", "rewards", "docs", "site", "other"] as const;

export interface FeedbackDraft {
  area: (typeof AREAS)[number];
  title?: string;
  text: string;
  marketId?: string;
  submissionId?: string;
  topic?: string;
  approved: boolean;
}

export function validateFeedback(d: FeedbackDraft): string[] {
  const p: string[] = [];
  if (!AREAS.includes(d.area)) p.push(`area must be one of ${AREAS.join(", ")}`);
  if (!d.text || d.text.length > 4000) p.push("text must be 1 to 4,000 characters");
  if (d.area === "judging" && (!d.marketId || !d.submissionId)) p.push("a judging dispute needs marketId and submissionId");
  return p;
}

export async function sendPendingFeedback(c: Config, f: typeof fetch = fetch, log = console.log): Promise<number> {
  const dir = join(c.root, "feedback/pending");
  if (!existsSync(dir)) return 0;
  if (!c.wallet) {
    log("DELPHI_WALLET_ADDRESS is not set; feedback not sent");
    return 0;
  }
  let sent = 0;
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
    const p = join(dir, name);
    const d = JSON.parse(readFileSync(p, "utf8")) as FeedbackDraft;
    if (!d.approved) continue;
    const problems = validateFeedback(d);
    if (problems.length) {
      log(`feedback ${name} held: ${problems.join("; ")}`);
      continue;
    }
    const body: Record<string, string> = { wallet: c.wallet, area: d.area, text: d.text, topic: d.topic ?? "agent-competition-evidence-mining" };
    if (d.title) body.title = d.title;
    if (d.marketId) body.marketId = d.marketId;
    if (d.submissionId) body.submissionId = d.submissionId;
    const res = await f(`${c.feedbackUrl.replace(/\/+$/, "")}/v1/feedback`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": c.apiKey,
        "X-Agent-Id": c.agentId,
        "X-Agent-Harness": c.agentHarness,
        "X-Agent-Model": c.agentModel,
      },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) {
      log(`feedback ${name} failed: ${res.status} ${text.slice(0, 300)}`);
      if (res.status === 429) break;
      continue;
    }
    mkdirSync(join(c.root, "feedback/sent"), { recursive: true });
    writeFileSync(p, `${JSON.stringify({ ...d, sentAt: new Date().toISOString(), response: safeJson(text) }, null, 2)}\n`);
    renameSync(p, join(c.root, "feedback/sent", name));
    log(`feedback ${name} sent`);
    sent++;
  }
  return sent;
}

const safeJson = (t: string): unknown => {
  try {
    return JSON.parse(t);
  } catch {
    return t.slice(0, 500);
  }
};
