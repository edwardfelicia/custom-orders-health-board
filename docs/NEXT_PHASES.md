# NF Operations Health Board | Current delivery and future development plan

Updated: 2026-12-14. The currently authorized workstreams are The Guild, Custom Orders, Product Roadmap, Improvement Initiatives and Ad Hoc Tasks. The portfolio Overview, personal cloud/action state, Focus Companion and Product Roadmap launch triage are implemented. Phase 3 weekly health trends are implemented in code and subject to deployment verification. The Drew executive view and digests, plus Gmail mapping, remain future phases. ClickUp integration remains read-only.

## Implemented workstreams

| Workspace | Authoritative ClickUp list | Workflow statuses observed | Available views |
| --- | --- | --- | --- |
| The Guild | `901329093756` (Mold & Sample Tracker) | Not yet started / In progress / Complete | Today and On-track |
| Custom Orders | `901327795187` (New Custom Orders) | Playbook-normalized stages plus legacy ClickUp mapping | Today, History, On-track |
| Improvement Initiatives | `1400670000001914` | To do / In progress / For review / Complete | Today and On-track |
| Ad Hoc Tasks | `901327827443` | To do / In progress / For review / Complete | Today and On-track |

The provided saved list views showed **8 Improvement Initiatives and 17 Ad Hoc Tasks** on December 13, 2026. An additional unfiltered ClickUp list read found **10 active Improvement Initiatives plus 19 completed initiatives**. The monitoring backend intentionally reads the **whole authorized list**, including active items omitted by the saved view, and counts completed items separately. These are one-time source audit numbers, not hard-coded dashboard statistics.

All four workspaces share Firebase-authenticated, read-only ClickUp snapshots, workspace-specific health counters, clickable task links, a provider-neutral Copy prompt handoff for authorized ChatGPT or Claude projects, a Firebase-verified signed-in account indicator, and cloud-synchronized Reviewed controls.

**Overview** is the default view on first load after this update. It shows four compact health counters and a one-task-at-a-time **Address the next alert** focus view. Workstream summaries, the action queues and the full deduplicated priority list remain available in collapsed sections instead of all appearing on the screen at once. Red and amber counts represent **all unresolved health alerts, including Reviewed and Scheduled**. Reviewed alerts are also counted separately in the action layer and return to immediate attention after the next successful sync if unresolved. Overview includes Delivered closeout warnings and excludes deliberately parked Custom Orders from immediate alerts. Unavailable sources are labeled unavailable, not falsely shown as healthy. Red/amber counters drill down to filtered Today queues. The first 12 priority signals are shown with search, workspace/health filters and Show all. Signals are sorted **first by the user's workstream priority** (The Guild, Custom Orders, reserved Product Roadmap, Improvement Initiatives, Ad Hoc Tasks), then by health severity (red before amber **within each workstream**), then ClickUp due/review date. This ordering is a work preference, not a verified comparative business-risk assessment.

**Today** shows red/amber work, **On-track** shows green work. Reviewed hides a task in Today until the next successful sync but does **not** erase the health risk or remove it from health counts. Scheduled action dates are managed separately in Phase 2. Neither Reviewed nor planning edits ClickUp; private plans and Reviewed flags now synchronize across signed-in devices once cloud rules are deployed.

### Workstream priority and dark mode (implemented)

- The combined Focus queue, Overview alert priorities and the action subqueues follow **The Guild > Custom Orders > Product Roadmap (later) > Improvement Initiatives > Ad Hoc Tasks**. Within a workstream, **red precedes amber**, then earlier deadlines. Filtering Red-only still shows red alerts from every connected source, in that same workstream order.
- Product Roadmap is now the fifth connected workstream. Its priority derives from Target Launch and only dependency-ready tasks enter the active queue. Parking Lot remains separate.
- A **Theme** selector in the header supports **System, Light and Dark**. System tracks the device's current color-scheme preference, including later changes. Light/Dark selections synchronize in protected Firestore after sign-in, with fail-safe behavior if storage is disabled. The theme loads before CSS to minimize a flash on startup. Red/amber/green badges, tables, forms, action panels, and the Firebase sign-in overlay have dark palette overrides.
- Theme and ranking are display/read-order behaviors only. No ClickUp statuses, source permissions, health-scoring thresholds, Firebase rules, future integrations, or scheduled tasks were changed.

### Compact Overview / one-by-one triage (implemented)

