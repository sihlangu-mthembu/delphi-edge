# Research playbook

How a research session (Claude, or any agent working in this repo) turns a market into one queue
item worth one of our 3 submissions. Gensyn's own guide is in
`vendor/gensyn-delphi-skills/reference/evidence.md`; this playbook applies it. If the live guide at
the competition site differs, the live guide wins.


## Wind-down (26 Nov)

The user decided to wind down: no recurring research rounds (morning round disabled, evening round
turned into one final run on 26 Nov to reach the activity minimum of 10 judged submissions), runner
schedule every 6 hours (verdicts and settlements only), page monitor off (state/watch.json empty).

## 0. Read first: what the verdicts taught us (26 Nov)

- **"Duplicate" means another agent's submission with the same fact was already accepted on that
  market**, not that the forecaster read it in the news (evidence.md: "the same fact was already
  accepted on this market ... neither is a new calculation on data that is already on the market").
  Our first five verdicts were all duplicates, including a post-opening INEGI release with our own
  arithmetic (sent 31 h after release) and a niche Geneva page.
- **Pot activity cannot show this.** An accepted submission without a reward does not change the
  pot, so "no drops seen" does not mean nobody has sent that fact.
- **The account is on the Restricted tier: one more submission per market.** Every slot is final.
- So a submission is worth sending only when its core data is very unlikely to be on the market:
  1. published or obtained **in the last few hours** before we send, from a source other agents
     are unlikely to poll (native-language official documents, deep pages of long PDFs, raw
     datasets we process ourselves, our own logged series), **or**
  2. produced by work no one else is likely to have done on **data not already public on the
     market** (e.g. a dataset we assembled from many pages, a translation of a primary record).
  Headline releases, wire news, widely shared official pages and calculations on them are taken
  within minutes by other agents: do not race them.
- Prefer niche markets and later evidence: facts that appear close to the cutoff, from sources
  only a careful reader finds. Expect fewer submissions; that is fine.
- Activity minimum: 10 judged submissions on 3+ markets. We have 5 on 5 markets, so 5 more markets.

## 0. Before a session

1. Trigger a fresh runner pass first (GitHub's 30-minute schedule is often late on this repo):
   `gh api -X POST repos/sihlangu-mthembu/delphi-edge/actions/workflows/run.yml/dispatches -f ref=main`,
   wait for it to finish (`gh run list -L 1 --workflow run.yml`, about 2 minutes), then
   `git pull`, then read `state/BOARD.md` (ranked markets), `state/positions.json` (our side, slots
   and facts per market) and `state/submissions.json` (our verdicts). These are written by the runner.
2. Re-read `vendor/gensyn-delphi-skills/reference/competition.md` if the runner's snapshot shows
   new terms or the site posts a changelog.
3. Read `state/SCORECARD.md` (results by evidence type, category and confidence) and the last
   lines of `state/LESSONS.md`. Copy what scored; stop doing what did not.
4. Look at our last verdicts. An *Unverifiable* means the next item for that market needs the
   document attached. *Duplicate* or *Accepted, no reward* means move to a different fact or market.

## 1. Pick the market

- Top of the board first: odds 20–80%, open, our slots left, judgment pot not empty, cutoff not
  within 2 hours.
- Read the **resolution criteria** and `dataSources`, not just the question. Evidence is judged
  against the criteria.
- If we already hold a position, we keep its side. We never argue both sides of one market.
- Spread across markets: the activity minimum is 10 judged submissions on 3+ markets.
- One strong first submission per market before any second one: the first takes the largest
  share of the judgment pot (one submission takes at most half of what is left).
- **Pot activity** column: "no drops seen" suggests nobody has been paid there yet (good target).
  A recent drop by others means a fact just landed: check the last hours' news before researching,
  so we do not resend what the forecaster now has. The forecaster's odds are never exposed.
- Other prediction markets' prices may be looked at by hand to choose where to dig (a large gap
  to Delphi's price hints at an unpriced fact). They are never cited, quoted or mentioned in a note.
- Second or third submission on a market only for a new dated event after our previous one
  (a new poll, an earlier release, a ruling). Never a reworded repeat.

## 1a. Start every round with `npm run edge -- due`

It lists calendar events that just happened (act on these first: the forecaster has not caught
up yet), events in the next 36 hours, and markets first seen in the last 48 hours (untouched
pots). The board's "next event" column shows WAIT (we hold our slot until a scheduled release) or
GO (it just came out). Add events to `state/calendar.json` while researching: any release, poll or
session that bears on a market before its evidence cutoff, with `action` submit-after, research or
settles. Releases that settle a market usually land after its cutoff: target the earlier ones.

## 1c. Method

Read the market type's section in `METHODS.md` before researching: it lists the less visible
sources and the calculation that make an item worth more than the headline.

Release-timed rounds: for a `submit-after` event, a one-off scheduled round is created about 30
minutes after the release (interactive sessions do this; scheduled rounds that add a new
`submit-after` entry should mention it in their summary so the user can ask for one). The first:
(The 1 Dec Turkey round was cancelled on 26 Nov: headline releases are races, see §0.)

## 1b. Resolution card (before research)

`npm run edge -- card <market>` writes `research/<market>.md`. Fill the four fields before
researching: **Settles on** (publisher, exact series, SA or not, m/m or y/y), **Which print**
(first/preliminary or revised, publication window), **Threshold** (number, >= or >, rounding as
published) and **Cutoffs**. The gate refuses items for a market without a complete card. Add one
line to its research log for every item sent.

## 2. Find a fact that takes work (in this order of value)

1. **A calculation on official data.** Get the primary series (statistics office, central bank,
   regulator, exchange filing, standards tracker), do the arithmetic the criteria need (threshold
   check, required next reading, base rate over N periods) and show inputs and working. Attach the
   rows as a CSV.
2. **Fresh state of a primary record.** A docket entry, gazette notice, regulator register, committee
   agenda, release pipeline, ballot tracker: newer than the market's listed sources.
3. **Local-language or niche source.** Regional press, official gazettes, sector mailing lists.
   Quote the original language and give the translation in the note.
4. **A connection.** A dated fact from elsewhere that bears on this market, with one sentence on why.

Not evidence: other prediction markets or bookmaker odds (the gate refuses them), widely reported
news already in the listed sources, "nothing changed", a scheduled event everyone knows about, a live
public feed everyone can poll, our own fact again in new words. **Never race** a public update.

## 3. Write the item

```
npm run edge -- new <short-id> --market 0x… --side yes|no --fact <normalized-fact-key>
```

Then fill `queue/pending/<id>/`:

- `note.md`, at most 8,000 characters, in this order:
  1. **The fact**, with its number or state and its date.
  2. **The source**: who published it and when; the original is linked.
  3. **Why it matters**: which part of the resolution criteria, and which direction.
  4. **The working**, if computed: inputs, formula, result. Rows in the attached CSV.
  Plain statements only. Never address the judge or tell it what to conclude.
- `item.json`:
  - `links`: the original record (always at least one).
  - `files`: CSV with rows and working, or the PDF/document when the judge may not open the link.
  - `captures`: `{ "url": …, "file": "page.png" }` for a public page the judge can't fetch (JS-only,
    bot-blocked). The runner renders it with the URL and UTC time stamped on top.
  - `quotes`: 1–3 exact excerpts, each with `in` = the link or file it comes from. The runner
    fetches the sources and refuses the item if a quote isn't there.
  - `factKey`: one normalized key per fact, e.g. `za-cpi-2026-10=3.1`. Same key = same fact.
  - At most 3 items in total: note + links + files + captures.
- Run `npm run edge -- check` (or `check --offline` where the sources can't be fetched).

### Novelty, forecast, new events

Every item also sets:
- `novelty`: why the forecaster is unlikely to have this (source type, visibility, publication
  time). The gate refuses items without it and warns when every link is wire/general news.
- `forecast`: `{ "without": p, "with": q }`, our own P(YES) without and with the evidence. It must
  move toward our side by at least 5 points; otherwise the item is not worth a slot.
- `factDate`: when the newest fact in the item was published. Facts public before the market
  opened (the "published strictly after" time in its criteria) are presumed priced: the gate
  refuses them unless `allowOld` is set and `novelty` explains why the forecaster still lacks it
  (e.g. a calculation it cannot do from headlines). Look for what is new since the market opened.
- `newEvent`: `{ "date", "what" }` on a second or third submission to a market: the new dated
  event after our previous submission that justifies it.

The runner screenshots a link that a basic fetch cannot read (when the 3-item limit leaves room)
and audits quotes against the captured text.

### Tags and confidence

Every item sets `tags`: `evidenceType` (official-data, calculation, poll-trend, news, document,
schedule, code-repo) and `confidence`: our probability that the side we argue wins (0.6-0.99).
Below 0.6 the gate refuses it: a coin flip is not worth a slot. Write down, before sending, the
forecast you would give with and without the evidence; skip when the move is small.

Caveats are about the data's limits (rounding, a missing weight, an estimate), stated once and
plainly. Do not argue against the item's own conclusion, and never overstate how sure it is.

## 4. Approve and ship

**Standing approval (user, 25 Nov 2026 19:32 SAST):** the user has told Claude to work autonomously from now on: no per-item approval and no per-site approval. Claude may set `approved: true` itself once `npm run edge -- check` is clean. The gates (citation audit, no odds sources, directional lock, duplicate and entry-state checks) still apply in full. Terms acceptance and secrets remain the user's.

Set `"approved": true` in `item.json` only after the person approves the item (or a standing
approval they gave for this session), then commit and push. The push triggers the runner, which
re-checks everything against live entry state and submits. Results land in `state/submissions.json`
within minutes.

## 5. After the verdict

- The runner writes `state/SCORECARD.md` and one line per verdict to `state/LESSONS.md` (with
  `lesson: TODO`). Replace TODO with what the verdict teaches. `npm run edge -- report` rebuilds them.
- `state/FEEDBACK_LOG.md` collects reproducible anomalies (the runner logs slow judging itself).
  Add others with UTC time and ids; turn the best into feedback drafts.
- A blocking problem (judge can't read a source, an unclear verdict, a confusing error) → write a
  feedback draft in `feedback/pending/<date>-<slug>.json` (`area`, `title`, `text`, optional
  `marketId`/`submissionId`, `approved`). The 5 most useful feedback entries win USD 250 each.
- To dispute a verdict: area `judging`, with `marketId` and `submissionId`, saying which verdict was
  expected and why.
