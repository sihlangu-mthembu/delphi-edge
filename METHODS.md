# Research methods by market type

Read the section for the market's type before researching. Each lists where facts the forecaster
is **unlikely to have** come from, the calculation to do, and the trap that made earlier items
worthless.

**Lesson from the first verdict (ch-cpi-2026-11, duplicate):** the forecaster already has the
headline release, wire-news prices and the obvious base-effect arithmetic on them. Value comes
from (a) a primary record few people read, (b) a figure published after the forecaster's last
look, or (c) a calculation it cannot do from headlines. Write `item.novelty` with this in mind:
"published today in the FSO detailed table, not in wire coverage" is a reason; "official data" is not.

Calculators: `npm run edge -- calc yoy|trend|undecided` (see `src/calc.ts`).

## Inflation prints (CPI y/y thresholds)

- Do the base effect first: `calc yoy --yoy <last y/y> --base <m/m of the month dropping out>
  --threshold <x>` gives the m/m needed. Compare with the consensus m/m. If consensus sits within
  about 0.1 pt of the needed m/m, the market is a coin flip until earlier data arrives: add a
  `submit-after` calendar entry rather than submitting.
- Earlier data that settles most of the question (publish dates vary; check each month):
  - **Germany (Destatis flash):** the state CPIs (NRW, Bavaria, Baden-Württemberg, Hesse,
    Saxony, Brandenburg) come out the morning of the flash; NRW alone is a strong lead. Check
    whether they land before the market's evidence cutoff.
  - **Turkey (TurkStat):** İTO Istanbul retail prices (1st of the month), Türk-İş Ankara food
    prices (end of month), fuel price changes announced by EPDK/distributors, BOTAŞ gas and
    EPDK electricity tariff changes during the month.
  - **Switzerland (FSO):** the FSO's detailed tables (weights per item, *Gewichtung*), the
    Swiss Federal Office for Housing reference rate (rents, quarterly), heating-oil price series
    published by the FSO itself, cantonal/city indices (e.g. Zurich city CPI where published).
  - **Mexico (INEGI):** the first-half-month INPC (*primera quincena*), released about 9 days
    before the full month: it covers half the month directly.
- Weights matter: a 10% move in an item with 0.5% weight is 0.05 pt. Quote the weight from the
  statistics office's own table, not a news article.
- Trap: headline numbers and oil prices are priced. A regional index, a quincena, or the
  statistics office's own weight table usually is not.

## Labour market (NFP, unemployment rate)

- Primary leads: weekly initial and continuing claims for the survey reference week (the week
  containing the 12th), state-level WARN notices, the Challenger report, ADP (weak predictor of
  the first print), federal and state hiring announcements, strike counts during the reference
  week (BLS strike report), seasonal patterns of the first print vs consensus.
- Canada LFS: provincial data releases and the reference week; EI claims are lagged.
- Trap: consensus figures from news are priced; claims in the reference week vs prior months
  is a calculation it may not do.

## GDP prints and revisions (e.g. Japan second preliminary)

- The second estimate revises the first using the MOF Financial Statements Statistics of
  Corporations (capex) released about a week earlier: compute the capex revision and its GDP
  weight. Private inventories and public investment updates also feed it.
- UK monthly GDP: index of services, production and construction components; earlier ONS
  releases, Purchasing Managers' surveys are weak.
- Trap: the first estimate is priced; the capex survey's implied revision often is not.

## Votes and referendums (Swiss federal votes, turnout)

- Polls: compute the wave-on-wave trend and the undecided split (`calc undecided`); use the
  pollster's own description of opinion formation (gfs.bern reports *Meinungsbildung*).
- **Turnout:** several cantons and cities publish postal/early voting participation before vote
  day (e.g. Geneva and Zurich city publish running participation counts). Compare with the same
  day before past votes of known final turnout. This is rarely in the news.
- Settlement windows: check when official results are confirmed relative to the window.
- Trap: final poll headlines are priced.

## Elections and seat counts

- Seat projections from polls by province (D'Hondt), the pollster's own seat range, the trend
  across the campaign, and historical polling error for the party.
- Settlement window vs poll-close time: check before spending a slot (see the Spain card).
- Trap: the poll average is priced; a province-level seat calculation may not be.

## Parliamentary votes and appointments (Bundestag, Federal Council, budgets, 49.3)

- Primary records: the parliament's agenda (*Tagesordnung*), committee reports and
  recommendations (*Beschlussempfehlung*), plenary calendars, party group decisions, official
  candidate lists and hearings, coalition statements in the record.
- Swiss Federal Council elections: parliamentary group nominations and hearings
  (*Fraktionshearings*), official tickets; past elections' patterns for official candidates.
- France 49.3: the government's statements in the Assemblée record, the PLFSS timetable, the
  number of amendments and the vote calendar.
- Trap: general reporting is priced; the agenda or a committee decision dated today may not be.

## Central bank decisions and dissents

- Speeches and voting records since the last meeting, minutes, the most recent data versus the
  bank's own projections, regional bank presidents' rotation schedule (FOMC voters).
- Trap: market pricing commentary is odds, never evidence.

## Software releases (GitHub tags, Go, Node.js, Bun)

- Primary records: open milestones and their remaining issues, release branches, release PRs
  and changelog drafts, CI on the release branch, the project's stated release cadence and the
  historical gap between tags (`calc trend` on tag dates). Security release pre-announcements
  (Node.js and Go announce them days ahead on their blogs and mailing lists).
- Trap: none of this is news; these markets reward reading the repo carefully.

## Counts and thresholds (Wikipedia article count, downloads, stars)

- Pull the series from the primary API at several dates and fit `calc trend`; compare the
  projected value at the resolution time with the threshold, with the daily variability.
- Trap: a single current value is weak; the projection with its error is the fact.

## Sports and games (chess championship, marathons)

- Official pairings and colours, standings, tiebreak rules, head-to-head records with the same
  colour, course and weather forecasts (marathons: start-time temperature and wind), pacing
  plans announced by organisers, the elite field list.
- Trap: results already reported are priced; the schedule and conditions ahead may not be.

## Standards and IETF processes

- The Datatracker's ballot page, IESG telechat agenda, document history and prior ballot
  positions by the same area directors, last-call comments on the mailing list.