- The default **Needs my review** focus queue includes unresolved red/amber items except tasks already marked Reviewed this sync or those with an explicitly recorded *future* review date. The user can switch to **My next move** or **All red / amber** and filter by health/workstream.
- Focus Mode displays **one task at a time** with the verified task link, flags, ownership evidence and Copy prompt. An inline **What did you find?** guide offers three mutually exclusive, temporary UI choices: **Fix / update**, **Waiting / follow up**, or **Need help verifying**. The selected panel explains the correct workflow and only exposes the local owner/review-date inputs when following up. **Reviewed** is visually secondary and remains per-sync. Previous/Next navigates without marking anything resolved; changing a guide does not perform a ClickUp write.
- After a local date or owner change, a visible inline confirmation distinguishes **saved in the authenticated user's cloud account** from **session-only** when storage is unavailable. The task can leave immediate focus if its next review is in the future, but health and source truth stay unchanged.
- Clicking Overview's red or amber counter opens the corresponding focus filter, even when the source's action review is scheduled; the other filters and full queue are still available.
- The four source health counts and risk priorities remain unchanged by triaging, Reviewed, scheduling, or moving to Next. **Only verified ClickUp task changes followed by a successful sync can make a red or amber item green.**
- Three optional expandable sections preserve full functionality: Workstream health breakdown; all five action queues with the exact ClickUp-assignee selection; and the full searchable red/amber priority list.
- Cloud-backed plans and per-sync Reviewed behavior preserve the original distinctions. No new ClickUp fields, email access, writes or misleading "fixed" flags were introduced.
- Outcome target: reduce genuine unresolved warnings while maintaining task progress, not merely hiding red/amber indicators.

### New Ad Hoc and Improvement Initiative health checks

These two task lists have the same verified ClickUp workflow (To do, In progress, For review, Complete) and no dedicated next-action/owner custom fields beyond assignees and the existing Freshness formula.

- **Red**: overdue ClickUp due date, unknown status, urgent task without a checkpoint, or 8+ days without a ClickUp update when there is no future checkpoint.
- **Amber**: deadline within 2 days, missing due/review date, missing assignee, 4+ days without update when there is no future checkpoint, or a For review decision needing recheck.
- **Green**: no current warnings under the implemented rules; not a completion statement.
- **Complete**: excluded from the active attention/on-track queues and counted separately.
- Due-date alerts mean a **ClickUp action checkpoint**, not proof that a shipment, automation ROI or external production commitment was missed.
- Health is derived from metadata only. The board **cannot confirm whether a follow-up was scheduled, sent or answered** without checking the underlying task or a future explicitly authorized Gmail link.
- Copy prompts require inspection of comments, threaded replies and supporting evidence, with proposed updates and no writes until approved.

All ClickUp fetches are read-only GET. No task descriptions, comments, attachments, emails or customer records are saved to the GitHub repository.

### The Guild lifecycle

The Guild is temporary. When work is finished, hide or retire its workspace without deleting historical audit data or changing the other workstreams.

## Future phase: expand the Overview after Product Roadmap is connected

Full portfolio structure:
1. The Guild (currently monitored, temporary/removable).
2. Custom Orders (currently monitored; follows the current Playbook).
3. Product Roadmap (future source and workflow; **not connected**).
4. Improvement Initiatives (currently monitored; expand outcome/milestone tracking later).
5. Ad Hoc Tasks (currently monitored; refine next-action/owner tracking later).

**Overview now displays five connected ClickUp sources**, including the Product Roadmap. Historical statements about an unconnected roadmap below document earlier delivery phases; the current state is described here and in the roadmap section. Later, add per-source sync diagnostics, verified action owner, next review dates, and history/trends. Keep workflow-specific severity definitions distinct, and preserve detailed workstream tabs.

### Portfolio metrics
- One card per workstream: red, amber, green, paused, closed, active, most recent successful sync, and stale-source warnings.
- Work awaiting *the user's move* versus work *waiting on another owner*. Show next action, owner and next review date separately from order health.
- Portfolio summary: number of genuine red exceptions by workstream, amber reviews due, overdue milestones, items blocked on a decision, status transitions this week.
- Quick jump to filtered workstream. Aggregate counts must not falsely imply all workstreams have identical risk definitions. Show reasons for each red/amber alert.

### Normalized task data (proposed)
`workstream, source_list_id, task_id, source_url, title, status, stage, task_owner,
next_action_owner, next_action_date, due_date, last_activity_at, health,
flags[{code,severity,reason,evidence_ref}], source_last_synced_at`.
Add data-quality confidence/unknowns and a neutral paused/closed state. Never classify missing data as proven client or factory failure.

