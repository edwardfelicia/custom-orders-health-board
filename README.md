# NF Operations Health Board

Read-only dashboard for Norse Foundry custom orders and The Guild Mold & Sample Tracker. The static website is hosted using **GitHub Pages**, with **Firebase Authentication + Firestore** as the protected backend and **GitHub Actions** for read-only ClickUp synchronization.

## Deployment state

- GitHub Pages deployment workflow exists in `.github/workflows/pages.yml`.
- The public GitHub repository contains no real orders or private credentials. The website itself is public, while synced order and mold/task metadata are protected by Firestore rules.
- Firebase web configuration is present in `public/firebase-config.js` (public identifiers only, never private credentials).
- ClickUp sync is enabled only when the GitHub repository variable `LIVE_SYNC_ENABLED` is `true`; it stays protected by GitHub Secrets.
- All the app's ClickUp API calls are read-only GET requests; no email or task modifications.

## 1. Turn on GitHub Pages

Open **Settings > Pages** in the repository. Under **Build and deployment**, choose **Source: GitHub Actions**. The provided `Deploy dashboard to GitHub Pages` workflow automatically publishes the contents of `public/`. It also supports a manual run from the **Actions** tab.

Your expected URL is:

`https://edwardfelicia.github.io/custom-orders-health-board/`

The website may appear before Firebase is configured, but will show a configuration warning instead of client data.

**GitHub Free requires a public repository for GitHub Pages.** GitHub Pages never provides access control for site assets. Do not commit private credentials, client orders, spreadsheets, internal documents, or backup exports to this repo.

## 2. Create a Firebase Spark (free) project

In https://console.firebase.google.com, create a project on the **Spark** plan without enabling billing. Then:

1. Open **Build > Authentication > Sign-in method**. Enable **Google** sign-in.
2. In **Authentication > Settings > Authorized domains**, add `edwardfelicia.github.io`. This is needed for Google sign-in from GitHub Pages.
3. Open **Firestore Database**. Create the default database in **production** (locked) mode. Decide its region carefully, since this can be hard to change.
4. Under **Project settings > Your apps**, register a **Web app**.
5. Copy the Firebase web configuration into `public/firebase-config.js`: `apiKey`, `authDomain`, `projectId`, `appId`. These fields identify a public Firebase web application, not the ClickUp token or service account secret. Never add private keys to this file.

Google sign-in alone is not access control. The included `firestore.rules` restricts the dashboard snapshot to the verified `questmaster@norsefoundry.com` Google account. The rules must be deployed before any client data is synced.

## 3. Secure Firestore rules deployment

The separate GitHub Action `Deploy Firebase app` deploys Firestore security rules. It runs on the rules file update and also supports manual dispatch. It requires setup in **Settings > Secrets and variables > Actions**:

- Repository variable `FIREBASE_PROJECT_ID`: your Firebase project ID.
- Repository secret `FIREBASE_SERVICE_ACCOUNT`: the entire JSON of a Google service account created for the Firebase project. This is sensitive and must never be committed or pasted into chat.
- Repository variable `LIVE_SYNC_ENABLED`: `false` while configuring.

From **Actions > Deploy Firebase app > Run workflow**, deploy the rules. The backend is not ready for client data until you verify the rules are active and unauthorized accounts cannot read `board/current`.

For a simpler one-time manual deployment you may instead deploy rules from your own computer with Firebase CLI, but do not open your Firestore database to public reads.

## 4. Verify the website

Open your GitHub Pages URL. It should show a Google sign-in option after the Firebase web config is committed. Log in using your approved NF account. Until the first real sync, the board will show **No live sync yet**, not client records. Check unauthorized access is denied, including a personal Google account.

## 5. Connect ClickUp only after NF approval

Because this project currently uses a personal GitHub repository and may use a personal Firebase project, obtain **Drew's permission** for storing company order data in this infrastructure and for holding a ClickUp access token in GitHub Secrets.

When approved:

1. Add repository secret `CLICKUP_TOKEN` in **Settings > Secrets and variables > Actions**. Do **not** commit or paste the token in chat.
2. Set variable `LIVE_SYNC_ENABLED` to `true`.
3. Open **Actions > Sync ClickUp read-only > Run workflow**.
4. Once successful, refresh the board. Scheduled sync runs at minutes 10 and 40 of each hour, subject to GitHub Actions delays.

The sync reads the `New Custom Orders`, `Mold & Sample Tracker`, `Improvement Initiatives`, and `Adhoc Tasks` ClickUp lists, sanitizes task fields, and atomically writes one snapshot to protected Firestore. It excludes contact details, invoice email, shipping address, task descriptions, comments, and attachments.


