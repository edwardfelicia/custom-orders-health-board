# Sync JSON growth monitor | Scoped fallback

**Purpose:** Give the owner an early warning when the dashboard's own synchronized JSON is growing quickly, without pretending that it measures Firestore's total stored data.

## What it measures

Every successful `npm run sync` already rebuilds two Firestore documents:

- `board/current`, a protected snapshot of the dashboard for the approved signed-in owner.
- `internal/syncState`, the protected server-only operating snapshot.

Immediately before writing them, the worker records `Buffer.byteLength(JSON.stringify(...))` for those two document payloads, **excluding the growth monitor's own summary and history fields**. The displayed **Sync JSON (partial)** value is the sum of those two measured UTF-8 lengths.

This is **not** a billable Firestore storage figure. It excludes indexes, weeklyHealthHistory archives, the per-user planning collections, backups, document overhead and any other Firestore data. Never compare it to the 1 GiB stored-data allowance, invent percentages of that allowance, or imply that it can prevent all Firestore charges.

The original Firestore storage gauge remains visibly **Not connected** until an authoritative storage-byte metric is actually obtained. The Guild production sheet, ClickUp task status, review states, and Pomodoro data are unaffected.

## Data collection and growth signals

- **Collection:** Runs during the existing authorized synchronization, without new Firestore API reads, collection scans, documents, or extra writes. Only the same two existing snapshots are updated.
- **History:** Keeps at most one size sample per Asia/Manila calendar day in the existing `internal/syncState.sync_json_history`. A repeated sync on the same day replaces that day's sample. Historical records are limited to **35 calendar days**.
- **Baseline:** The most recent genuine observation at least 7 but no more than 10 days old. If none exists, the UI says **7-day baseline building**. Historical samples are never invented.
- **Warning:** Total synchronized JSON rises at least **25% and 64 KiB** from the baseline.
- **Critical:** Total synchronized JSON rises at least **50% and 128 KiB** from the baseline.
- **Normal:** Valid comparison without those material growth thresholds. A decrease is not an alert.
- **Stale:** If a measurement is over 24 hours old, the UI indicates staleness instead of presenting it as current.

Warnings are **information only**. They do not remove data, send messages, change ClickUp, or adjust Firebase billing.

## How to read the header

The always-visible header strip has two different indicators:

1. **Firestore storage:** Authoritative project storage gauge, currently unavailable. The Firebase Usage link remains available.
2. **Sync JSON (partial):** Actual measured JSON bytes for the two sync documents and the percentage change since the historical comparison day, once a baseline exists.

The percentage is **change relative to the prior sync JSON size**, not percent of the Firestore free storage allowance. Hover over the Sync JSON value for the exclusions.

## Verification checkpoint, December 14, 2026

- The first confirmed post-release GitHub Actions [sync run 49279437604](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49279437604) logged **336,393 JSON bytes**, `growth level: baseline`, and `comparison: collecting baseline`. ClickUp read-only sync and weekly health archive writing both completed.
- The regression suite [run 49279723461](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49279723461) reported **265 tests passed, 0 failed**, including growth thresholds, missing baselines, history bounds, text-only UI rendering, and integration checks.
- Passing Node tests and GitHub Actions do **not** verify the appearance in an authenticated live browser. On the deployed PWA, open the signed-in header, refresh the app if necessary, and verify Sync JSON (partial) has a size and baseline message while Firestore storage still says Not connected.

**Future options:** If Google later makes the total Firestore storage metric available for this project, reconnect the authoritative gauge. Never replace it with Sync JSON or overwrite its stored-meter fields.