### Future refinements to workstream-specific health rules
- Product Roadmap: milestones, dependencies, approvals and decisions outstanding, stage age, planned vs approved dates. Confirm authoritative task list, statuses, owner and handoff process first.
- Improvement Initiatives: **basic status, assignee, due date and freshness tracking implemented**; later add measurable outcomes, blocked deliverables, evidence for savings and explicit decision checkpoints.
- Ad Hoc Tasks: **basic status, assignee, priority, due date and freshness tracking implemented**; later distinguish intentional waiting/scheduled follow-up from actionable overdue work.
- The Guild: existing freshness and target-date checks; when completed, hide via configuration without deleting history.
- Custom Orders: current stages, payment gates, Waiting On, production milestones and closeout checks.

### Rollout acceptance criteria
A. Confirm the future Product Roadmap source and any required new fields inside the specifically authorized ClickUp scope. The four currently connected lists have been verified.
B. Agree on distinct red/amber rules, due-date semantics, definition of green and rules for parked/completed per workstream.
C. Retain the current per-list adapters. A single atomic Firestore write ensures failed reads never partially overwrite another workstream. Later add individual source sync/error indicators and recovery policies rather than misreporting stale data as healthy.
D. Normalize state into a single Firestore board snapshot accessible only to approved authorized accounts.
E. ✅ Four-source Overview cards, red/amber drill-downs and the cross-workstream priority list are implemented. Extend to Product Roadmap once authorized; preserve Today/On-track/History workflows.
F. Audit counters, privacy, accessibility and mobile layout. No automatic task changes, messages or invoices.


## Implemented Phase 2: action ownership and next follow-up date

**My next move / Waiting on others / Scheduled reviews / Owner to verify** now appear in the Overview, separate from the red/amber task health. A task can remain red while the user's next follow-up is planned for a later date.

- **Ownership:** Custom Orders uses its explicit `Waiting On` field. The Guild, Ad Hoc Tasks and Improvement Initiatives use numeric IDs and display names from ClickUp assignees. The user must **select their exact ClickUp assignee** in the dashboard; no one is silently identified as them. Shared, missing or ambiguous assignments go to **Owner to verify**. An optional manual owner selection is explicitly user-private in Firestore, not a ClickUp edit.
- **Next review date:** Reads only an explicitly named ClickUp date field `Next Review Date` when present (none existed on the four lists when verified at implementation). An optional private-cloud review date overrides the display for this authenticated user. It is **never inferred from ClickUp due date, production ETA, comments, Gmail or scheduled sends**.
- **Action buckets:** A future review date places an item in Scheduled. When that date arrives, it returns to My next move for a follow-up, even if the operational task remains with another owner. With no date, verified "me" ownership goes to My next move; verified external ownership goes to Waiting; uncertain ownership goes to Verify.
- **Reviewed:** Existing checkbox remains a short-lived action suppression until the next successful sync. Items marked Reviewed this sync are shown in a separate action group. Red/amber counters and health priorities now **continue to reflect the genuine health warning**, even when Reviewed or Scheduled; only immediate action placement changes. No false green counts.
- **Storage/privacy:** Only account-specific, Firebase-protected `task_id`, `workstream`, optional `YYYY-MM-DD`, optional manual owner category, and chosen ClickUp user ID are saved. The storage is guarded by the verified Firebase UID and is synchronized across signed-in browsers and devices. The dashboard doesn't save customer emails, comments or messages.
- **Approval and delivery:** No ClickUp writes, Gmail access, email sends or scheduled-comment reads were added. To make next reviews cross-device, a separately approved ClickUp `Next Review Date` custom field can be created and populated later. Current deployment reads such a field if it exists but does not create it.

## Implemented: Cloud-first personal state and installable Focus Companion

