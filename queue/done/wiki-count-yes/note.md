**The fact.** English Wikipedia's article count (`query.statistics.articles` from the siteinfo API) was 7,269,616 at 2026-11-26 17:51 UTC. That leaves 5,884 articles to the 7,275,500 threshold, with 13.76 days to the resolution query (2026-12-10 12:00 UTC). The required pace is 427.7 net new articles per day. The count has recently grown faster than that:

- **Last 22.75 hours (our own log of the API, 16 readings):** 7,269,191 at 2026-11-25 19:06 UTC to 7,269,616 at 2026-11-26 17:51 UTC, +425, or **448.3 per day**.
- **Last 12 months:** Wikipedia's "Size of Wikipedia" page gives 7,098,548 articles as of 1 December 2025. Growth to 7,269,616 over 360.74 days is +171,068, or **474.2 per day**.

**The source.** The readings are from the siteinfo API named in the resolution criteria, logged by our runner at the times shown in the attached CSV. The 1 December 2025 figure is from the "Size of Wikipedia" project page (linked mirror).

**Why it matters.** The market resolves YES if the API shows ≥ 7,275,500 at 2026-12-10 12:00 UTC. The required 427.7 per day is 90.2% of the 12-month pace and 95.4% of the pace logged over the last day. At those rates the count reaches 7,276,139 (12-month pace) or 7,275,783 (logged pace) at the resolution time: above the threshold in both cases, by about 640 and 280 articles.

**The working** (rows in the attached CSV):
- gap = 7,275,500 − 7,269,616 = 5,884
- days = 2026-12-10T12:00Z − 2026-11-26T17:51Z = 13.76
- required = 5,884 / 13.76 = 427.7 per day
- logged pace = (7,269,616 − 7,269,191) / 22.75 h × 24 = 448.3 per day
- 12-month pace = (7,269,616 − 7,098,548) / 360.74 d = 474.2 per day

**Limits of the data.** The margin is modest: the count is net of deletions, and daily growth varies with the hour and the day of the week. Our log covers less than one day and is uneven by hour (the 09:21–17:51 UTC stretch ran at about 424 per day). A two-week stretch near 90% of the yearly pace would bring the count to about the threshold.
