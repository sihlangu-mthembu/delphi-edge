# Feedback log

Reproducible issues for the feedback bounty: what, when (UTC), ids.

- 2026-11-25T18:15Z | docs vs API | evidence.md suggests reading the forecast's response, but results never expose the forecaster's odds or the direction moved; entrants cannot tell a below_minimum near-miss from evidence the forecaster already had. A coarse "moved: small/medium/large" band would help calibration. | api:no-forecast
- 2026-11-25T18:15Z | runner | pages such as srf.ch and yougov.com need a real browser to read; the docs could say whether the judge fetches with JavaScript, so entrants know when to attach a capture. | docs:judge-fetch
- 2026-11-25T18:13:13.834Z | slow judging | submission b681574e-226c-43ff-8b91-3de13ac1f9ff (ch-cpi-2026-11) still `queued` 40 min after sending at 2026-11-25T17:33:33.101Z; docs say judging takes a few minutes | slow:b681574e-226c-43ff-8b91-3de13ac1f9ff