- Firebase Auth + protected Firestore user paths now store Phase 2 next review/owner, selected ClickUp identity, Reviewed flags, theme and navigation, timer settings, active focus/break phase and immutable completed sessions. Existing local Phase 2 data is imported **once** from the original browser with cloud readback verification. A write is not reported as saved until Firestore confirms it.
- The focus engine uses absolute timestamps and a Firestore transaction for phase transitions and immutable session records, avoiding duplicated completions from multiple devices. During a break an active phone client can claim the single break alarm device while the desktop's Spotify embed is paused.
- An installable PWA includes an app manifest, 192/512 icons, private-data-safe app-shell service worker, responsive floating corner timer, rest countdown, audible foreground alarms, notification permission and optional screen wake lock. **Locked-screen/background PWA alarm timing cannot be guaranteed** without native alarms or a scheduled push backend.
- Local Spotify iframe integration plays only the user's supplied playlist and never calls Spotify Connect or takes over the television account. Browser/Spotify autoplay restrictions are surfaced, and music failures don't interrupt Pomodoro tracking.
- Focus Statistics summarizes completed cycles, focus minutes and short/long breaks with Manila reporting dates. Cloud progress survives browser storage clearing and another device sign-in.
- Firestore rules lock personal docs to the verified approved NF identity and its UID. The read-only ClickUp sync and scoring logic were not changed.

## Implemented Phase 3: weekly health observations (deployment verification pending)

- Record changes only on a complete successful read of all five ClickUp lists.
  Do not backfill history. The first Phase 3 sync establishes a baseline and
  cannot substantiate claims about prior weeks.
- For each Monday-start Manila calendar week, capture newly flagged red/amber
  tasks, warnings cleared while tasks remain active, cleared warnings with no
  observed status change, explicit Complete/Done transitions, persistent
  red/amber warnings, current roadmap dependency blocks, and dependency
  blocks observed for seven or more Manila calendar days.
- A warning turning green is a corrected health signal, not proof of business
  progress, approved production or individual savings. Same-status clears may
  be metadata corrections; status changes still require source verification.
  Cancelled, parked, missing and unverified tasks do not count as resolved.
- Retain only compact task IDs, status/health state and observed dates in
  server-owned Firestore sync state. Publish aggregates for the latest 12
  Monday-start calendar weeks; no task-level trend history or private records
  are sent to the browser. Observed persistent age is retained only for tasks
  continuing to appear in complete successful source feeds.
- Display source-specific last successful sync, task counts, API read calls and
  data-quality notes. A failed ClickUp source read prevents all trend/snapshot
  writes; retain the last successful snapshot and show its stale warning.
- The authenticated Overview includes a week/workstream selector, compact
  multi-week chart, accessible comparison table and source coverage.
  No digest for Drew, email, Playbook, Sheet or ClickUp writes are implemented
  as part of Phase 3.

## Custom Orders Playbook alignment (already merged from parallel development)

The attached December 13 development update is treated as a record of previously merged work, **not as an instruction to undo or replace that work**.

- Updated normalized stages: Inquiry, Quote sent, Sample, Client approval, Awaiting deposit, Production, Final payment, In shipping, Issue, Delivered, Paused, Complete, Abandoned, Cancelled. Legacy ClickUp statuses remain mapped rather than renamed.
- **Issue** is active and nonterminal; unresolved issues are red. Remedy proposals require Drew's approval.
- **Delivered** uses an explicit `Delivered On` date and a **30-day monitoring window**, not the old 7-day assumption. Missing Delivered On is an amber data-verification alert; completed closeout remains a separately verified action.
- **Payment**: missing information is not automatically nonpayment; Deposit Paid and Paid in Full have distinct meanings; Multiple Order does not independently prove final shipping balance settlement.
- **Abandonment** is a conditional review after the Playbook's 30-day no-response rule, never an automatic decision; actual emails and payment must be verified.
- **Due dates** mean task/review checkpoints, not inherently missed factory delivery. Production ETA can remain blank until confirmed.
- **Copy prompt** follows the Health Board Case Resolution process: inspect sources, classify each flag, propose justified field edits, hold changes and communications for approval, re-read any approved edits, then predict flags after the next sync.
- **Reviewed** hides a red/amber item in the current browser until the next successful ClickUp synchronization. It does not change ClickUp or permanently silence a genuine alert.
- ClickUp sync is configured at **:13 and :43 each hour** (Manila clock minutes; GitHub cron uses UTC). GitHub scheduled events are best effort, not a guaranteed 30-minute SLA. There were no confirmed schedule-triggered runs at the initial investigation on Dec 14, so regular triggering still requires verification. Refresh in the dashboard only re-reads Firestore. The live header now warns after 45 minutes and reports overdue after 60 minutes.
- The **Test read-only dashboard rules** GitHub Action is manual-only to prevent notifications on every push. Run the tests before merging larger code changes.

### Still to configure in ClickUp (not changed by the board)

