# Firestore storage meter | One-time setup

**Diagnostic update (December 14, 2026):** Code now classifies HTTP 403 using allowlisted Google RPC status, structured ErrorInfo reason, known legacy reasons, and coarse message hints without exposing provider messages or credentials. When the reason is unknown, it makes one additional **read-only** request to Cloud Monitoring metric descriptors using the same OAuth token, logging only a categorical result (e.g. `descriptor=OK` or `descriptor=HTTP_403`). The diagnostic request does not change Cloud IAM, project billing, Firestore Rules, or database data. A successful descriptor probe proves limited Monitoring endpoint access, not necessarily time-series access. Inspect the next **push-triggered** sync's `Firestore storage gauge unavailable` entry for `rpc=`, `reason=`, `hint=`, `info=`, `permission=`, and `descriptor=`. Do not treat a categorization as proof of the root cause; this remains disconnected until real bytes are read.


**Latest diagnosis (Dec 14, 2026):** After user saved Monitoring Viewer on `firebase-adminsdk-fbsvc@custom-orders-mgmt-dashboard.iam.gserviceaccount.com`, run [49270142607](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49270142607) confirmed that the configured GitHub service-account identity **matches this IAM principal**. Monitoring nonetheless returned **HTTP 403 (reason=UNSPECIFIED)**. Do **not** assign yet another role or assume it is working. Verify **Cloud Monitoring API** appears in **APIs & Services → Enabled APIs & services** on project `custom-orders-mgmt-dashboard` (not merely that a button was clicked in another project). A brief IAM propagation delay may also affect the result.


**Update (December 14, 2026):** User reports completing Cloud Monitoring API enablement and Monitoring Viewer grant. Manual sync `49268255541` skipped the gauge due to cached failure backoff, so commit `ac7157e9` now bypasses that cooldown for manual syncs and main-branch source pushes. Live push sync [49268654800](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49268654800) **retried the Monitoring API and still returned HTTP 403**. The project is not yet confirmed connected. Verify Monitoring Viewer belongs to the exact GitHub Actions service account on the exact `custom-orders-mgmt-dashboard` project, and allow for normal IAM propagation before retrying a manual workflow.

**Observed initial state (December 14, 2026):** GitHub Actions sync [49266740114](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49266740114) logged `Firestore storage gauge unavailable: Monitoring access denied (403)` while the rest of the ClickUp sync succeeded. The strip therefore correctly reads **Not connected**. Do not treat it as 0%. Owner must enable API and/or grant the IAM role below, then test again.

**Purpose:** Activate the slim storage bar at the top of the private NF Operations Health Board. The bar is already designed to show **Not connected** until it can read a real storage sample. This prevents a misleading "0%" figure when permissions are missing.

## What the bar measures

The existing read-only GitHub Actions sync queries Cloud Monitoring's gauge:

\`firestore.googleapis.com/storage/data_and_index_storage_bytes\`

The filter applies specifically to the \`(default)\` Firestore database within project \`custom-orders-mgmt-dashboard\`; it includes **data plus index storage**. The bar compares this sample with the Firestore Standard **1 GiB free stored-data allowance**, which is not a cap on billed projects. It changes to amber at **70%** and red at **90%**. Data may lag and is an estimate; it does **not** measure document reads/writes, backups, PITR, egress, total Firebase expenses, or billing statements.

## Enable the source, without granting unnecessary permissions

1. Open [Google Cloud Monitoring API](https://console.cloud.google.com/apis/library/monitoring.googleapis.com?project=custom-orders-mgmt-dashboard). Confirm the selected project is \`custom-orders-mgmt-dashboard\`. Click **Enable**, or confirm the button says **Manage** if already enabled.
2. Open the [Google Cloud IAM page for the same project](https://console.cloud.google.com/iam-admin/iam?project=custom-orders-mgmt-dashboard). Find the **same service-account email** used as \`client_email\` by the repository's existing \`FIREBASE_SERVICE_ACCOUNT\` secret. The expected Firebase Admin SDK identity shown during initial integration was \`firebase-adminsdk-fbsvc@custom-orders-mgmt-dashboard.iam.gserviceaccount.com\`; match the actual key identity rather than assuming. **Do not paste the JSON private key into chat.**
3. Grant the service account **Monitoring Viewer** (\`roles/monitoring.viewer\`) on this one Firebase project. This role provides read access to Cloud Monitoring metrics, including \`monitoring.timeSeries.list\`. Do not give it Owner or Editor just for the meter. Do not loosen Firestore Security Rules.
4. Open [Sync ClickUp read-only workflow](https://github.com/edwardfelicia/custom-orders-health-board/actions/workflows/sync.yml), choose **Run workflow**, select \`main\`, and confirm the completed job. In the \`npm run sync\` logs, look for **\`Firestore storage gauge read: <bytes> bytes\`**. Only then is the data source verified. The monitoring check is optional; ClickUp sync should remain successful even if Monitoring is not ready.
5. Refresh the [private dashboard](https://edwardfelicia.github.io/custom-orders-health-board/public/). The slim strip under the top navigation should show a real number such as \`12 MiB / 1 GiB\`, a progress bar and its Firebase usage link. **Do not treat the example as the measured value.** If it still says **Not connected**, inspect the Monitoring API and role above.

## Refresh behavior and safeguards

- The GitHub worker checks approximately **every 6 hours** on success; when unavailable it retries after **1 hour**. The existing dashboard refresh button only reloads the latest protected Firestore snapshot, not Google Cloud Monitoring directly.
- The bar **never** guesses the database size from document counts, app asset sizes, board JSON or ClickUp data. When disconnected, it labels **Not connected** without showing a percentage; when monitoring fails after a prior reading it shows **stale** rather than healthy.
- The reading is included in the protected Firestore \`board/current\` snapshot. No additional browser credentials are used. Source access is limited to the existing project's service account, with \`monitoring.read\` scope and read-only IAM role.
- The bar warns visually but does **not** send email, trigger automatic deletions, change billing, or stop the application. Monitor reads/writes/billing separately in the official [Firestore Usage page](https://console.firebase.google.com/project/custom-orders-mgmt-dashboard/firestore/usage).
