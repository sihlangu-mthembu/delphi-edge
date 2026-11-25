/**
 * Small calculators for research notes. The forecaster reads news well and computes poorly, so a
 * clear calculation on official data is one of the most valuable things a note can carry.
 *
 *   calc yoy --yoy 29.77 --base 0.87 --threshold 30 [--mom 1.09]
 *       Year-on-year rate next month from this month's y/y and the base month's m/m (the month
 *       that drops out). Gives the m/m needed to reach the threshold and, with --mom, the implied y/y.
 *   calc trend --points 2026-11-01=7271000,2026-11-15=7273200 --at 2026-12-10T12:00Z --threshold 7275500
 *       Least-squares line through dated values (counts, stars, downloads); projects to --at.
 *   calc undecided --yes 42 --no 37 --to-yes 0.35
 *       Final yes share of decided votes when the undecided split --to-yes for yes.
 */

export function yoyNext(yoyPct: number, baseMomPct: number, momPct: number): number {
  return ((1 + yoyPct / 100) * (1 + momPct / 100)) / (1 + baseMomPct / 100) * 100 - 100;
}

export function momNeeded(yoyPct: number, baseMomPct: number, thresholdPct: number): number {
  return ((1 + thresholdPct / 100) * (1 + baseMomPct / 100)) / (1 + yoyPct / 100) * 100 - 100;
}

export function trend(points: { t: number; v: number }[], at: number): { value: number; perDay: number } {
  const n = points.length;
  if (n < 2) throw new Error("need at least 2 points");
  const mt = points.reduce((s, p) => s + p.t, 0) / n;
  const mv = points.reduce((s, p) => s + p.v, 0) / n;
  const num = points.reduce((s, p) => s + (p.t - mt) * (p.v - mv), 0);
  const den = points.reduce((s, p) => s + (p.t - mt) ** 2, 0);
  const slope = num / den; // per ms
  return { value: mv + slope * (at - mt), perDay: slope * 86_400_000 };
}

export function undecidedSplit(yes: number, no: number, toYes: number): number {
  const und = Math.max(0, 100 - yes - no);
  const y = yes + und * toYes;
  const n = no + und * (1 - toYes);
  return (100 * y) / (y + n);
}

export function runCalc(args: string[]): string {
  const [kind, ...rest] = args;
  const f = (n: string): string | undefined => {
    const i = rest.indexOf(`--${n}`);
    return i >= 0 ? rest[i + 1] : undefined;
  };
  const num = (n: string): number => {
    const v = Number(f(n));
    if (!Number.isFinite(v)) throw new Error(`--${n} must be a number`);
    return v;
  };
  if (kind === "yoy") {
    const yoy = num("yoy");
    const base = num("base");
    const out: string[] = [];
    if (f("threshold")) out.push(`m/m needed for y/y >= ${f("threshold")}%: ${momNeeded(yoy, base, num("threshold")).toFixed(3)}%`);
    if (f("mom")) out.push(`y/y implied by m/m ${f("mom")}%: ${yoyNext(yoy, base, num("mom")).toFixed(3)}%`);
    return out.join("\n") || "give --threshold and/or --mom";
  }
  if (kind === "trend") {
    const pts = (f("points") ?? "").split(",").filter(Boolean).map((p) => {
      const [d, v] = p.split("=");
      return { t: Date.parse(d!), v: Number(v) };
    });
    const at = Date.parse(f("at") ?? "");
    const r = trend(pts, at);
    const thr = f("threshold") ? ` (threshold ${f("threshold")}: ${r.value >= num("threshold") ? "above" : "below"} by ${Math.abs(r.value - num("threshold")).toFixed(1)})` : "";
    return `projected ${r.value.toFixed(1)} at ${new Date(at).toISOString()}, slope ${r.perDay.toFixed(2)}/day${thr}`;
  }
  if (kind === "undecided") {
    return `final yes share of decided votes: ${undecidedSplit(num("yes"), num("no"), num("to-yes")).toFixed(2)}%`;
  }
  return "usage: calc yoy|trend|undecided … (see src/calc.ts)";
}