## Signed-in account and prompt handoff

After an **authorized, verified Norse Foundry Google sign-in**, the header displays **Signed in**, the account email (visible only in that browser), and a Sign out button. The label comes directly from Firebase Authentication; it is not written to the repository or Firestore task snapshots. Unauthorized accounts do not receive the signed-in badge.

All task queues label their clipboard action **Copy prompt**, suitable for ChatGPT or Claude in the appropriate authorized project. Copying doesn't send messages or change tasks. Prompts still require actual evidence, Playbook access, explicit approval for any writes, and verification after the next sync.

## Cloud-first personal state and mobile Focus Companion

Cloud-first mode uses the existing **Firebase Google sign-in** and protected Firestore project. These private, user-owned paths never appear in the public GitHub repository:

- `privateUsers/{uid}/preferences/current`: theme, selected workspace, ClickUp assignee ID, focus durations, Spotify toggle, playlist, widget corner and other settings.
- `privateUsers/{uid}/actions/{workstream:taskId}`: next review date and manual next-action owner category. Updates to different fields are merged in transactions.
- `privateUsers/{uid}/reviews/{workstream:taskId}`: per-sync Reviewed flags.
- `privateUsers/{uid}/focus/current`: authoritative running/paused/rest phase, timestamps, break-alarm device and cycle count.
- `privateUsers/{uid}/sessions/{sessionId}`: immutable, idempotent completion history used for daily statistics.

The Firestore rules restrict access to the same authorized, verified Google identity as the private board, enforce per-UID ownership, and retain ClickUp as read-only. **Confirm GitHub Actions > Deploy Firebase app succeeded** before relying on cloud sync. The header explicitly reports **Saved to cloud**, **Saving**, or **Not saved**. Never clear a browser while its legacy data is still awaiting import or a cloud save is pending.

### One-time upgrade and cross-device recovery

1. **On the original browser** where your Phase 2 review dates and manual owners were saved, sign in and confirm **☁ Saved to cloud**. The app imports missing legacy entries, Reviewed flags, selected workspace, theme and ClickUp assignee once, verifies the imported action/review documents, then marks migration complete.
2. On your phone or second computer, sign into **the same authorized NF Google account**. Your action plans, review dates, settings, timer phase and statistics load from Firestore. Clearing browser data after a confirmed cloud save does not erase those cloud records.
3. Keep Firestore security rules active. If a write fails, the interface shows **Not saved to cloud** rather than pretending it succeeded.

### Install on an Android phone

