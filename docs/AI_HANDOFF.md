# AI handoff | NF Operations Health Board

**Checkpoint:** 2026-12-14, Asia/Manila. **Always read GitHub HEAD and actual CI/deploy status.** Commits and deployment status may change. This is a technical checkpoint, not an authorization for new external actions.

## Latest work awaiting verification
- **Focus Waiting / follow up enhancements:** Added a dropdown of Tomorrow / 2 days / 3 days / 1 week / 2 weeks / 1 calendar month / Custom date with an exact date preview, a deliberate **Confirm follow-up & schedule** button and no auto-save on dropdown or owner change. A successful private cloud write of both confirmed values is required before the task moves from Needs my review to Scheduled reviews. The calculation follows the **06:00 Manila workday cutoff** to support shifts after midnight. Existing ClickUp health remains unchanged. Includes pure date and confirmation/failure regression tests and responsive/dark CSS. **Released to GitHub main as `9b58c9d`; the complete Node suite passed 229/229 tests in run `49260317267`, including functional confirmation/error regression checks. Both GitHub Pages workflows succeeded (`49260317433` and `49260314489`). Authenticated live browser interaction is still not independently verified.**
- **Reviewed action suppression:** New marks hide unresolved red/amber tasks until the next **6:00 AM Manila workday boundary**. Midnight and recurring ClickUp syncs do not release them. Scope includes Today/workstream lists, actionable Overview priorities, Focus (including All), and Vicky's top-ten copy. The separate Reviewed group remains; underlying health counts remain unchanged. Personal cloud records gain optional `hiddenUntil` alongside legacy `hiddenSync`/`returnedSync`. Firestore rule deployment is needed before new cloud writes can be confirmed.
- **Weekly health history:** Overview charts only the newest **12** observed Monday-start weeks. The Admin sync preserves normalized aggregates for every observed week in server-maintained protected `weeklyHealthHistory/{weekStart}` documents, with an initial available-week seed. Existing prior baseline cannot be reconstructed. No archival deletion policy is configured. No task IDs, notes or private personal data are included in archive docs.
- **Implementation commit:** `84dfba49` on main. Initial CI run `49254084092` passed 221/222 with one outdated wording assertion; corrected in `ab188973`. Follow-up full CI run `49254358095` passed **222 of 222 tests** and JavaScript syntax/shell checks.
- **Observed service runs:** Firebase rules deployment `49254084262` succeeded; custom Pages `49254084113` and GitHub Pages `49254080740` succeeded for application change `84dfba49`. Later Pages build/deploy `49254353488` succeeded for test/docs revision `ab188973`. Authenticated live PWA behavior is not independently verified.
- **Observed archive write:** GitHub sync `49254084260` succeeded and logged `Weekly health history archived: 1 week(s)`, plus the protected Guild Sheet read of 17 products and 2 source-labeled risks.

## Last verified previous functionality
- On 2026-12-14, GitHub run `49248788371` completed the **Guild production timeline read: 17 products, 2 sheet-labeled risks**. Sheet API and Viewer access were working in that run.
- GitHub Actions external cron-job.org dispatch runs at 4:00 PM (`49240124515`) and 4:30 PM (`49244776196`) Manila time succeeded on 2026-12-14 and were labeled `Origin=external-cron`. This confirms two observed unattended triggers, not a guarantee of all future runs. Native GitHub cron had not emitted observed scheduled runs.
- Previous Guild timeline feature: **212 tests passed** in run `49241794983`; the Pages workflows for `b1d1ae3f` succeeded. Signed-in browser visual status wasn't independently verified.
- Static site, Firebase Auth and protected Firestore source, ClickUp read-only sync, Guild Sheet planning source, Pomodoro and Vicky copy are separate. The dashboard never sends a message or writes ClickUp on its own.

## Must verify for this release
1. Confirm new current `main`, and if code changes, rerun the Node regression suite. The last verified `ab188973` run `49254358095` passed 222/222 tests, including 05:59/06:00 PHT, post-midnight, cloud state and archive coverage.
2. **Firebase rules deploy** success and the new `privateUsers/{uid}/reviews/{id}` `hiddenUntil` rule; no public Firestore access. Check PWA Pages deployments separately, including cache replacement.
3. At runtime: mark a red/amber alert Reviewed, let the ClickUp snapshot refresh, verify the item remains hidden until next 6 AM; verify unhide and Undo across devices. Check red/amber totals remain honest.
4. Confirm a successful full ClickUp sync logs weekly archive update and creates/updates the current Monday's private aggregate document. Check after 13+ weeks that the chart remains 12 weeks while archive docs retain prior weeks. No fabricated historical backfill.
5. Revalidate the automatic cron schedule, protected live Guild sheet, and auth-gated UI as appropriate.

## Guardrails and continuation
- Read `docs/PROJECT_CONTEXT.md`, `docs/DEVELOPMENT_LOG.md` and `docs/NEXT_PHASES.md`, then latest GitHub code/CI before each change. Those docs contain history; treat verified current code as authoritative.
- Only the EJ-authorized sources and destinations; do not use outside account/project profiles or unrelated links. Do not place data, credentials or cloud tokens in this public GitHub repository.
- No ClickUp writes, no automatic messages, no false health clearing, no speculative manufacturing outcomes or ROI.
- Drew's executive dashboard and weekly/monthly management digests remain future work; no automatic sending authorized.
- Historical Gmail link Firestore records were not removed; any data deletion requires separate approval.
- Update this handoff and development log with evidence in the same significant development commit. Distinguish planned, coded, tested, deployed, and verified live.
