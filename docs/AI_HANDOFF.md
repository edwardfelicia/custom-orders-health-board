# AI handoff | NF Operations Health Board

**Checkpoint date:** 2026-12-14 (Asia/Manila)
**Checkpoint code revision:** `f63e0bf5b3fe5f05dcfbcd7e340f789f0376ef77` on `main` when this handoff was written.
**Freshness rule:** This SHA is a historical checkpoint, **not** a claim that it is still HEAD. Before acting, fetch current `main`, recent commits, relevant files and check results. If newer commits exist, reconcile and update this file.

## Immediate objective
Complete owner-side Viewer sharing and Actions variable setup for the new **The Guild > Production Timeline** view, then verify first live sync and two unattended cycles. This is distinct from the existing ClickUp mold tracker. Source feed is **not operational until configured**.
Prepare, securely configure and independently verify a dependable externally scheduled ClickUp sync; owner-managed external account and scoped GitHub credential are still required. **Not active as of this checkpoint**.
Verify the new Vicky consolidated top-ten draft action. Drew's executive dashboard and digests remain future work; cross-chat context persists in GitHub.

## Just completed
- Implemented an independent production-planning tab for The Guild from the user-provided Ren Faire'd Google Sheet. The server-side importer uses the existing Firebase service account with Google Sheets **read-only** OAuth scope, and writes only the bounded normalized plan to the protected board snapshot. The UI includes Gantt, source health/risk, boat deadline, arrival, CNY pause, product dates and notes. Existing ClickUp risk totals remain untouched. **This integration is configured off by default** pending explicit owner permission/variable setup; see [GUILD_TIMELINE_SETUP.md](GUILD_TIMELINE_SETUP.md).
- Prepared [EXTERNAL_SYNC_SETUP.md](EXTERNAL_SYNC_SETUP.md) for a 30-minute external cron-job.org POST to the existing GitHub `workflow_dispatch` endpoint. Added an optional `trigger_origin` dispatch label for auditing the source of execution; no private credential, ClickUp business write, new Firebase permission or external service job was created. **User-owned external setup and two unattended successful runs remain outstanding.**
- Extended the Focus Companion's audible alarm for both focus completion and break completion from three short pulses to ten pulses spanning over 3 seconds; aligned vibration and bumped PWA shell cache to deliver the new script. Browser audio permission and foreground/background limits remain unchanged.
- Split GitHub Actions ClickUp sync scheduling into a **new** `.github/workflows/sync-scheduler.yml` (cron :17/:47 Manila) calling the existing `sync.yml` through `workflow_call`. Original sync also retains manual and push triggers. This preserves the existing read-only sync code, private credentials, and shared concurrency lock.
- Addressed a reported pure-white Pages site with a deployment-layout mitigation: the custom GitHub Pages workflow now publishes both a root redirect and the full `public/` app together, matching the repository-root Pages build. This does not establish that the live site is fixed; verify deployed HTTP behavior and browser console.
- Refined the Vicky copy message to omit internal health colors (red/amber). Selection and ranking still use internal health scores; the recipient receives only task titles, workstreams and ClickUp links.
- Added a Vicky attention list copy action in Overview and the Custom Orders Vicky chase group. It generates a polite message with up to ten ranked ClickUp links, with source-backed Vicky assignments; no automatic message sends. Unit tests were added and need verification.
- Removed the Gmail Links feature and its client-side storage, UI, importer and assets; Copy prompt for Custom Orders instructs the AI to use **authorized Gmail search inside its own chat** after reading the exact ClickUp task. Commit: `f63e0bf5`.
- This documentation foundation adds `PROJECT_CONTEXT.md`, `DEVELOPMENT_LOG.md`, `AI_HANDOFF.md` and a contribution checklist. It changes documentation only; it does not modify operations or product behavior.

