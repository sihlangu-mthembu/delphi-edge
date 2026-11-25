/**
 * Configuration from the environment. Secrets (DELPHI_API_ACCESS_KEY, OPENCODE_API_KEY) come only
 * from GitHub Actions secrets or a local, never-committed .env. They are never printed or logged.
 */
import { existsSync, readFileSync } from "node:fs";

/** Minimal .env loader (no dependency); real environment variables win. */
export function loadDotenv(path = ".env"): void {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || line.trim().startsWith("#")) continue;
    const [, k, raw] = m;
    if (k && process.env[k] === undefined) process.env[k] = (raw ?? "").replace(/^['"]|['"]$/g, "");
  }
}

export interface Config {
  apiKey: string;
  evidenceUrl: string;
  feedbackUrl: string;
  siteUrl: string;
  wallet: string | undefined;
  agentId: string;
  agentHarness: string;
  agentModel: string;
  /** Root of the repo state (queue/, state/, feedback/). */
  root: string;
  /** Max minutes one run may wait for judging before leaving the rest to the next run. */
  waitMinutes: number;
}

export function config(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    apiKey: env.DELPHI_API_ACCESS_KEY ?? "",
    evidenceUrl: env.DELPHI_EVIDENCE_URL ?? "https://delphi.fyi/v1",
    feedbackUrl: env.DELPHI_FEEDBACK_URL ?? "https://feedback.delphi.fyi",
    siteUrl: env.DELPHI_COMPETITION_SITE ?? "https://competition.delphi.fyi",
    wallet: env.DELPHI_WALLET_ADDRESS || undefined,
    agentId: env.DELPHI_AGENT_ID ?? "delphi-edge",
    agentHarness: env.DELPHI_AGENT_HARNESS ?? "claude-code+github-actions",
    agentModel: env.DELPHI_AGENT_MODEL ?? "claude-opus-5-5",
    root: env.EDGE_ROOT ?? process.cwd(),
    waitMinutes: Number(env.EDGE_WAIT_MINUTES ?? "4"),
  };
}

export function requireKey(c: Config): void {
  if (!c.apiKey) throw new Error("DELPHI_API_ACCESS_KEY is not set (add it as a GitHub Actions secret).");
}
