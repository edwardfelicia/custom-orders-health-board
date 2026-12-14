# Development log | NF Operations Health Board

This is a **curated, append-only record of significant decisions**, not an exhaustive commit history. Each entry cites code/commit evidence. If the current deployed app disagrees, verify the live workflow and add a later correction; do not rewrite historical entries as if a future feature existed earlier. Keep customer data and secrets out of this public file.

## 2026-12-14: Verify Monitoring IAM identity and safe HTTP 403 details
- The user showed the **saved IAM project principal** `firebase-adminsdk-fbsvc@custom-orders-mgmt-dashboard.iam.gserviceaccount.com` with Monitoring Viewer; nevertheless manual workflow [49269676932](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49269676932) still returned Cloud Monitoring **403**.
- Commit `ce3ed670` added safe diagnostics that log only whether the GitHub service-account email matches that exact Firebase Admin identity and a validated Cloud Monitoring error reason token, never JWTs, raw response messages or private keys. CI [49270142648](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49270142648) passed **249/249**.
- GitHub push-triggered sync [49270142607](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49270142607) showed **identity match: true** but `Monitoring access denied (403; reason=UNSPECIFIED)`. ClickUp read-only sync succeeded. Thus do not adjust the already verified IAM identity blindly; next verify Cloud Monitoring API is enabled in this same project, allow for propagation if just enabled, and investigate safely if 403 persists.

## 2026-12-14: Manual storage monitor verification and persistent 403
- **User actions:** User reported Cloud Monitoring API enabled and Monitoring Viewer added. Manual `workflow_dispatch` run `49268255541` succeeded for operational sync but skipped rechecking storage under the existing one-hour retry cooldown.
- **Fix:** Commit `ac7157e9` passes `TRIGGER_ORIGIN` to the worker and bypasses cache backoff for deliberate manual workflow dispatches and main-branch source pushes. The external cron remains rate-limited. Node regression run `49268654801` passed **248/248**.
- **Live evidence:** Automatic push run `49268654800` completed ClickUp sync, attempted the storage-monitor query, and **still received HTTP 403**. A green sync workflow does not mean storage monitoring is connected; the top bar correctly remains **Not connected** until a successful metric sample is observed.
- **Next setup check:** Confirm that the Monitoring Viewer role is assigned to the actual `FIREBASE_SERVICE_ACCOUNT` principal in the same Firebase/Cloud project and that the Cloud Monitoring API is enabled. IAM changes may take time to propagate. Never log or disclose the JSON key.

## 2026-12-14: Small top-of-dashboard Firestore storage bar
- **User request:** Show a minimal progress bar near the top of the operations dashboard indicating saved database storage so the user can notice growth early, without adding another busy statistics panel.
- **Architecture:** The GitHub read-only sync optionally queries Cloud Monitoring `firestore.googleapis.com/storage/data_and_index_storage_bytes` for this project's default Firestore database using the existing Firebase Admin SDK service account with `monitoring.read` OAuth. A bounded value and timestamp are stored privately in the synced board snapshot. Poll every six hours on success, retry hourly on failure; monitoring failures do not block five-list ClickUp sync. Never scan all documents for a fake storage estimate.
- **UI:** Slim strip below header, formatted storage used out of the **1 GiB free storage allowance**, warning colors starting at 70% and red at 90%, a link to Firebase usage, clear unknown/stale states with no fictional percentage, dark/mobile responsive styles. The metric measures data+indexes, not document traffic, billing charges, backups or other services.
- **Activation:** Cloud Monitoring API and Monitoring Viewer IAM permission might need enabling for existing GitHub Actions service account. Read-only monitoring does not change Firestore Security Rules, create a new secret, or expose customer data. See `docs/FIRESTORE_STORAGE_MONITOR_SETUP.md`.
- **Verification:** Implementation `b4869d6f` initially failed 1 of 247 regressions due to an outdated Pomodoro service-worker version assertion only; test was made release-name-independent in follow-up `7f6db2a0`. GitHub Actions `49266892503` then passed **247/247 Node tests** and static/syntax checks. Custom Pages publish `49266740115` and Pages build `49266738139` succeeded for implementation. The first actual read-only GitHub sync `49266740114` succeeded for ClickUp but logged **Monitoring access denied (403)**, so no real storage number has been measured yet. Do not present the unknown bar as healthy; the owner must enable Monitoring API and grant Monitoring Viewer to the existing service account, then rerun and verify.