Inspect the current list before applying any future status/field changes: consolidate legacy statuses if authorized; add/verify `Issue` status, `Delivered On` date, `Issue Type` dropdown and `Sample Paid` option. The app currently surfaces available setup warnings. Do not claim these ClickUp changes were made merely because the board supports them.

## Phase 4: Gmail thread map for Custom Orders (manual links and opt-in metadata implemented)

### Goal
Display which **verified Gmail conversations** belong to each ClickUp custom order, including whether a response is required, without turning every email into a new task or accidentally showing unrelated correspondence.

### Permission and access boundary
- Gmail access is **not automatic**. The in-app Connect Gmail button separately asks the signed-in approved Norse Foundry account for **gmail.metadata** only. There is no Gmail API call without clicking Connect Gmail and then Check metadata for an explicitly linked thread. Gmail scope approval or Google OAuth restricted-scope verification may block access; manual thread links continue working without the permission.
- Prefer least-privilege per-account OAuth/connected Gmail access. Do not copy credentials or service-account JSON into GitHub.
- No public repositories, static site assets or logs should include email bodies, private email addresses or sensitive attachments.
- Use approved backend and Firestore access rules, never frontend secrets. Only store the minimum verified metadata necessary; evaluate retention/TTL.

### Mapping / matching rules
1. First use an **explicit order-to-Gmail thread link** entered by the user or documented in an authorized ClickUp task. Store stable Gmail thread ID and account binding, plus a display link.
2. Candidates may be suggested by known order number, purchase-order reference, reply/thread ID, subject and confirmed participants.
3. For ambiguous/weak matches, show **Needs verification**; never auto-link by similar subject or company alone.
4. Support several Gmail threads for one order (client, billing, artwork, shipping) and one thread referencing multiple orders; require the user to verify each link.
5. Keep thread ownership and visibility scoped to the authorized Gmail account. No mailbox-wide scan by default.

### Proposed Custom Order UI
- Order details panel: **Email threads** (Client, Billing, Artwork, Shipping), each showing verified subject, latest activity date, last sender role, last sent/received time, reply needed flag and an **Open in Gmail** link.
- Distinguish **scheduled/draft**, **sent**, and **replied**. A scheduled send must not count as delivered or resolved until sent is verified.
- Indicators: waiting for client response, my reply needed, pending approved follow-up and thread last active date. These are *action-state* labels, not proof of operational risk by themselves.
- Copy prompt can pass verified thread links and ask Claude to check the full thread only when that connector/project has explicit authorization; never invent the contents.
- No automatic sending, archiving, marking read, labeling, or altering ClickUp without explicit user approval.

### Suggested phased rollout
G1. **Implemented:** User-selected task and user-provided Gmail thread link, private cloud persistence, category, manual action status, many-to-many mapping, explicit unlink and direct Gmail navigation.
G2. **Implemented as opt-in browser-only:** Authorize **gmail.metadata** via Google consent, then fetch selected linked threads on demand. Show subject, last date, direction and message count in ephemeral browser memory. No OAuth token, headers, message bodies or email addresses are saved in Firebase. Google API access still requires approved company Google OAuth/Gmail settings; no claim of verified production access.
G3. **Not implemented:** Suggested candidate matching and human review. Optional scheduled-send state only if the selected Gmail source supports it reliably.
G4. **Not implemented:** Thread-aware follow-ups with a distinct user action due field, with auditable evidence and manual override.
G5. End-to-end tests: ambiguous matches never auto-link; scheduled emails do not falsely count as sent; stale sync is apparent; other users' mail cannot appear.

**Current account/privacy boundary:** Only the existing approved company Firebase Google account may connect and read linked-thread metadata, after separate explicit Google consent. Gmail API uses gmail.metadata. No mailbox-wide scan, email preview/body, sending, Gmail mutation, ClickUp changes, Gmail headers stored in Firebase, or automatic scheduled monitoring. Thread links are stored under privateUsers/{uid}/gmailLinks in Firestore and protected by per-user rules. A Gmail web UI thread ID may differ from the Gmail API ID; the link still works manually if metadata lookup fails.

**Decisions needed before broader intelligence:** confirm company approval for restricted Gmail metadata OAuth. Further source/account authorization is required before inbox searching, broader reads, scheduled monitoring, or digest delivery.


## Product Roadmap launch triage (implementation before Phase 3, Dec 14)

The Product Roadmap is integrated via the authorized New Product Roadmap ClickUp list
(901328341270), using a separate read-only adapter. The Product Name template
(86ak8fd13), its nested descendants, cancelled/done products, parked products
and explicitly held products never enter daily execution alerts.

