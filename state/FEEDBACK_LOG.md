# Feedback log

Reproducible issues for the feedback bounty: what, when (UTC), ids.

- 2026-11-25T18:15Z | docs vs API | evidence.md suggests reading the forecast's response, but results never expose the forecaster's odds or the direction moved; entrants cannot tell a below_minimum near-miss from evidence the forecaster already had. A coarse "moved: small/medium/large" band would help calibration. | api:no-forecast
- 2026-11-25T18:15Z | runner | pages such as srf.ch and yougov.com need a real browser to read; the docs could say whether the judge fetches with JavaScript, so entrants know when to attach a capture. | docs:judge-fetch
- 2026-11-25T18:13:13.834Z | slow judging | submission b681574e-226c-43ff-8b91-3de13ac1f9ff (ch-cpi-2026-11) still `queued` 40 min after sending at 2026-11-25T17:33:33.101Z; docs say judging takes a few minutes | slow:b681574e-226c-43ff-8b91-3de13ac1f9ff
- 2026-11-25T18:30Z | market design | Settlement windows end before results can exist. Spain Vox seats market 0x55b0fabfcdf6125415854cc193ecd8cdc75bc382: provisional results must be published "at or before 2026-11-29T14:00:00Z", but Spanish polls close at 20:00 CET (19:00 UTC), so per its own clarification neither outcome can be met. Swiss War Materiel Act 0x191257a08df3a827a9a02fa54926ed9507b4497a and turnout 0x94dbba7c9b44b788a701602ab6d919ff7b7fc38a: official results confirmed by 14:00 UTC (15:00 CET) on a day when Swiss national results usually firm up later in the afternoon. Entrants cannot know whether such markets void, roll forward or settle late. | market:window