## 2026-12-14: Preload Spotify on board refresh and attempt safe focus music resumption
- **User report:** After refreshing the board, Spotify did not load or attempt playback until the floating Pomodoro was opened. This regression followed the earlier compact widget rollout that intentionally lazy-loaded the iframe only from `show(true)`.
- **Implementation:** When the signed-in user's preferences have `spotifyEnabled` enabled, prepare the local Spotify embed immediately on hydration even if the widget remains collapsed. Make fallback iframe loading eager, and attempt local playback restoration after a verified active Firestore focus session belonging to the same browser, provided its deadline is still ahead. Guard against stale cached snapshots, another device's timer, paused/break/idle sessions, and duplicate requests. Keep the Spotify player manually accessible when auto-start is off.
- **Limits:** Programmatic Spotify playback without new user interaction may still be blocked by browser or Spotify autoplay rules. Do not claim guaranteed audible resume, exact track position restoration, or Spotify Connect device control. No changes to cloud timer, ClickUp, task handling or messages.
- **Verification:** Commit `932dff3b` passed all **238/238** Node regressions and parsing checks in [run 49265517829](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49265517829). Both GitHub Pages workflows succeeded ([custom 49265517892](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49265517892), [Pages 49265516155](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49265516155)). Actual Spotify audible autoplay after reload on the user's signed-in device remains unverified and cannot be guaranteed by web code alone.

## 2026-12-14: Compact Pomodoro with Spotify directly in the timer
- **User request:** Move the Spotify playlist out of the nested Settings panel and reduce day-to-day clutter in the Focus Companion.
- **Implementation:** The embedded Spotify player is moved directly under timer controls with a compact Start with focus toggle; open Focus to load the player on demand even if auto-start is off. Alarm enablement and Focus Statistics remain one-tap utilities, break alarm-device transfer remains available during rest, while verbose phone/browser caveats, installation instructions and duration/device configuration live under collapsed Timer & device settings. Smaller timer meta, abbreviated progress and responsive/dark styles reduce visual noise.
- **Safety:** Do not change timer state machine, cloud session history, alarm timing, ClickUp, or Spotify devices outside this page. Browser autoplay and paused/locked phone alarms remain subject to platform restrictions.
- **Verification:** Implementation commit `6656f99d` passed **234/234** Node regressions plus JavaScript syntax checks in [GitHub Actions 49263776969](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49263776969). The [custom Pages publish 49263776731](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49263776731) and [Pages deployment 49263773781](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49263773781) both succeeded. Actual Spotify playback and the layout on a signed-in desktop/mobile session were **not** independently verified.

## 2026-12-14: Verified external scheduler and refreshed cross-chat handoff
- **External dispatch evidence:** The owner configured cron-job.org and multiple 30-minute workflow-dispatch runs were observed, including successful `Origin=external-cron` run `49260270579` at 18:00 Manila, with ClickUp sync, read-only Guild Sheet import (17 items, 2 source risks) and current weekly aggregate archive. This supersedes the earlier log entry stating the external trigger was prepared but not active. Native GitHub `schedule` had not emitted observed runs; the external job's token rotation and long-term health remain monitoring items.
- **Follow-up release verification:** Commit `9b58c9d` adds confirmation-before-scheduling shortcuts and passed all **229/229** Node regressions in run `49260317267`. The two Pages publish workflows for that implementation succeeded (`49260317433`, `49260314489`), as did the later documentation-only Pages build `49260558747`. Signed-in live browser behavior remains unverified.
- **Documentation:** Refreshed `docs/AI_HANDOFF.md` with current task triage semantics, 6 AM Manila workday, rolling 12-week chart vs durable history, Guild planning source, supplier copy-only safeguards, operational proofs and exact remaining test gaps. No credentials or private supplier/customer data recorded.