- **Launch order:** Scheduled products are ordered by their ClickUp Target Launch cohort,
  from earlier to later (Q1 before Q2). A period or Holiday label is not an exact
  due date. Within the same cohort, red precedes amber; source task due/review
  checkpoints are separate from launch targets.
- **Progress:** The original ClickUp Project Progress percentage is displayed
  without inferring a task-level completion rate or factory readiness.
- **Dependencies:** Only leaf tasks whose explicit prerequisites are all verified
  complete are actionable. The dependency graph is directional. Missing prerequisite
  records or omitted dependency data are unverified, never assumed ready.
  Phase milestones remain visible through their product's progress and actionable
  children but are not double-counted as routine tasks.
- **Parking Lot:** No daily execution alerts. A separate monthly scheduling-review
  panel creates a *draft for Drew* for the user to send. Nothing is sent or changed
  automatically. An automatically assigned Parking Lot value does not prove
  Drew personally decided to defer the product.
- **Action layer:** Roadmap tasks join Overview and owner/review planning under the
  existing Firebase-protected identity, with Reviewed flags that expire at next sync.
  Other workstreams and their health rules remain unchanged.
- **Scope:** The product board does not write ClickUp tasks, post comments, send
  email, edit the Product Roadmap Playbook or authorize production/launch decisions.
  Weekly health trends are implemented in Phase 3, separately from the future Drew reports.

Operational verification before rollout: test current ClickUp List API dependency
coverage, both synced task counts and source warnings, and a sample of unblocked,
blocked, parked and live products. Run the complete test suite.


## Future phase: Drew executive view and evidence-based weekly/monthly digests (planning only)

**Status: NOT IMPLEMENTED. This is a future work item, not a Phase 3 requirement.**
The objective is to give Drew a useful portfolio view and ensure EJ's coordination
and improvement work is visible with evidence, rather than buried in daily activity.
Do not imply that EJ independently caused a team outcome or that a flagged item was
resolved without an approved ClickUp record.

**Proposed Drew view**
- A separate, least-privilege authenticated management view, not access to EJ's
  private reviews, owner overrides, Pomodoro history, preferences or personal notes.
- Product Roadmap by Target Launch (Q1 before Q2), original ClickUp Project
  Progress, verified dependency-ready work, major approvals/decisions and
  Parking Lot candidates needing Drew's planning review.
- Cross-workstream weekly movement: newly flagged tasks, warnings cleared,
  explicitly completed tasks, persistent warnings, verified dependency blocks,
  current blockers needing a decision, source coverage and freshness. Do not
  rebrand overdue ClickUp checkpoints as factory delays.
- Separate EJ's demonstrable coordination outputs (follow-ups, documented
  decisions, unblocked handoffs, process improvements) from commercial outcomes
  requiring independent evidence or approvals.

**Future digest plan**
- Weekly concise summary for Drew: prioritized product targets, observable
  progress since the last report, decisions needed with source task links,
  exceptions and immediate next moves. No unverified cost/time savings.
- Monthly concise rollup: actual status and deliverable transitions, key
  product launch movement, approved improvements and their evidence, unresolved
  decisions, Parking Lot review candidates, and EJ's evidenced contributions.
- Always include source task links, observation dates, named decision owners,
  data-freshness limitations and a no-change/insufficient-evidence option.
  Draft and hold; do not email or notify Drew automatically without explicit
  approval of recipient, cadence, delivery channel and message content.
- Preserve Drew's commercial authority and existing owner/approver boundaries.
  Do not call a silence an approval, attribute team work solely to EJ, or infer
  value simply from a task being created or a status turning green.

**Evidence and accounting decision to confirm when this phase is authorized**
A focused, private contribution/decision ledger could make the digest auditable.
If warranted, first agree on whether to use an authorized Google Sheet, project
database, or verified ClickUp fields. Candidate columns are record ID,
week/month, source task URL, workstream/product, previous and current verified
state, action taken, EJ contribution, other owners, outcome evidence, claimed
benefit and confidence, approval/decision requested, next review, and last
verified timestamp. A summary-generation prompt should be restricted to those
verified sources, distinguish observations from interpretation, and never treat
absence of proof as proof of completion. **Do not create or edit a Sheet, prepare
a delivery automation, broaden authentication, or implement these features
without a separate user instruction and source/destination authorization.**

Phase 3 trend data can inform that later design, but cannot alone substantiate
individual impact or business ROI.
