/**
 * Research cards: research/<market>.md, written before any item on that market. Its first section
 * is the resolution card: the exact series, which print counts, the threshold and rounding rule,
 * and the cutoffs, so the research models what the market actually settles on.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const CARD_FIELDS = ["Settles on", "Which print", "Threshold", "Cutoffs"] as const;

export const cardPath = (root: string, market: string): string => join(root, "research", `${market.toLowerCase()}.md`);

export function readCard(root: string, market: string): string | null {
  const p = cardPath(root, market);
  return existsSync(p) ? readFileSync(p, "utf8") : null;
}

/** Fields of the resolution card that are missing or left empty. */
export function missingCardFields(card: string): string[] {
  return CARD_FIELDS.filter((f) => {
    const m = card.match(new RegExp(`^\\s*[-*]?\\s*\\**${f}\\**\\s*:\\s*(.*)$`, "mi"));
    const v = m?.[1]?.trim() ?? "";
    return v.length < 3 || /^todo/i.test(v);
  });
}

export function cardTemplate(market: { address: string; question: string; evidenceCutoffAt?: string | null; closeAt?: string | null; resolutionCriteria?: string | null }): string {
  return [
    `# ${market.question}`,
    ``,
    `Market \`${market.address}\``,
    ``,
    `## Resolution card`,
    ``,
    `- Settles on: TODO (publisher, exact series/table, seasonally adjusted or not, m/m or y/y, units)`,
    `- Which print: TODO (first/preliminary print or revised; what if publication is late)`,
    `- Threshold: TODO (exact number, >= or >, rounding as published)`,
    `- Cutoffs: evidence ${market.evidenceCutoffAt ?? "?"}, close ${market.closeAt ?? "?"} (UTC)`,
    ``,
    `## Criteria (from the market)`,
    ``,
    (market.resolutionCriteria ?? "").trim(),
    ``,
    `## Research log`,
    ``,
  ].join("\n");
}