## 2026-12-14: Deliberate follow-up scheduling with date shortcuts and Confirm
- **User request:** In the one-task Focus Waiting / follow up panel, speed up check-back dates with Tomorrow, 2/3 days, 1/2 weeks, one month and Custom. The user wants to avoid accidental task removal from the attention queue merely by clicking a preset.
- **Implementation:** The date and owner fields become draft-only within Focus. The selected calendar day is previewed, and an enabled **Confirm follow-up & schedule** button is the only commit path. It saves both fields to the existing private Firebase action record, then moves a future review out of Needs my review into Scheduled reviews. Cloud errors do not remove the task. Other existing action list editing remains unchanged. Follow-up workday dates reset at 06:00 Asia/Manila, not midnight; a month means a calendar month with end-of-month clamping.
- **Safety:** No new ClickUp write, messaging, token or repository service, no change in red/amber counts. Current source can be reviewed and cloud write confirmed before removing it from actionable work.
- **Verification:** Commit `9b58c9d` reached `main`. The GitHub Actions full Node regression run `49260317267` passed **229/229 tests** and JS syntax/shell checks. The custom Pages workflow `49260317433` and Pages build/deploy `49260314489` both succeeded. A signed-in production browser test has not been independently performed. No ClickUp or external communication was changed.

## 2026-12-14: 06:00 Manila Reviewed reset and durable weekly health archive
- **Decision:** The user sometimes works past midnight. A Reviewed task must stay out of actionable lists across successive 30-minute syncs and re-enter only at the next **06:00 Asia/Manila workday boundary** when still unresolved. Real red/amber health counts remain intact, and no ClickUp writes are made.
- **Implementation:** Store per-user `hiddenUntil` with existing private Firestore review flags and legacy compatibility. Workstream action lists, Overview priorities, Focus including All red/amber, and Vicky copy exclude currently reviewed tasks; the Reviewed group remains accessible and Undo still works. The PWA refreshes at 6 AM and when reactivated after sleep.
- **History:** Keep the visible weekly health chart limited to the newest 12 Monday-start weeks. Server writes each week's sanitized aggregates to separate protected `weeklyHealthHistory/{weekStart}` docs without deleting aged-out weeks. Seed existing available weeks once; current week is updated during every successful complete sync, with no earlier-period fabrication and no task-level names/IDs in archive.
- **Safety:** Firestore rules retain per-user review ownership and expose weekly archived aggregates as read-only to the approved account. No additional ClickUp permissions, user email access, or automated messages.
- **Verification at first push:** Firebase rules deployment and two Pages workflow deployments succeeded for `84dfba49`; one complete ClickUp sync logged a successful protected weekly-archive write. Of 222 Node tests, 221 passed; the remaining failure was a historical test asserting per-sync Reviewed wording and is corrected in the subsequent test revision. Follow-up revision `ab188973` corrected the assertion; GitHub run `49254358095` passed **222/222 tests** with no failures and syntax checks. Pages build/deploy run `49254353488` also succeeded. Signed-in browser behavior remains unverified.

