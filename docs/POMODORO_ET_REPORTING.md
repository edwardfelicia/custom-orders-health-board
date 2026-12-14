# Pomodoro statistics: Eastern Time workday

The Pomodoro's visible **Completed today** counter and all four daily statistics now follow **US Eastern Time (America/New_York)**, including automatic EST/EDT transitions. The compact badge beside the timer title shows **N today · ET** from the same source as the Statistics popup.

## Counting rules

- A session counts **only when completed**, using the existing Firestore completion record (`endedAt`, milliseconds since the Unix epoch) and its unique `sessionId`.
- **Focus sessions** count toward today's total and today's focus minutes. Completed short and long breaks have their own counts but do not inflate the focus counter.
- End Session, Pause and unfinished/invalid records do not count. Duplicate session IDs are counted once.
- Today and the seven chart buckets are defined in `America/New_York`. A completed session at 12:10 AM **Manila** belongs to the preceding **ET** day while Eastern Time is still on that date.
- The chart walks ET **calendar dates**, not 24-hour intervals, avoiding duplicate or skipped labels during daylight saving changes.
- When the ET date changes while the dashboard is open, the running widget refreshes the count even if Statistics is closed.
- Until cloud session history is received, the badge shows a dash rather than a potentially misleading zero. Cached history is identified in the popup text and badge tooltip while the server catches up.
- The existing legacy `dateManila` string remains attached to cloud records for compatibility. The ET statistics are derived from `endedAt`, **not** by interpreting legacy date labels or rewriting stored history.

## Scope and limits

The cloud currently provides the **500 most recent completed session documents**, synchronized privately across the signed-in user's devices. This change does not add Firestore queries, documents, writes, billing requirements or new time-zone settings. Other dashboard business-day logic, including the 6 AM Manila Reviewed reset, stays in **Manila time**. This is a reporting-only change to Pomodoro.

The badge and charts use the same pure functions in `public/pomodoro-core.js`, including `easternDay()` and `dailyStatistics()`. They are rendered by `public/pomodoro-app.js`. The service worker cache version is `nf-focus-shell-20261214-pomodoro-et`.

## Verification

Automated tests in `tests/pomodoro-et-stats.test.cjs` cover midnight Manila vs. midnight ET, winter/summer UTC offsets, spring forward, fall back, seven consecutive ET days, duplicate/missing records, break exclusions, minutes and the UI wiring. [GitHub regression 49310478427](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49310478427) passed **311/311**. [GitHub Pages deployment 49310461144](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49310461144) completed successfully.

Signed-in, on-device visual QA has not been independently performed. The user can refresh the PWA and verify the small ET badge near the Pomodoro title and the ET heading and daily chart.
