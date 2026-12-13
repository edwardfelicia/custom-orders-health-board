# Custom Orders Health Board | private GitHub + Firebase Spark

A GitHub-ready port of the existing Apps Script app. The dashboard is a static web app on Firebase Hosting. A private GitHub Actions workflow reads one ClickUp list via GET requests and stores a sanitized snapshot in Firestore. The browser reads Firestore only after Google sign-in, enforced by restrictive Firestore rules.

**Status:** Source code and offline tests are prepared. **Not deployed and not connected to ClickUp.** No real client orders are bundled. The hosting site may be publicly reachable, but the data stays behind Firestore rules.

## Important approval and ownership decision

The original specification called for an NF-owned Google account and data Sheet. This GitHub/Firebase variation instead uses a personal repository and possibly a personal Firebase account. **Get Drew's explicit permission before storing NF client/order data in personally controlled Firebase or GitHub Actions**, including permission to hold a ClickUp access token in the private repository's encrypted secrets. Do not activate the live sync until then. A private GitHub repository is not a substitute for employer approval. Ideally use NF-owned Firebase project and a company-approved GitHub repository while retaining personal GitHub as code source only.

## What this version does

- Displays Today, History, all 12 health rules, overdue dates, My Move and grouped chase lists, with synthetic test fixtures kept separate from the deployment files.
- Reads `New Custom Orders` only, including closed tasks, on a 30-minute GitHub Actions schedule if explicitly enabled.
- Reduces ClickUp fields to only order name, URL, status, waiting-on, payment marker, due dates, company and order number. Does **not** copy description, contact details, invoice email, shipping address, comments, or task attachments.
- Works on desktop and phone. No ClickUp writes, mail, Shopify requests, or AI API calls.
- Initially restricts Firestore board document reads to `questmaster@norsefoundry.com` only. Add more viewers by editing and redeploying rules, not by making the database public.
- **Refresh view** reloads the stored Firestore snapshot. It does **not** trigger a new ClickUp API sync. For an immediate API sync, manually run `Sync ClickUp read-only` in GitHub Actions. Scheduled sync runs every 30 minutes after activation.

## Step 1: Upload source to your existing private GitHub repo

Unzip the bundle and upload its **contents**, not the zip itself, at the repository root. The `.github/workflows` folder must be preserved. In GitHub: Add file > Upload files, commit to `main`. GitHub's upload interface may hide dotfiles in some environments; use `git` CLI if that happens.

## Step 2: Create a FREE Firebase project

1. Go to https://console.firebase.google.com and click **Add project**. Keep it on **Spark (free)**, no billing or payment card. Name it, e.g. `nf-custom-orders-board` if available.
2. Under **Build > Authentication > Sign-in method**, enable **Google** sign-in and select a support email. Authorized domains should include the Firebase Hosting domain.
3. Under **Build > Firestore Database**, create the default database. Choose **production mode** (restricted). Pick a region; verify location before confirming (Firebase projects may not allow changing the Firestore database location later). Do not add any sample orders.
4. Under **Project settings > Your apps**, add a **Web app**. Firebase will show `firebaseConfig`, including `apiKey`, `authDomain`, `projectId`, and `appId`.
5. Update `public/firebase-config.js` in the GitHub repository using those *web config* values. These are public project identifiers, not a private access key. Never put a service-account private key or ClickUp token there.

## Step 3: Configure GitHub Actions

In your private GitHub repo, open **Settings > Secrets and variables > Actions**.

**Repository variables**:
- `FIREBASE_PROJECT_ID`: Firebase project ID from project settings.
- `LIVE_SYNC_ENABLED`: `false` for now. Only set to `true` after specific company approval and a successful secure deployment.

**Repository secret**:
- `FIREBASE_SERVICE_ACCOUNT`: In Firebase Console > Project settings > Service accounts > Generate new private key, download JSON locally and paste its **entire JSON** into this GitHub Actions secret. Delete the downloaded local copy when safely stored. Never commit the JSON.

**Later, only with company authorization**, add `CLICKUP_TOKEN` as another encrypted GitHub Actions secret. Generate it in ClickUp > Settings > Apps; treat it as potentially broad account access, even though this code uses GET only. Do not paste it in ChatGPT.

## Step 4: Deploy, then verify sign-in

In GitHub go to **Actions > Deploy Firebase app > Run workflow**. This runs `firebase deploy --only hosting,firestore:rules` with the service account, creates the static site, and deploys restrictive database rules.

Visit `https://YOUR_FIREBASE_PROJECT_ID.web.app`. Sign in with the approved `@norsefoundry.com` Google account. Before first sync, it should show **No live sync yet**, rather than any real orders. Test signing in from an unauthorized personal Gmail account: it must not reveal board data. Firestore rules, rather than the sign-in popup's domain hint, provide the actual access protection.

## Step 5: Activate read-only ClickUp sync after approval

1. Add the authorized `CLICKUP_TOKEN` repository secret.
2. Set `LIVE_SYNC_ENABLED` repository variable to `true`.
3. In **Actions > Sync ClickUp read-only**, click **Run workflow** once. The Action should log the number of tasks and GET calls, not any actual task names or client data.
4. Open the dashboard and press **Refresh view**. You should now see red/amber/healthy orders and your chase queues.
5. The Action then runs at minute 10 and 40 of each hour (GitHub scheduling may be delayed). If suspended or errors occur, inspect GitHub Actions logs; the board will warn when the last successful sync is stale.

## Testing and upkeep

Locally, install dependencies with `npm install`, run `npm test`. Only `npm run sync` accesses real services and requires secrets. `npm run deploy` requires Google credentials and Firebase project selection.

To adjust H1-H12 warning thresholds, edit `CONFIG_DEFAULTS` in `src/board-core.cjs`. Unlike the original Apps Script version, this GitHub/Firebase port does not yet offer editable thresholds in a Google Sheet; it is a code change and redeploy of the scheduled sync on the next run.

### Limitations / costs / privacy

- Firebase Spark and GitHub Free have usage quotas and GitHub Actions private-repository included minutes. This workload is expected to fit free quotas but is not guaranteed at $0 under any future policy or usage level. **Keep billing disabled.**
- Firebase Hosting assets (HTML/CSS/JS) are publicly deliverable, though Firestore rules protect the underlying order data. Store no client names or ClickUp tokens in the repository or public web config.
- Firebase service-account credentials in a personal GitHub repository are powerful. Limit access to that repository and enable 2FA. For stronger long-term security, replace JSON keys with short-lived workload identity federation under an NF-managed Google Cloud project.
- The database uses one latest board document and a capped history buffer. Very large lists may exceed Firestore document size; syncing fails safely instead of losing the last good snapshot.
- The app does not read Gmail, Shopify, comments, or WeChat. Payment flags are based only on ClickUp fields and need human verification.
- This is the **Firebase variant**. The original Apps Script variant stays in the previously provided ZIP, and is not needed for this deployment.
