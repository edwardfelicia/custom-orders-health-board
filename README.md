# NF Operations Health Board

Read-only dashboard for Norse Foundry custom orders and The Guild Mold & Sample Tracker. The static website is hosted using **GitHub Pages**, with **Firebase Authentication + Firestore** as the protected backend and **GitHub Actions** for read-only ClickUp synchronization.

## Deployment state

- GitHub Pages deployment workflow exists in `.github/workflows/pages.yml`.
- The public GitHub repository contains no real orders or private credentials. The website itself is public, while synced order and mold/task metadata are protected by Firestore rules.
- Firebase client configuration in `public/firebase-config.js` is currently a placeholder.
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

The separate GitHub Action `Deploy Firebase app` can deploy Firestore rules (and optionally unused Firebase Hosting assets). It requires setup in **Settings > Secrets and variables > Actions**:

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

The sync reads the `New Custom Orders` and `Mold & Sample Tracker` ClickUp lists, sanitizes task fields, and writes one snapshot to protected Firestore. It excludes contact details, invoice email, shipping address, task descriptions, comments, and attachments.


## Current navigation

Two independent workspaces are available. The Guild opens by default on a new browser and the last-selected workspace is remembered locally.

- **The Guild**: Today displays only red/amber Mold & Sample Tracker alerts. On-track displays the green tasks, including their target dates, filters and Copy Claude prompt buttons. Guild-specific counters do not include Custom Orders.
- **Custom Orders**: Today displays red/amber active order alerts, follow-ups, closeout warnings and parked work. History preserves the existing order outcomes. On-track displays green active orders plus delivered orders without closeout warnings.
- The green summary card in either workspace opens that workspace's On-track tab.
- Green is a current health assessment, not a promise that the task is complete.
- All sync, security and ClickUp changes remain read-only, and the source of truth is ClickUp.

The future **five-workstream overview** and **Gmail thread mapping** are proposals only; see [Future phases](docs/NEXT_PHASES.md). No new ClickUp lists or Gmail scopes are connected in the current phase.

## Temporary Reviewed checkbox

- Every red or amber Custom Orders or Guild alert has a **Reviewed** checkbox. Checking it hides that task from every attention view in its workstream immediately, without changing ClickUp or Firebase.
- The review is stored in this browser's local storage for the current successful snapshot only. It persists across reloads in the same browser but is not synchronized to other browsers or devices.
- On the **next successful GitHub Actions sync**, a task with an unresolved alert reappears marked **Still needs attention**. A resolved task no longer appears in the attention queue. Failed or repeated reads of the same snapshot never expire a review.
- **Show reviewed** restores all hidden items early, independently for Custom Orders and Guild.
- The site's **Refresh view** button only reloads the saved Firestore snapshot. It does not trigger a new ClickUp API synchronization. The normal scheduled sync continues every 30 minutes.
- This requires no additional ClickUp API calls and no Firestore security rule changes. Do not confuse a reviewed item with a resolved health warning.

## What each queue means

- **Live custom-order pipeline:** Inquiry through Shipping. Red/amber/green flags follow the custom-order stage gates, due dates, Waiting On and payment record.
- **Delivered / closeout:** Delivered is not Complete. It has its own queue. The old shipment due date and Waiting On age no longer produce false lateness warnings here. A specifically incomplete payment marker is red; a missing marker is amber to verify. Deliveries older than 7 days require an amber reconciliation review. Only complete/cancelled/abandoned leave the tracked custom-order workflow.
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