## 2026-12-14: Guild production timeline as a separate read-only planning source
- **Source:** User explicitly linked a Norse Foundry Ren Faire'd production timeline Google Sheet, Timeline tab. Its Gantt and source-provided risks were not part of the ClickUp Mold & Sample Tracker logic.
- **Implementation:** Added a protected, optional Google Sheets API reader on the existing sync worker, bounded source-field parser, source availability and stale states, and a separate Guild Production Timeline dashboard tab with source-labeled Gantt, milestones, spreadsheet risk counts and product notes. The production plan never feeds ClickUp risk totals, does not infer task-to-product matches and never edits the Sheet.
- **Security and activation:** Uses the pre-existing service account to request a **Sheets readonly** OAuth token. No new public credentials, external file copies or user-editing permissions. Must be configured by the owner: spreadsheet Viewer access for the service account, Sheets API enabled, and `GUILD_TIMELINE_SHEET_ID` repository variable. Until then the UI correctly reports unavailable.
- **Verification:** The initial 211-test CI run had two obsolete historical assertions; tests were corrected without reverting product behavior. Follow-up run `49241794983` passed **all 212 tests** plus JS syntax/shell checks on `b1d1ae3f`. Both Pages deployment runs for that revision reported **success**, after one earlier transient Pages artifact metadata error. Protected live Sheet read and authenticated browser behavior remain **unverified** until owner configuration. No source data was published in GitHub.

## 2026-12-14: Prepare external 30-minute ClickUp trigger
- **Evidence:** Native GitHub scheduler still has no observed scheduled runs; manual/push sync is successful. The request is to make the 30-minute automatic sync dependable, not to rewrite ClickUp read logic.
- **Implementation:** Documented the owner-side cron-job.org setup, the narrowest supported GitHub fine-grained token scope (Actions/write on this repository), exact HTTP dispatch payload, protection rules and two-run acceptance test. Added optional `trigger_origin` to the existing manual-dispatch workflow to distinguish external cron from manual/push.
- **Status:** Prepared in repository only. A private external scheduler account and GitHub token have **not** been provisioned; no automatic external schedule has been activated or verified. Existing GitHub cron remains pending verified cutover.
- **Safety:** No credentials were committed. Existing read-only ClickUp and atomic Firestore writes are unchanged.

## 2026-12-14: Extend Pomodoro completion alert to at least three seconds
- **User request:** Completion alarms should be audible for at least three seconds so they are harder to miss.
- **Implementation:** Both focus-finished and rest-finished alerts now schedule ten Web Audio pulses (0.34 seconds apart, last pulse ends at approximately 3.3 seconds). Longer vibration pattern where supported; same sound toggle, device ownership, Spotify pause and notifications. PWA service-worker version bumped for cache refresh.
- **Caveat:** Browser and device audio permissions still apply. Foreground audio is best effort, and native background alarm reliability is not implemented.
- **Verification:** Unit regression added for audio schedule and vibration duration. Test results and live PWA deployment need independent verification.

## 2026-12-14: Re-register ClickUp schedule in a dedicated workflow
- **Evidence:** The GitHub Actions workflow is enabled, and the read-only ClickUp sync completes successfully on manual/push events. The recent GitHub Actions history showed **no `schedule` event** for this workflow, even after editing its cron to :17/:47.
- **Change:** Moved cron to a newly created `sync-scheduler.yml` workflow that invokes the unchanged `sync.yml` job via `workflow_call`. The original workflow retains manual and push dispatch; a shared concurrency group prevents simultaneous ClickUp syncs. The dedicated schedule is at :17/:47 UTC, equal to :17/:47 on Manila clocks.
- **Limit:** This makes schedule registration independently testable but cannot force GitHub to emit schedule events. The authoritative success criterion is a completed run with event `schedule`, not simply a green push run. No additional source or destination permissions were introduced.

## 2026-12-14: Stabilize Pages publishing layout after blank-screen report
- **Observed:** GitHub Actions showed successful deployment for the app revision, but the user reported a completely white page. There are two publishing paths: a custom workflow deploying the contents of `public/` as site root and a separate Pages build publishing repository root. Those produce different URLs and may overwrite each other; the live response was not directly accessible from this session.
- **Mitigation:** The custom workflow now publishes a minimal staging folder containing the repository-root redirect `index.html` and the full app at `public/`, matching the alternate Pages path. It tests the required assets before publishing. This does not alter Firebase or ClickUp.
- **Verification needed:** Confirm a fresh deployed root redirects to `/public/`, the app loads there, and Chrome cache/PWA does not retain old assets. Verify Pages source setting and reduce to a single publisher once authenticated owner settings are available. Successful deployment alone does not prove browser load.

