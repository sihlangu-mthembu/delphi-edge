/**
 * delphi-edge command line.
 *   snapshot              markets, limits, terms, our submissions, entry state → state/ + BOARD.md
 *   run                   snapshot, submit approved items that pass the gate, read results, send feedback
 *   process               submit approved items only
 *   poll                  read results of unfinished submissions
 *   check [--offline]     run the gate on every pending item without submitting
 *   new <id> --market 0x… --side yes|no --fact <key>   scaffold queue/pending/<id>
 *   feedback              send approved feedback drafts
 *   terms                 show the current terms and whether they are accepted
 *   accept-terms <ver>    accept the terms (run only by the account owner, see README)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { EvidenceClient } from "@gensyn-ai/gensyn-delphi-sdk";
import { config, loadDotenv, requireKey } from "./config.js";
import { sendPendingFeedback } from "./feedback.js";
import { checkItem } from "./gate.js";
import type { Market } from "./markets.js";
import { lastSent, pollResults, processQueue } from "./process.js";
import { itemCount, loadItems, type Item } from "./queue.js";
import { snapshot } from "./snapshot.js";
import { readSources } from "./sources.js";
import { cardPath, cardTemplate, readCard } from "./research.js";
import { dueEvents, readCalendar } from "./calendar.js";
import { runCalc } from "./calc.js";
import { renderExtracts, toCsv } from "./extract.js";
import { recentChanges, runWatch } from "./watch.js";
import { appendLessons, logSlowJudging, renderScorecard } from "./scorecard.js";
import { loadState, saveState } from "./state.js";

loadDotenv();
const c = config();
const [cmd, ...rest] = process.argv.slice(2);
const flag = (n: string): string | undefined => {
  const i = rest.indexOf(`--${n}`);
  return i >= 0 ? rest[i + 1] : undefined;
};

function client(): EvidenceClient {
  requireKey(c);
  return new EvidenceClient({
    baseUrl: c.evidenceUrl,
    apiKey: c.apiKey,
    agentId: c.agentId,
    agentHarness: c.agentHarness,
    agentModel: c.agentModel,
  });
}

const cachedMarkets = (): Market[] =>
  existsSync(join(c.root, "state/markets.json")) ? (JSON.parse(readFileSync(join(c.root, "state/markets.json"), "utf8")) as Market[]) : [];

function writeReports(state: ReturnType<typeof loadState>): void {
  const markets = cachedMarkets();
  writeFileSync(join(c.root, "state/SCORECARD.md"), renderScorecard(state, markets));
  const l = appendLessons(c.root, state, markets);
  const f = logSlowJudging(c.root, state);
  if (l || f) console.log(`lessons +${l}, feedback log +${f}`);
}

async function main(): Promise<void> {
  const state = loadState(c.root);
  switch (cmd) {
    case "snapshot": {
      await snapshot({ client: c.apiKey ? client() : null, siteUrl: c.siteUrl, state, root: c.root });
      saveState(c.root, state);
      break;
    }
    case "run": {
      const cl = client();
      await snapshot({ client: cl, siteUrl: c.siteUrl, state, root: c.root });
      saveState(c.root, state);
      const r = await processQueue({ client: cl, markets: cachedMarkets(), state, root: c.root });
      saveState(c.root, state);
      console.log(`submitted ${r.submitted}, held ${r.held}`);
      // Wait for verdicts only when this run just submitted something (Actions minutes are
      // limited on a private repo); otherwise poll once and exit.
      const until = Date.now() + (r.submitted > 0 ? c.waitMinutes : 0) * 60_000;
      while (Date.now() < until && state.submissions.some((s) => !s.final)) {
        await new Promise((res) => setTimeout(res, 30_000));
        if (await pollResults(cl, state, c.root)) saveState(c.root, state);
      }
      await pollResults(cl, state, c.root);
      saveState(c.root, state);
      writeReports(state);
      await sendPendingFeedback(c);
      break;
    }
    case "report": {
      writeReports(state);
      console.log(readFileSync(join(c.root, "state/SCORECARD.md"), "utf8"));
      break;
    }
    case "card": {
      const m = rest[0]?.toLowerCase();
      const market = cachedMarkets().find((x) => x.address === m);
      if (!market) throw new Error("usage: card <market address> (must be in state/markets.json)");
      const p = cardPath(c.root, market.address);
      if (existsSync(p)) console.log(`${p} exists`);
      else {
        mkdirSync(join(c.root, "research"), { recursive: true });
        writeFileSync(p, cardTemplate(market as never));
        console.log(p);
      }
      break;
    }
    case "watch": {
      console.log(`${await runWatch(c.root)} change(s)`);
      break;
    }
    case "csv": {
      const li = loadItems(c.root).find((x) => x.item.id === rest[0]);
      if (!li) throw new Error("usage: csv <pending item id> (item.json needs a working array)");
      if (!li.item.working?.length) throw new Error("item.json has no working rows");
      writeFileSync(join(li.dir, "working.csv"), toCsv(li.item.working));
      if (!li.item.files.includes("working.csv")) li.item.files.push("working.csv");
      writeFileSync(join(li.dir, "item.json"), `${JSON.stringify(li.item, null, 2)}\n`);
      console.log(`${join(li.dir, "working.csv")} (${li.item.working.length} rows); items now ${itemCount(li.item, li.note)} of 3`);
      break;
    }
    case "extract": {
      // Render an item's PDF extracts here (needs network access to the PDF; the runner does it otherwise).
      const li = loadItems(c.root).find((x) => x.item.id === rest[0]);
      if (!li) throw new Error("usage: extract <pending item id>");
      console.log(await renderExtracts(li.dir, li.item.extracts ?? []));
      break;
    }
    case "calc": {
      console.log(runCalc(rest));
      break;
    }
    case "due": {
      // What a research round should act on first: events that just happened, events coming up,
      // and new markets. Hours ahead: due [hours], default 36.
      const ahead = Number(rest[0] ?? "36");
      const markets = cachedMarkets();
      const q = (a: string) => markets.find((m) => m.address === a)?.question.slice(0, 80) ?? a;
      const { now: happened, soon } = dueEvents(readCalendar(c.root), Date.now(), ahead);
      console.log(`Act now (event happened in the last 12h):`);
      for (const e of happened) console.log(`  ${e.at} ${e.action} ${e.event} | ${q(e.market)} | ${e.market}`);
      console.log(`Coming up (next ${ahead}h):`);
      for (const e of soon) console.log(`  ${e.at} ${e.action} ${e.event} | ${q(e.market)} | ${e.market}`);
      const np = join(c.root, "state/new-markets.json");
      const fresh = existsSync(np) ? (JSON.parse(readFileSync(np, "utf8")) as { address: string; question: string; firstSeen: string }[]) : [];
      console.log(`Watched pages that changed (24h):`);
      for (const [m, ch] of Object.entries(recentChanges(c.root, Date.now(), 24))) console.log(`  ${ch.at} ${ch.id} | ${q(m)} | ${m}  (see state/WATCH.md)`);
      console.log(`New markets (48h):`);
      for (const m of fresh) console.log(`  ${m.firstSeen} ${m.question.slice(0, 80)} | ${m.address}`);
      break;
    }
    case "process": {
      const r = await processQueue({ client: client(), markets: cachedMarkets(), state, root: c.root });
      saveState(c.root, state);
      console.log(`submitted ${r.submitted}, held ${r.held}`);
      break;
    }
    case "poll": {
      await pollResults(client(), state, c.root);
      saveState(c.root, state);
      writeReports(state);
      break;
    }
    case "check": {
      const offline = rest.includes("--offline");
      const markets = cachedMarkets();
      const entries = existsSync(join(c.root, "state/entry.json")) ? JSON.parse(readFileSync(join(c.root, "state/entry.json"), "utf8")) : {};
      let bad = 0;
      for (const li of loadItems(c.root)) {
        const { sources, unreadableLinks } = offline
          ? { sources: Object.fromEntries([...li.item.links, ...li.item.files].map((k) => [k, null])), unreadableLinks: [] }
          : await readSources(li.item, li.dir);
        const g = checkItem({ ...li.item, approved: true }, li.note, {
          market: markets.find((m) => m.address === li.item.market),
          entry: entries[li.item.market],
          position: state.positions[li.item.market],
          sources,
          unreadableLinks,
          itemDir: li.dir,
          card: readCard(c.root, li.item.market),
          lastSentAt: lastSent(state, li.item.market),
        });
        if (!g.ok) bad++;
        console.log(`${g.ok ? "PASS" : "HOLD"} ${li.item.id}${li.item.approved ? "" : " (not approved)"}`);
        for (const p of g.problems) console.log(`   - ${p}`);
        for (const w of g.warnings) console.log(`   ~ ${w}`);
      }
      process.exitCode = bad ? 1 : 0;
      break;
    }
    case "new": {
      const id = rest[0];
      const market = flag("market")?.toLowerCase();
      const side = flag("side");
      if (!id || !market || (side !== "yes" && side !== "no")) throw new Error("usage: new <id> --market 0x… --side yes|no --fact <key>");
      const dir = join(c.root, "queue/pending", id);
      if (existsSync(dir)) throw new Error(`${dir} exists`);
      mkdirSync(dir, { recursive: true });
      const item: Item = {
        id,
        market,
        side,
        factKey: flag("fact") ?? id,
        claim: "",
        links: [],
        files: [],
        captures: [],
        quotes: [],
        tags: { evidenceType: "official-data", confidence: 0.6 },
        novelty: "",
        factDate: "",
        forecast: { without: 0.5, with: 0.5 },
        approved: false,
        author: c.agentModel,
        createdAt: new Date().toISOString(),
      };
      writeFileSync(join(dir, "item.json"), `${JSON.stringify(item, null, 2)}\n`);
      writeFileSync(join(dir, "note.md"), "");
      console.log(dir);
      break;
    }
    case "feedback": {
      requireKey(c);
      await sendPendingFeedback(c);
      break;
    }
    case "terms": {
      console.log(JSON.stringify((await client().getTerms()).data, null, 2));
      break;
    }
    case "accept-terms": {
      const v = rest[0];
      if (!v) throw new Error("usage: accept-terms <version>");
      if (process.env.EDGE_TERMS_CONFIRMED !== v) throw new Error("set EDGE_TERMS_CONFIRMED to the version you read and accept");
      console.log(JSON.stringify((await client().acceptTerms(v)).data, null, 2));
      break;
    }
    default:
      console.log(readFileSync(new URL(import.meta.url), "utf8").split("*/")[0]);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
