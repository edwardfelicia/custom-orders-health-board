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
- The operational calendar is **America/New_York** (EST/EDT). Reviewed hides selected alerts until the **next 12:00 AM ET**, shown as **1:00 PM PHT in EST** or **12:00 PM PHT in EDT** on the corresponding Philippine date. Follow-up dates and weekly trends also use ET. Selecting a shortcut or owner is only a draft; Confirm and successful private-cloud persistence are required before scheduling. Neither Reviewed nor planning changes ClickUp task health or task status.
- **Product Roadmap Focus groups by verified ClickUp parent Product task ID.** In the existing Address the next alert window, sibling red/amber roadmap tasks appear as one product review item with a compact linked task table. Blocked, unscored and completed child rows can appear for context from the same read-only synchronized list. A missing parent retains individual-task fallback. Other four sources remain individual-task reviews. Each task keeps its own ClickUp assignee, Waiting On value, dependency, health, status and approval.
- The **Copy Product Review Prompt** instructs an authorized AI task-review conversation to read live parent and child tasks, relevant email and conditional Shopify evidence, avoid duplicate teammate messages, and return only **Status Summary, Recommendation, Drafts and Action Summary**. It does not send communications or perform ClickUp edits. Product-level Reviewed uses one atomic batch of separate private child-review records, and an internal product check-back uses a distinct signed-in user's existing `roadmap:` action ID derived from parent ID and alert signature, preserving all earlier child-level plans. No extra Firebase rules or ClickUp permissions are required.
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
A compact meter immediately below the top app header displays an optional **real** Google Cloud Monitoring storage gauge for the authorized Firebase project's default Firestore database. The sync worker reads metric `firestore.googleapis.com/storage/data_and_index_storage_bytes` server-side with a least-privilege read-only OAuth scope using the existing service account, approximately four times a day when available. It stores only measured bytes/sample time in private Firestore; the browser never accesses Google Cloud Monitoring directly. The UI compares it with the 1 GiB free storage allowance, with 70%/90% warning thresholds, and clearly labels missing or stale readings. Monitoring API and Viewer IAM were already enabled and verified, but the authenticated metric still produced no usable samples, so the meter remains unavailable; do not direct the owner to repeat those setup steps. Never derive a bogus whole-database size from local task JSON or conflate database size with Firestore operations/costs. See `docs/FIRESTORE_STORAGE_MONITOR_SETUP.md`.

## Weekly health history archive
The Overview weekly health chart shows the latest 12 **ET Monday-start weeks**, with new archives in protected `weeklyHealthHistory/ET_YYYY-MM-DD`. One previously archived Manila week (2026-12-14) was audited and its observed event totals merged once into the ET week, preserving the original PHT archive and a rollback document at `internal/etTrendMigrationBackup_20261214`. The merged ET week showed 14 warnings cleared, 11 same-status clears, 8 explicit completions and 195 dependency-blocked (the last is a stock, never summed). Individual timestamps for a few older Guild clearances were unavailable, so this is a weekly-level reconstruction, not exact event-level rebucketing. Only **one historical observed week** exists, not 12 fabricated weeks. No archives are automatically deleted by rolling-window pruning. Aggregates carry no individual private comments or email. See `src/trend-health.cjs`, `src/trend-et-migration.cjs`, `scripts/sync.mjs`, `docs/ET_OPERATIONS_CALENDAR.md` and `firestore.rules`.