## 2026-12-14: Hide internal health colors in Vicky message
- **Decision:** The recipient should receive only the polite follow-up and prioritized task links, not dashboard red/amber labels.
- **Implementation:** Removed severity markers from copied message only. Health-based eligibility and prioritization are unchanged; regression test added, service worker version bumped.
- **Verification:** Test and deployment status must be checked after commit.

## 2026-12-14: Vicky consolidated top-ten copy-only message
- **Decision:** Consolidate high-priority Vicky attention asks, capped at ten linked tasks, as one polite message to manually review and send. Drew's management dashboard and weekly/monthly digests remain a separate future phase.
- **Implementation:** Source-backed Vicky assignment selection over current five-workstream alerts; Overview copy card and Custom Orders Vicky chase shortcut; no emails or ClickUp writes. Regression tests added.
- **Verification:** Test/deployment results must be checked following the commit; no operational claims are inferred from code changes.

## 2026-12-14: Make GitHub documentation the cross-chat handoff
- **Decision:** New ChatGPT or Claude conversations should bootstrap from `PROJECT_CONTEXT.md`, `AI_HANDOFF.md`, `NEXT_PHASES.md`, this log, latest commits and actual checks, rather than depending on a previous conversation window.
- **Implementation:** Added durable project context, development log, current handoff, and an authoring checklist in the repo. Added a README entry point.
- **Verification:** Documentation-only change; cross-chat recall requires the new conversation to read the repository.
- **Follow-up:** After each significant development change, update the handoff and this log in the **same change**. Do not report deployment or tests as passed unless actually observed.

## 2026-12-14: Remove Gmail links in favor of AI-chat investigation
- **Decision:** Manual Gmail thread mapping is unnecessary. Copy prompt should guide the AI to search and inspect the relevant Gmail correspondence inside its own authorized conversation.
- **Implemented in:** `f63e0bf5b3fe5f05dcfbcd7e340f789f0376ef77`. Removed Gmail links UI, mapper, CSV importer, client storage methods, associated rules, tests and PWA references. Updated `public/claude-prompts.js` and docs.
- **Verified:** Commit is on `main`; GitHub Pages and Firebase deployment runs for that revision were reported successful as of this log review. This does not prove all browser behavior or every regression test passed.
- **Caveat:** Historical `gmailLinks` Firestore records were not deleted by the source change.

## 2026-12-14: Sync cadence and Google API scope decisions
- **Implemented in:** `e9bdf65`. ClickUp workflow cron is `:13` and `:43` each hour; scheduled GitHub events are best-effort and require actual run verification.
- **Decision:** Gmail metadata OAuth/lookup was paused after Google permission denial, then superseded by full removal in `f63e0bf5`.
- **Caveat:** A successful manual sync is not proof every future scheduled trigger will fire.

## 2026-12-13 / 2026-12-14: Roadmap, trends, and cloud action state
- **Implemented in:** `1d8f7d93` dependency-aware Product Roadmap adapter; `31542f17` Target Launch dropdown resolution; `025245f6` rolling weekly health trends and source diagnostics; `fb30defc` cloud personal state and mobile Focus Companion.
- **Constraints:** Roadmap only treats verified dependency-ready leaf actions as actionable; progress is the original ClickUp field. Trend data requires complete successful sync baselines and cannot prove individual ROI or historical outcomes.
- **Verification gap:** `NEXT_PHASES.md` explicitly describes Phase 3 as implemented in code with deployment verification pending. Confirm live trend data and source coverage before claiming production validation.

## Future work (not complete)
- Drew's distinct, least-privilege executive view and weekly/monthly evidence-based digests are planning only, not implemented. No automation, recipient access, or external storage has been authorized merely by documenting them.
