/**
 * The competition market list (https://competition.delphi.fyi/markets.json) and market ranking.
 * The JSON has more fields than we type here; unknown fields are kept in `raw` and never dropped.
 */

export interface Market {
  address: string;
  question: string;
  status: string;
  category: string | null;
  /** YES probability 0..1 (forecaster if published, else market odds). */
  yes: number | null;
  closeAt: string | null;
  evidenceCutoffAt: string | null;
  resolutionCriteria: string | null;
  dataSources: string[];
  raw: Record<string, unknown>;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);

function pickYes(r: Record<string, unknown>): number | null {
  const cands: unknown[] = [
    (r.forecaster as Record<string, unknown> | undefined)?.yes,
    r.forecasterYes,
    r.forecasterProbability,
    (r.odds as Record<string, unknown> | undefined)?.yes,
    r.yes,
  ];
  for (const c of cands) {
    const n = typeof c === "string" ? Number(c) : c;
    if (typeof n === "number" && Number.isFinite(n)) return n > 1 ? n / 100 : n;
  }
  return null;
}

export function normalizeMarket(r: Record<string, unknown>): Market | null {
  const address = str(r.address) ?? str(r.marketAddress) ?? str(r.id);
  if (!address || !/^0x[0-9a-fA-F]{40}$/.test(address)) return null;
  const ds = r.dataSources ?? r.sources ?? [];
  return {
    address: address.toLowerCase(),
    question: str(r.question) ?? str(r.title) ?? "(no question)",
    status: str(r.status) ?? "unknown",
    category: str(r.category),
    yes: pickYes(r),
    closeAt: str(r.closeAt) ?? str(r.closesAt) ?? str(r.closeTime),
    evidenceCutoffAt: str(r.evidenceCutoffAt) ?? str(r.evidenceCutoff),
    resolutionCriteria: str(r.resolutionCriteria) ?? str(r.resolution) ?? str(r.description),
    dataSources: Array.isArray(ds) ? ds.map((d) => (typeof d === "string" ? d : JSON.stringify(d))) : [],
    raw: r,
  };
}

export function parseMarketList(body: unknown): Market[] {
  const list = Array.isArray(body) ? body : ((body as { markets?: unknown[] })?.markets ?? []);
  return list.map((m) => normalizeMarket(m as Record<string, unknown>)).filter((m): m is Market => m !== null);
}

export async function fetchMarkets(siteUrl: string, f: typeof fetch = fetch): Promise<Market[]> {
  const res = await f(new URL("/markets.json", siteUrl).toString(), { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`GET /markets.json failed: ${res.status}`);
  const ct = res.headers.get("content-type") ?? "";
  if (!ct.includes("json")) return []; // before launch /markets redirects to the leaderboard
  return parseMarketList(await res.json());
}

/** When the market opened to the forecaster: the "published strictly after" time in its criteria. */
export function openedAt(m: Pick<Market, "resolutionCriteria">): string | null {
  const r = (m.resolutionCriteria ?? "").match(/strictly after (\d{4}-\d\d-\d\dT[\d:.]+Z)/);
  return r ? r[1]! : null;
}

export const isOpenForEvidence = (m: Market, now = Date.now(), marginMs = 2 * 60_000): boolean =>
  m.status.toLowerCase() === "open" && (m.evidenceCutoffAt === null || Date.parse(m.evidenceCutoffAt) - marginMs > now);

/**
 * Research priority (higher first). Follows Gensyn's guidance: prefer 20–80% odds, a readable
 * named source, enough time before cutoff, our own slots left, and judgment pot remaining.
 */
export function priority(
  m: Market,
  ctx: {
    now?: number;
    ourSlotsLeft?: number;
    potLeft?: number | null;
    /** We already sent one here: second submissions only for new events. */
    weSubmitted?: boolean;
    /** Our research card says SKIPPED (coin flip or unusable). */
    skipped?: boolean;
    /** No other entrant has been paid here as far as we have seen. */
    untouched?: boolean;
    /** Hours since another entrant was last paid here. */
    othersLastPaidH?: number | null;
    /** Hours to our next calendar event for this market (negative = it just happened). */
    eventH?: number | null;
    /** That event is a "submit-after" hold. */
    eventHold?: boolean;
  } = {},
): number {
  const now = ctx.now ?? Date.now();
  if (!isOpenForEvidence(m, now)) return -1;
  if ((ctx.ourSlotsLeft ?? 3) <= 0) return -1;
  let s = 0;
  const p = m.yes;
  if (p !== null) s += p >= 0.2 && p <= 0.8 ? 40 - Math.abs(p - 0.5) * 40 : 5; // most uncertain = most to add
  else s += 15;
  if (m.dataSources.length > 0) s += 10;
  if (m.evidenceCutoffAt) {
    const hours = (Date.parse(m.evidenceCutoffAt) - now) / 3.6e6;
    s += hours < 2 ? -20 : hours < 48 ? 15 : hours < 24 * 7 ? 10 : 5;
  }
  if (ctx.potLeft !== undefined && ctx.potLeft !== null) s += ctx.potLeft > 0 ? Math.min(20, ctx.potLeft / 1e6) : -30;
  s += (ctx.ourSlotsLeft ?? 3) * 3;
  if (ctx.weSubmitted) s -= 15; // first submission everywhere before seconds
  if (ctx.skipped) s -= 30;
  if (ctx.untouched) s += 8; // nobody paid yet: the early half-pot share is still there
  if (ctx.othersLastPaidH !== undefined && ctx.othersLastPaidH !== null && ctx.othersLastPaidH < 6) s -= 5; // a fact just landed
  if (ctx.eventH !== undefined && ctx.eventH !== null) {
    if (ctx.eventHold && ctx.eventH > 0) s -= 20; // hold until the event
    else if (ctx.eventH <= 0 && ctx.eventH > -12) s += 25; // it just happened: act now
    else if (ctx.eventH > 0 && ctx.eventH < 48) s += 8;
  }
  return Math.round(s * 10) / 10;
}
