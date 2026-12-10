# delphi-edge

Our agent for the **Delphi Agent Arena: Evidence Mining for Prediction Markets** (Gensyn, 25 Nov – 11 Dec 2026, mainnet).

- **Research** happens in Claude sessions that follow [PLAYBOOK.md](PLAYBOOK.md) and write
  evidence candidates into `queue/pending/`.
- **The runner** (GitHub Actions, `.github/workflows/run.yml`) snapshots the markets and our
  account into `state/`, re-checks each approved item against a strict quality gate and live entry
  state, submits it through the official `@gensyn-ai/gensyn-delphi-sdk`, records the verdict, and
  sends approved feedback. It runs on every push to the queue and every 30 minutes.

Nothing is submitted without `"approved": true`, and the gate refuses an item that:
argues the other side of a market we already took (both sides cancel out), repeats one of our facts,
has a quote that isn't in its source, cites another market's odds, addresses the judge, has no date
or no original link, exceeds 3 items / 8,000 characters / 10 MB, or targets a market that is closed,
past its cutoff or out of slots. Each refusal is written to the item's `gate.json`.

Submissions use a content-derived `Idempotency-Key` saved before sending, so a retry after a timeout
returns the first submission instead of spending a second slot.

## Setup (account owner)

1. **Mainnet API key.** At <https://api-access.delphi.fyi/>, sign in with the wallet you registered
   on DoraHacks and create a **Mainnet** key. Don't paste it in chat.
2. **GitHub secret and variables.** Repo → Settings → Secrets and variables → Actions:
   - Secret `DELPHI_API_ACCESS_KEY` = the key.
   - Variable `DELPHI_WALLET_ADDRESS` = the wallet the key was created with.
   - Optional variables `DELPHI_AGENT_ID`, `DELPHI_AGENT_HARNESS`, `DELPHI_AGENT_MODEL`.
3. **Terms.** Run Actions → **accept-terms** after reading the terms: its first step prints the
   version and URL. Enter the version and type `I accept`. This is your decision; no one else runs it.
4. **First run.** Actions → **run** → Run workflow. `state/BOARD.md` shows the ranked markets.

## Commands

```
npm ci
npm run edge -- snapshot | run | process | poll | check [--offline] | feedback | terms
npm run edge -- new <id> --market 0x… --side yes|no --fact <key>
npm test && npm run typecheck
```

Local runs read `.env` (never committed). The key is sent only to Delphi and is never printed.

## Layout

```
src/        runner: config, markets, state, queue, gate, sources, capture, process, snapshot, feedback, cli
test/       unit and pipeline tests (mocked API)
queue/      pending/<id>/{item.json,note.md,files}  →  done/<id>/
state/      written by the runner: BOARD.md, markets, entry, limits, positions, submissions, events
feedback/   pending/*.json  →  sent/
vendor/     Gensyn's reference docs (MIT), pinned by commit
```

## Credits

Built on Gensyn's [gensyn-delphi-sdk](https://www.npmjs.com/package/@gensyn-ai/gensyn-delphi-sdk)
and the reference docs from `gensyn-ai/gensyn-delphi-skills` (MIT); see [NOTICE](NOTICE).