Open the published **GitHub Pages /public/** dashboard in Chrome, sign in, then use **Chrome menu > Install app** (or **Add to Home screen**) if the in-dashboard Install button is unavailable. This is an installable web app with its own home-screen icon, not a separate Android application. The same Firebase login and sessions are used on desktop and phone.

Open the phone app during a break. It displays the *same cloud rest countdown* and, while foregrounded, automatically claims the next break-finished alarm for the phone. Tap **Enable sound + notifications** once, and leave the app open with its screen awake. A screen wake lock is requested when supported and permitted. The phone can also manually choose **Ring on this device**. Only one device is assigned to the break alarm; the timer itself is always shared.

**Web alarm limitation:** Android/iOS may suspend web timers, sounds, and notifications when a phone locks or an installed PWA is backgrounded. The app has foreground sound, optional notifications and wake lock, but **cannot guarantee an exact-time alarm on a locked/backgrounded phone**. A guaranteed background alarm would require a separate Android/native component or independently scheduled push infrastructure. Clearing the browser does **not** remove saved sessions, but the installed shell and notification/sound permissions may need to be enabled again.

### Pomodoro behavior and Spotify

The defaults are **25 minutes focus, 5 minutes short rest, 15 minutes long rest after four completed focus blocks**, all adjustable. The timer runs from cloud timestamps and recovers after reload. At the end of focus, the local Spotify **playlist embed** is asked to pause **before the alarm**; the phone follows the cloud rest countdown. After rest, another alarm is attempted and the next focus is started manually. Music playback is optional and limited to the **local embed**; we never transfer playback to the TV or control other Spotify devices. Spotify may restrict full playback or autoplay depending on its account/embed rules. The Pomodoro still works without music.

**Focus Statistics** is a separate dashboard opened from the floating widget, with today's completed Pomodoros, focus time, short/long breaks and seven-day history. Only finished sessions are recorded; skipped and paused sessions do not produce false completions. All reporting dates use Asia/Manila.

The timer can float in any of four browser corners and minimizes during focus, expanding for rest. It cannot stay always on top of unrelated Windows applications or guarantee alarms when all browsers are closed. GitHub Pages service worker caches public shell files only, never private Firestore task or session contents.


## Phase 2: separate task risk from your next move

Overview now includes an action-control section with five queues: **My next move**, **Waiting on others**, **Scheduled reviews**, **Owner to verify**, and **Reviewed this sync**. The action owner comes from verified ClickUp Waiting On or assignee IDs, or an explicitly selected browser-only override. The dashboard never guesses who the signed-in user is in ClickUp; choose your ClickUp assignee from the available names and numeric IDs.

Set an optional **Next review** date on a task in Overview. Dates and owner selections now sync through **user-private Firestore documents**, once the cloud rules deploy successfully. The browser backup is imported once and is not the primary data store. Nothing writes back to ClickUp. If a ClickUp custom field named **Next Review Date** of type Date exists, the dashboard reads it; no new ClickUp fields were created.

Scheduled review dates move items out of the immediate My next move list until due, but red/amber health counters remain unchanged. Reviewed temporarily hides a task from Today until the next successful sync, but it never changes task health. Scheduled comments and Gmail messages are not treated as sent.

## Appearance and workstream priority

Choose **System**, **Light**, or **Dark** using the **Theme** selector in the header. System follows the device appearance and updates when the device preference changes. Light and Dark override it. The choice is restored from private Firestore after sign-in (the browser also keeps a nonauthoritative copy). No ClickUp records change.

Workstream handling priority (highest first):

1. **The Guild**
2. **Custom Orders**
3. **Product Roadmap** (reserved for later, **not connected**, excluded from all task counts)
4. **Improvement Initiatives**
5. **Ad Hoc Tasks**

The top navigation, Overview priority signals, one-at-a-time Focus queue, and the cross-workstream action queues follow this order. **Within each workstream**, red is shown before amber and earlier ClickUp due/review dates are displayed first. This means a Guild amber warning can appear before a Custom Orders red warning in the combined queue; use the **Red only** filter to inspect red items across all workstreams. Health scoring itself remains unchanged.

## Daily workflow: one alert at a time

1. Open Overview. The red/amber numbers show **actual health flags** across four synchronized sources, not your personal to-do count.
2. Use **Address the next alert**. The default **Needs my review** queue shows outstanding red/amber tasks except those marked Reviewed this sync or scheduled for a future review.
3. **Open in ClickUp**, check the actual facts, and use **Copy prompt** if you need help investigating.
4. Under **What did you find?**, choose exactly one guide:
   - **Fix / update:** You can make the actual correction or take the required action. Do it in ClickUp; wait for the next sync to confirm whether the warning clears.
   - **Waiting / follow up:** Another person owns the next move. Verify the real owner and that your request was sent, then set **Who needs to act?** and **When should I check back?**. These choices save to **your private cloud storage**, with a visible success or error indicator. Future review dates remove tasks from the immediate queue but not from red/amber counts.
   - **Need help verifying:** You cannot yet establish the facts or owner. Inspect ClickUp and optionally use **Copy prompt**. Keep the alert open until you have evidence.
5. Only use **Reviewed** to set aside an already-checked item until the next sync. **Next** moves your focus to another task; neither action clears health.
6. Want the whole picture? Expand **Workstream health**, **Action queues**, or **All red and amber alerts**.

A quiet focus queue does **not** mean all health risks are cleared. Genuine success is when both red and amber counters reach zero through verified operational updates, with green tasks still moving toward completion.

## Current navigation

Five dashboard views are available: **Overview** plus four independently scored workspaces. Overview opens by default on the first visit after this update; later visits remember the last selected workspace in the browser.

- **Overview (guided)**: four small health counters and one **Address the next alert** card with Fix / update, Waiting / follow up, and Need help verifying choices. Review red/amber work **one task at a time**, set a next review date, choose/verify the next owner, open ClickUp or Copy prompt, and move forward with Previous/Next. Workstream breakdown, all action queues and full priority list are collapsed until needed. The underlying red/amber health counts never disappear because of a skip, Reviewed or scheduled follow-up.
- **The Guild**: Today displays only red/amber Mold & Sample Tracker alerts. On-track displays the green tasks, including their target dates, filters and Copy prompt buttons. Guild-specific counters do not include Custom Orders.
- **Custom Orders**: Today displays red/amber active order alerts, follow-ups, closeout warnings and parked work. History preserves the existing order outcomes. On-track displays green active orders plus delivered orders without closeout warnings.
- **Improvement Initiatives**: Today / On-track follow list `1400670000001914`, using confirmed statuses, assignees, due-date checkpoints and freshness.
- **Ad Hoc Tasks**: Today / On-track follow list `901327827443`, using confirmed statuses, assignees, priority, due-date checkpoints and freshness.
- The green summary card in every workspace opens that workspace's On-track tab. Red/amber summary cards now filter the corresponding Today's alerts.
- Green is a current health assessment, not a promise that the task is complete.
- All sync, security and ClickUp changes remain read-only, and the source of truth is ClickUp.

The future **Product Roadmap**, expanded five-workstream Overview, next-follow-up management, weekly trends and **Gmail thread mapping** remain proposals; see [Future development plan](docs/NEXT_PHASES.md). No Product Roadmap or Gmail source has been connected. Ad Hoc Tasks and Improvement Initiatives are now included in the scheduled read-only sync.

## Temporary Reviewed checkbox

- Every red or amber Custom Orders or Guild alert has a **Reviewed** checkbox. Checking it hides that task from every attention view in its workstream immediately, without changing ClickUp or Firebase.
- The review is stored in private Firestore for the current successful ClickUp snapshot, and synchronizes across authenticated devices. It is temporary and will return after the next successful ClickUp sync if unresolved.
- On the **next successful GitHub Actions sync**, a task with an unresolved alert reappears marked **Still needs attention**. A resolved task no longer appears in the attention queue. Failed or repeated reads of the same snapshot never expire a review.
- **Show reviewed** restores all hidden items early, independently for Custom Orders and Guild.
- The site's **Refresh view** button only reloads the saved Firestore snapshot. It does not trigger a new ClickUp API synchronization. The normal scheduled sync continues every 30 minutes.
- This requires no additional ClickUp API calls and no Firestore security rule changes. Do not confuse a reviewed item with a resolved health warning.

## December 13, 2026 Playbook alignment (R66, R99, R100)

The board remains a **read-only snapshot and alerting tool**. A warning is not proof of late production, client silence, unpaid balances, sample approval or factory feasibility. Case resolutions must be sourced from the order's actual ClickUp comments and full email thread, then approved by EJ before any ClickUp edit or communication.

- **Playbook stages:** Inquiry, Quote sent, Sample, Client approval, Awaiting deposit, Production, Final payment, In shipping and Issue in the active pipeline; Delivered in the 30-day Closeout watch; Paused in Parked; Complete/Abandoned/Cancelled terminal. ClickUp's legacy `sample invoiced`, `sample shipped`, `artwork: ...`, `pre-production confirm` and `in production` names are mapped to their new stage labels. The board displays the raw ClickUp name for legacy values so a mapped stage is never mistaken for an actual field edit. Mold orders may receive a deposit before their digital proof/sample, unlike no-mold orders.
- **Payment gates:** No Payment Needed is valid for confirmed no-bill/trade/credit arrangements. Sample Paid in Sample is not automatically treated as a missing production deposit. A blank or ambiguous payment field is a verification flag, not evidence the client failed to pay. Multiple Order is not automatically proof of a settled balance. Production and shipment require separate payment/approval checks.
- **Delivered On and 30-day watch:** Deliveries are dated from the explicitly recorded Delivered On custom field, never inferred from the task update or prior shipment due date. Until the date field exists or is filled, a Delivered task gets an amber verification flag. At 30 days, the board flags **closeout review** rather than auto-completing; all shipments, payments, assigned comments, customer issues and required reconciliations must still be checked. Within the watch window, a green Delivered task is still unfinished.
- **Issue:** Issue is a nonterminal active stage with an explicit red alert, Issue Type and Waiting On checks, and a follow-up due date. Only Drew-approved remedies can be offered. On resolution, the new Delivered 30-day watch must be recorded from the resolution date; the board never assumes that has happened.
- **Follow-up and Abandoned:** The board never reads email, so it cannot certify 30 days of silence since NF's last outbound message or that zero payments were received. Its H11 alert is an explicitly conditional review of longstanding, unmarked quotes. Inquiry is not considered stalled merely because the customer is deciding; Paused is never marked Abandoned.
- **Milestones:** An overdue ClickUp due date means a scheduled checkpoint passed, not proof of a missed supplier delivery promise. A blank Production ETA is acceptable until Vicky verifies production start. The dashboard does not fabricate an ETA.
- **Setup gaps:** Missing ClickUp fields (Delivered On, Issue Type or Sample Paid option) and legacy statuses in use are reported from the existing custom-field/list-task sync response. The UI supports the new stage names in advance of the separate ClickUp configuration, but never creates, renames or updates ClickUp statuses or fields.

The **Copy prompt** now asks for a sourced, per-warning case resolution: confirm actual task/thread evidence; classify the flag; propose minimal ClickUp field updates with sources; hold changes and communications for EJ approval; and predict the next synced state. The Guild tracker keeps its own rules and is not affected by New Custom Orders payment, status or delivery rules. The previous every-30-minute sync and snapshot-scoped Reviewed checkbox are unchanged.

## What each queue means

- **Live custom-order pipeline:** Inquiry through In shipping, with Issue included as a visible active stage. Red/amber/green flags are evidence-review triggers based on recorded stage, milestone, Waiting On and payment fields.
- **Delivered / closeout:** Delivered is not Complete. Its own queue uses Delivered On to monitor a 30-day watch with no open Issue, rather than the old shipment due date or Waiting On age. Missing dates and unverified payment are flagged. After 30 days, the board prompts actual closeout reconciliation, never automatic completion.
- **Mold & Sample Tracker:** A separate queue of tasks from The Guild, list ID `901329093756`. The status system differs from custom orders (`not yet started`, `in progress`, `complete`), so we apply target-date and freshness checks instead of copying payment or Waiting On rules. Overdue target dates are red. A future target date is green unless it is within 2 days (amber). Missing target dates are amber. For items with no future target date, 4+ days since update is amber and 8+ days is red. Completed items are hidden from active lists.
- **History:** Applies to New Custom Orders only. Stage duration history accumulates from observed changes.

The tracker does not pull task descriptions, supplier emails, or attachment contents. Open the task in ClickUp for detailed instructions. Everything remains read-only: no ClickUp changes, messages, emails or customer follow-ups are sent.

## Key files

- `public/`: Static browser dashboard, GitHub Pages deploy payload.
- `public/firebase-config.js`: Public Firebase web-app config only.
- `firestore.rules`: Denies reads to anyone except the configured, verified account; denies client writes.
- `src/`: Pure scoring rules and read-only ClickUp integration.
- `scripts/sync.mjs`: Scheduled sync runner.
- `.github/workflows/pages.yml`: GitHub Pages site deployment.
- `.github/workflows/deploy.yml`: Deploy Firestore security rules / optional Firebase Hosting.
- `.github/workflows/sync.yml`: Read-only ClickUp sync, gated off by default.
- `tests/`: Offline rule tests (`npm test`).

## Free tier and security notes

GitHub Pages and Firebase Spark have free quotas, but no service should be considered permanently unlimited. Leave billing disabled. This public GitHub repository is **not** a safe storage location for private credentials or live company data. Firebase authorization is enforced by deployed Firestore rules, not by the browser's email domain check alone.

The v1 board does not read Gmail, WeChat, comments or Shopify, and it never changes ClickUp tasks. Its payment-related warnings reflect ClickUp's recorded fields and require human verification.


## Product Roadmap: launch-priority triage (before Phase 3)

The fifth workspace reads New Product Roadmap in ClickUp (list `901328341270`).
Only scheduled product leaf tasks with verified resolved dependencies are placed
in active monitoring. Product Name template task `86ak8fd13` and its entire
descendant hierarchy are excluded. Products in Parking Lot or On Hold do not
generate operational alerts; Parking Lot receives a separate monthly review
draft for Drew that the board **does not send**.

Scheduled work is ordered by Target Launch (Q1 before Q2); task health and
ClickUp checkpoints are shown independently. Project Progress is displayed
directly from ClickUp's automatic progress custom field, not recomputed.
Missing dependency data must result in an explicit source warning, not
false green. Firestore stores only the existing authorized user-private action
and Reviewed information. GitHub's read-only ClickUp sync publishes the
roadmap summary, not task descriptions, comments, email, files or secrets.


## Phase 3 weekly health trends (current)

The Overview panel now contains **Weekly health trends**, collapsed until
opened. It starts with the first successful five-source read following Phase 3
deployment; prior weeks cannot be inferred. The last 12 Monday-start Manila
calendar weeks show newly flagged red/amber tasks, warnings cleared while
active, clears without ClickUp status changes, observed Complete/Done transitions,
warnings persisting for seven or more calendar days, roadmap dependency-blocked
task counts, and persistent dependencies.

A health warning turning green is not verified manufacturing progress, return
on investment, or evidence of an individual contribution. Cancelled, paused,
parked, removed, and unverified tasks never get automatically credited as
resolved. The source-coverage section shows each successful list read, the number
of tasks inspected, API calls, and any data-quality warning.

Server-side Firestore holds only compact task IDs and observed states; the
published authenticated snapshot contains aggregate weekly totals without
raw task history. Weekly totals retain the latest 12 calendar weeks. Failed
source reads do not publish partial snapshots or trend movement. The app
remains read-only toward ClickUp.

Future items, deliberately **not yet implemented**, are a role-specific Drew
view, weekly and monthly management digests, and possibly an evidence ledger.
A separate authorization and approval of source/destination and distribution
are required before any Google Sheet update or digest automation. See
docs/NEXT_PHASES.md.

## Phase 4: Gmail pointers in Custom Orders

Open **Custom Orders > Gmail links**. Choose a visible order, paste its exact
Gmail thread link or API ID, assign a category and manually select Needs review,
Reply needed, Waiting, or Informational. The app stores only task/thread pointers
and user-entered action status in Firebase under the approved user's private
collection. Unlinking does not delete anything in Gmail.

**Optional separate Google consent:** The Connect Gmail metadata button requests
gmail.metadata through Firebase Google reauthentication. It does not scan the
mailbox. Clicking Check metadata reads only an already-linked thread, and shows
the subject, message count, last date and direction in temporary browser memory.
No Gmail headers, message bodies, API tokens or email addresses are persisted.
Gmail API access requires company configuration and restricted-scope approval.
If access is unavailable, manual thread links still work.

No automatic subject matching, scheduled sends, ClickUp writes, decision
approvals, mailbox scans or messages to Drew are implemented here.

## Gmail seed CSV import

Use **Custom Orders → Gmail links → Import verified Gmail matches** to link
already-matched work conversations in one operation. The upload is validated
entirely in the signed-in browser: exactly five columns
`taskId,threadId,url,category,action`, a canonical Gmail thread URL, a
ClickUp task visible in the current board, and an allowed category.
All imported actions must be `reference`; the importer deliberately does
not infer that a response or a ClickUp update is due. It skips already-linked
records instead of overwriting personal classifications. The user previews
counts and explicitly clicks Import before any Firebase write. Neither
Gmail nor ClickUp are modified, and the CSV is never committed to GitHub.

One-time discovery scans done through ChatGPT's authorized Gmail and ClickUp
connectors are separate from the browser's Gmail OAuth metadata permission.
The dashboard itself still does not scan all mailbox messages automatically.

## Device-local workspace navigation

The currently selected Overview, Guild, Custom Orders, Product Roadmap,
Improvement Initiatives or Ad Hoc workspace is remembered in each device's
browser storage. Navigating on desktop no longer writes the `workspace` field
into shared Firestore preferences, and legacy cloud workspace values are ignored.
This does **not** change synchronization of explicit task annotations,
reviewed flags, theme preferences, owner assignments or focus session state.

## Diagnosing Gmail metadata access errors

The optional **Connect Gmail (metadata only)** popup authorizes the separate
dashboard's OAuth client. This is NOT the same connection as ChatGPT's Gmail
plugin, and successful Google sign-in does not imply that the Gmail API is
enabled for this app. A 403 is a Google service response, not a Firestore
link failure. Clicking **Check metadata** now reports Google's specific error
reason (service disabled, insufficient scopes, admin policy or generic denial).
The app does not display the full Google error body or any access token.

If it reports `SERVICE_DISABLED` or `accessNotConfigured`, a Google Cloud
project owner must enable the Gmail API in the Cloud Console for the dashboard
Firebase project `custom-orders-mgmt-dashboard`. If it reports
`insufficientPermissions`, review the OAuth consent configuration and grant of
the restricted `https://www.googleapis.com/auth/gmail.metadata` scope. If
blocked by organizational policy, a Google Workspace administrator must review
**Security > Access and data control > API controls > App access control** and
decide whether the exact dashboard OAuth client may use this scope. Do not
attempt to bypass company restrictions. Existing manual Gmail thread links
remain usable even without this permission.

Official references:
https://developers.google.com/workspace/gmail/api/guides/handle-errors
https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.threads/get
https://developers.google.com/workspace/gmail/api/auth/scopes
https://knowledge.workspace.google.com/admin/apps/control-which-third-party-and-internal-apps-access-google-workspace-data
