# Project context | NF Operations Health Board

Last reviewed: 2026-12-14. This file is stable architecture and decision context, **not** a live deployment report. For current status read [AI_HANDOFF.md](AI_HANDOFF.md) and verify the actual GitHub branch, commits and CI.

## What this project is
A read-only operational health and action-triage dashboard for the explicitly authorized Norse Foundry ClickUp workstreams. It does not independently establish customer, payment or production facts. Source verification is necessary before interpreting alerts or proposing changes. The source repository is public; customer information, credentials, email content and operational snapshots must never be committed.

## Architecture and source of truth
- `public/`: static browser app published by GitHub Pages, including an installable PWA, focus timer and accessible light/dark UI.
- `src/` and `scripts/sync.mjs`: ClickUp read-only adapters and scheduled sync, with snapshot/trend writes to authenticated Firestore.
- `firestore.rules`: per-user private planning/preferences/session permissions and protected board data. Rules need deployment and verification, not merely a repository commit.
- `tests/` and `.github/workflows/`: unit, browser and integration checks, scheduled read-only sync and deployments.
- **ClickUp is authoritative for task status and operational facts**. Firestore stores a protected dashboard snapshot and the signed-in user's separate planning/Reviewed/focus state; the dashboard does not edit ClickUp.
- No inference from a task warning to client delinquency, production failure, late shipment, unpaid invoice or verified savings.

## Current workstreams and priority
1. The Guild / Mold & Sample Tracker, list `901329093756` (temporary workstream).
2. Custom Orders / New Custom Orders, list `901327795187`.
3. Product Roadmap / New Product Roadmap, list `901328341270` (dependency- and launch-cohort-aware).
4. Improvement Initiatives, list `1400670000001914`.
5. Ad Hoc Tasks, list `901327827443`.

Within a workstream, the health/action queue prioritizes red then amber, then applicable due/review date. Health severity definitions remain workstream-specific. Roadmap Target Launch is a cohort, not an exact shipment/launch deadline. Parked items and completed tasks are treated separately. Review/next-action scheduling does not erase red or amber warnings.

## Product choices that should survive chat resets
- The dashboard stays **read-only toward ClickUp** and does not send email, notify Drew, approve production, or edit the Playbook.
- Every task may have a **Copy prompt** for an appropriately authorized ChatGPT/Claude conversation. For Custom Orders, that AI should open the exact ClickUp task, derive verified identifiers and search relevant Gmail conversations **within that chat's own authorized Gmail access**. It must disclose missing access. The Health Board itself has **no Gmail links tab, thread database, CSV thread import or Gmail OAuth**. See removal commit `f63e0bf5`.
- Existing historic private `gmailLinks` Firestore documents, if any, are not removed simply by removing UI/client and security rules. Deleting them requires separately authorized, verified cleanup.
- Custom Orders follow Playbook-specific stages, nuanced payment gates and **30-day Delivered On** closeout checks. An unresolved Issue is active and red; proposed remedies require Drew's approval. Do not auto-abandon a client or invent approvals.
- The cloud-backed Reviewed state stays hidden until the next 6:00 AM Asia/Manila workday boundary, not midnight or the next successful sync. Focus follow-up scheduling uses the same 6 AM workday boundary. Selecting a shortcut date or owner is a draft until the user explicitly presses Confirm; only successful cloud persistence removes the task from Needs my review. Neither changes operational health.
- Gmail evidence, ClickUp comments and customer correspondence must be read through an explicitly authorized source in the relevant chat, never assumed available from a copied link or dashboard metadata.

## Scope, authorization and security
Keep work strictly scoped to this EJ project and the explicitly linked repository. Other external accounts, repositories, Drive documents, or conversations are not silently in scope. Do not put private email bodies, customer addresses, credentials, secrets, internal documents or proprietary data into this public repo. Do not expand source access or write to external services without specific authorization. In AI development, propose source changes separately from business writes and communications.

## Where to look first
- [AI_HANDOFF.md](AI_HANDOFF.md): concise current checkpoint, blockers and next step.
- [NEXT_PHASES.md](NEXT_PHASES.md): detailed implemented features, future plans and known verification gaps. Some historical sections retain obsolete phase wording; prefer the explicitly current notes and inspected code.
- [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md): chronological decision/implementation history.
- [../README.md](../README.md): setup, deployment and usage details. Cross-check older descriptions against current code.

## Guild production planning sheet
The Guild has two independent, source-labeled views: (1) the existing ClickUp Mold & Sample Tracker (task health) and (2) a read-only Google Sheet production planning timeline. The second requires a GitHub Actions `GUILD_TIMELINE_SHEET_ID` repository variable and Viewer sharing with the existing Firebase service account; it is never fetched directly from the browser or made public. This is a planning model: boat/arrival dates, CNY pause, sheet risk and notes are not verified factory promises and never alter the five-list ClickUp health totals. See `src/guild-timeline.cjs`, `public/guild-timeline-view.js` and `docs/GUILD_TIMELINE_SETUP.md`.

## Firestore storage visibility
A compact meter immediately below the top app header displays an optional **real** Google Cloud Monitoring storage gauge for the authorized Firebase project's default Firestore database. The sync worker reads metric `firestore.googleapis.com/storage/data_and_index_storage_bytes` server-side with a least-privilege read-only OAuth scope using the existing service account, approximately four times a day when available. It stores only measured bytes/sample time in private Firestore; the browser never accesses Google Cloud Monitoring directly. The UI compares it with the 1 GiB free storage allowance, with 70%/90% warning thresholds, and clearly labels missing or stale readings. First-time administrator activation may require enabling Cloud Monitoring API and granting Monitoring Viewer to the existing sync service account. Never derive a bogus whole-database size from local task JSON or conflate database size with Firestore operations/costs. See `docs/FIRESTORE_STORAGE_MONITOR_SETUP.md`.

## Weekly health history archive
The Overview weekly health chart shows only a rolling 12 Monday-start Manila weeks. The successful sync additionally writes aggregate per-week summaries into `weeklyHealthHistory/{weekStart}` in protected Firestore; weeks older than the visible 12 are not deleted. The initial rollout seeds up to the 12 already observed weeks once; all future weeks accumulate as separate documents. Historical data predating the first full-observation baseline cannot be reconstructed. Archive documents contain no individual task IDs or private comments. The server maintains `internal/syncState.trend_state` with only the rolling observation window and current episode state. See `src/trend-health.cjs`, `scripts/sync.mjs`, `public/trend-view.js` and `firestore.rules`.