## Verified at this checkpoint
- **Guild timeline source code:** latest observed `b1d1ae3f38a262d1ee0a3c7c3fbe2fc50ed336e0` on `main`. Full Node test suite **212 passed, 0 failed** in GitHub Actions run `49241794983`; source parsing and JS syntax checks passed.
- **Deployment:** both the custom GitHub Pages workflow `49241794979` and GitHub's Pages build/deploy `49241792708` reported **success** for that revision. The authenticated browser UI was **not** independently verified.
- **Guild live data:** **not active** until the owner sets `GUILD_TIMELINE_SHEET_ID`, shares the exact Sheet with the existing service account, and enables Google Sheets API. No successful Sheets read has been verified.
- Latest code examined prior to these new docs: `f63e0bf5` on `main`.
- GitHub Pages deployment and Firebase rules deployment for `f63e0bf5`: GitHub Actions reported **success**.
- Live browser behavior after that deployment: **not independently verified** in this handoff.
- Full `npm test` run for the handoff/docs change: **not run**. Do not claim green tests from deployment success.
- Historical Firestore Gmail-link documents: **not deleted**.

## Open issues / verification needed
- **Guild tests/publish:** The initial build had two outdated regression assertions and a transient Pages artifact metadata error. Both were resolved or cleared in subsequent runs: 212/212 tests and both Pages deployments succeeded for `b1d1ae3f`. The actual authenticated page still needs visual verification.
- **Guild timeline:** Set `GUILD_TIMELINE_SHEET_ID` as the repository Actions variable and share the exact Timeline Sheet with the existing Firebase service account as Viewer; enable Sheets API if needed. Verify actual first successful read and data in the authenticated app before calling operational. CI tests should be checked after the code commit. Data is not sourced from Google Sheets until these actions are done.
- **ClickUp schedule:** Previously all observed sync runs were push/manual; none had event `schedule` despite an enabled workflow and valid cron. The new dedicated scheduler must actually create `schedule` runs before we can call the automation repaired. A pushed workflow file cannot guarantee that GitHub's scheduler fires. If there are still no scheduled runs, check GitHub Actions account/environment policy and use an explicitly authorized external scheduler if 30-minute reliability is business-critical.
- **Priority:** Verify the live site at `/custom-orders-health-board/` and `/custom-orders-health-board/public/` after the newest Pages deploy. The repository currently has two different Pages publishing mechanisms; the custom workflow layout was normalized but Pages source settings still need owner-level review to select a single publisher. If pure white remains, collect browser Console + Network errors before further changes.
0. Verify Vicky selection tests, clipboard text and live deployment; do not mark tested/deployed without CI or browser evidence.
1. Verify the deployed Custom Orders navigation shows only **Today | History | On-track** and current Copy prompt contains the chat-based Gmail investigation directions (clear old PWA cache only when needed).
2. Run `npm test` and review CI/browser smoke results for the Gmail-removal revision. Record actual results and address failures; do not assume prior runs cover it.
3. Verify live Phase 3 weekly health trend/diagnostic data after a complete successful ClickUp sync, including source freshness.
4. Confirm the GitHub scheduled ClickUp sync actually triggers at the configured `:13` and `:43` minute windows; cron is best effort.
5. Historic `gmailLinks` Firestore data may remain. **No cleanup is authorized by this handoff**; revisit only with explicit approval and a retention/deletion plan.
6. Drew executive view and digests are **future planning**, not authorized to build or distribute by this handoff.

## Next recommended move
Perform a **read-only current-state validation** of latest `main`, latest relevant GitHub Actions, actual deployed UI and Copy prompt, then run appropriate tests if execution is available. Propose fixes only for verified failures. Do not launch unrelated phases.

## How an AI should resume in a new chat
1. Read [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for stable architecture/decisions.
2. Read this handoff, [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md), and [NEXT_PHASES.md](NEXT_PHASES.md).
3. Inspect current `main`, latest commits and changed code; verify whether the checkpoint is obsolete.
4. Distinguish **planned**, **implemented in code**, **tested**, and **deployed/operationally verified**. Do not imply these are interchangeable.
5. State the current objective, constraints, pending issues and next minimal action.
6. If authorized to implement, make minimal changes, test what is possible and **update this handoff and DEVELOPMENT_LOG in the same commit**. Report actual test/deployment status.
7. Never rely on inaccessible prior chats, invented Gmail contents, private records or user profile data outside this project's scope.

## Handoff update template
- Date and current HEAD SHA:
- Goal / current user request:
- Changed files / commit(s):
- Decisions and rejected alternatives:
- Tests run and results (or not run):
- Deployment and source verification (or not verified):
- Outstanding issues / blockers:
- Next precise action:
- Scope or authorization caveats:
