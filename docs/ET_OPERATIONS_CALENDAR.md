# Eastern Time operational calendar | EJ Health Board

## Current behavior

The NF Operations Health Board uses **US Eastern Time (ET, America/New_York)** for its operational dates. The timezone automatically follows Eastern Standard Time (EST) and Eastern Daylight Time (EDT), without fixed UTC offsets.

The Overview header shows both:
- **ET / New York**: authoritative date for dashboard task health, due/next-review calculations, Reviewed reset, weekly trend grouping and partial daily-sync measures.
- **PH / Manila**: reference date for the user, not a second operational day boundary.

The latest-sync timestamp and Firestore Monitoring sample timestamps also display in ET. The Pomodoro's daily statistics already use ET. External production-planning dates and source-provided date-only ClickUp values remain the dates supplied by those systems; they are not altered by timezone cosmetic shifts.

## Reviewed

When an active red/amber item is marked **Reviewed**, it disappears from the immediate queue until **the next midnight ET (12:00 AM America/New_York)**, whether or not a new ClickUp sync occurs. This is a display-only suppression, not a ClickUp resolution or status change. The header, per-workstream bars, and task review helper include the automatically calculated Manila counterpart:

- During **EST (winter)**, 12 AM ET is **1:00 PM Philippines time (PHT)** on the same ET calendar date.
- During **EDT (summer)**, 12 AM ET is **12:00 PM Philippines time (PHT)** on the same ET calendar date.

The reset time is displayed dynamically with the local Philippine date rather than a fixed offset. Records created before this switch retain their previously saved expiry timestamp until that expiry passes. They are not silently extended or deleted, and future review actions use ET midnight.

## Check-back scheduling

**When should I check back?** now uses seven tap buttons: **Tomorrow, 2 days, 3 days, 1 week, 2 weeks, 1 month, Custom**. Every preset is computed from today's **ET calendar date**, and months clamp to the last valid calendar date. A custom calendar date can be selected after the **Custom** button.

These buttons only stage a preview. Choosing a button or owner does **not** save or send anything. **Confirm follow-up & schedule** remains necessary before the cloud-based action plan changes. It rejects old or invalid days and requests another explicit confirmation if an ET day rollover changes the calculated date while the form is open. The task's actual ClickUp status and health stay unchanged.

## Weekly trends

Trend observations and Monday-start weeks now use ET. **No historical Manila-week event totals are relabeled as ET facts**: the former observation state and archived Manila documents are preserved as legacy history. The first successful ET sync begins a new ET-observed baseline. New ET weekly archives use Firestore document IDs `weeklyHealthHistory/ET_YYYY-MM-DD` so records for the same nominal Monday do not overwrite historical Manila aggregates. The Overview shows the new ET weekly window; it may initially have fewer than the previous 12 weeks of history.

The sync has a one-time `date_calendar_version: ET-v3` cutover marker. On its first sync after the new ClickUp date-only preservation rules, it ignores differences in normalized `due_date` and `delivered_on` values **for the change log only**, because those differences may be produced by timezone conversion rather than an actual ClickUp edit. Status, Waiting On, payment, and other real field changes are still tracked. Date changes resume normal tracking after the next ET-normalized snapshot. Previous historical change-log rows are preserved and not silently deleted.

All five ClickUp sources are still read in full, and the change does not send messages, modify ClickUp, or alter user-specific saved review plans by itself. The server's daily health scoring and status freshness use ET calendar dates. Source date-only fields retain their established ClickUp calendar interpretation, including timestamps encoded at midnight UTC or midnight Manila; the operational ET date does not silently rewrite the date chosen in ClickUp.

## Verification and limits

- `public/review-state.js`: pure next-midnight ET logic and Manila reset caption, including DST transitions.
- `public/action-state.js`: ET calendar day, tomorrow/day/week/month presets.
- `public/board-app.js`, `public/index.html`, `public/styles.css`: dual-zone header, dynamic Reviewed captions, native preset buttons, Confirm safeguard.
- `src/board-core.cjs`, `src/action-metadata.cjs`, workstream normalization, `scripts/sync.mjs`: ET daily scoring while respecting ClickUp date-only fields.
- `src/trend-health.cjs`, `public/trend-view.js`: ET weekly baselines and explicitly labeled legacy Manila snapshots.
- `public/claude-prompts.js`: all five AI review prompts mention the ET convention and Manila counterpart when times matter.
- Regression tests: `tests/review-state.test.cjs`, `tests/eastern-calendar.test.cjs`, `tests/followup-presets.test.cjs`, `tests/et-workday-integration.test.cjs`, `tests/trend-health.test.cjs`.

PWA cache: `nf-focus-shell-20261214-eastern-ops`. Login-only browser interaction and mobile rendering still require on-device confirmation, even if source changes, automated tests and GitHub Pages deployment succeed.
