# External ClickUp sync: 30-minute setup and verification

**Status (2026-12-14): ACTIVE, VERIFIED ON OBSERVED RUNS.** The owner configured cron-job.org, and multiple unattended `workflow_dispatch` runs logged `Origin=external-cron` and completed successfully. In particular [run 49260270579](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49260270579) confirmed a successful ClickUp sync, Guild Sheet read and weekly archive update. Future uptime depends on the external scheduler and GitHub token; verify current runs before claiming it is still healthy. This document is for the **EJ** project and its specific authorized GitHub repository only.

## Why this is needed

The read-only ClickUp sync itself works when a GitHub Actions run begins. Recent GitHub history showed successful `push` and `workflow_dispatch` syncs but no `schedule` event from the native GitHub cron. Repeated workflow edits did not resolve missing scheduling events. The existing GitHub Action retains the ClickUp and Firebase secrets and does all data work. An external service should **only request a workflow dispatch**. It must not receive ClickUp credentials, Firebase credentials, customer data, or the project snapshot.

## One-time account setup (owner action required)

A practical no-cost option is [cron-job.org](https://cron-job.org/en/), which supports arbitrary HTTPS POST requests, headers, body and 30-minute schedules. Its hosted account is outside this repository and is **not connected to the current development tools**; the assistant cannot activate or verify it by merely committing this document.

1. In your GitHub account, create a **fine-grained personal access token** restricted to **only** the `edwardfelicia/custom-orders-health-board` repository. Give it the minimum permission needed for the dispatch endpoint: repository **Actions: Read and write** (plus the platform's mandatory metadata permission). Set an expiration you can manage and plan rotation. GitHub's API requires Actions/write even though the triggered **ClickUp sync itself is read-only**. The token has broader Actions control than just dispatching this workflow. Consider a GitHub App with narrower operational controls if you need stronger separation.
2. Log in to cron-job.org yourself and create a **single** job named `NF EJ - ClickUp snapshot every 30 min`. Keep its saved Authorization header private; anybody with that token can exercise its Actions permission. Do **not** paste the token into a public GitHub file, Project memory sheet, task comment or chat.
3. Configure the job as follows, with the **actual token value entered only in cron-job.org's private header field**:

   | Field | Value |
   | --- | --- |
   | URL | `https://api.github.com/repos/edwardfelicia/custom-orders-health-board/actions/workflows/sync.yml/dispatches` |
   | Method | `POST` |
   | Time zone | `Asia/Manila` |
   | Minutes | `17` and `47` |
   | Hours / weekdays / months / month days | Every |
   | Header | `Authorization: Bearer <YOUR_FINE_GRAINED_TOKEN>` |
   | Header | `Accept: application/vnd.github+json` |
   | Header | `Content-Type: application/json` |
   | Body | `{"ref":"main","inputs":{"trigger_origin":"external-cron"}}` |
   | Success HTTP status | `204 No Content` (this means accepted, **not** that the sync completed) |

4. Save the cron job **once** and enable provider failure notifications. Run its provider-side **Test** once. Confirm HTTP `204`. If the response is `401`, verify authorization header / token; `403`, verify repository Actions/write permission; `404`, verify the repo and workflow path. Treat non-204 as failure.
5. Check [the ClickUp sync workflow runs](https://github.com/edwardfelicia/custom-orders-health-board/actions/workflows/sync.yml) and inspect the `Record trigger source` step. A genuine cron-job.org dispatch should report `Trigger=workflow_dispatch Origin=external-cron`. It will **not** report GitHub event `schedule`. The run itself must finish with **success**, and the protected dashboard's last sync must advance.
6. Check **two consecutive unattended :17/:47 executions**, including the provider's request history, GitHub run result and the private dashboard's freshness. If both work, label external scheduling **verified**. Provider HTTP 204 alone is not sufficient. GitHub job timeouts, invalid secrets, or ClickUp API errors can still cause a failed sync.
7. **Only after verification:** disable the unused native schedule in `.github/workflows/sync-scheduler.yml` (remove its `schedule:` stanza but keep `workflow_dispatch` if you want a manual fallback). Avoid creating two active external cron jobs. The `sync.yml` workflow retains its shared concurrency lock and manual option. Do not delete history or Firebase data.

## Operational reminders

- This arrangement schedules **48 HTTP dispatch requests per day**, not 48 cron-job.org API management calls. The job simply calls the official GitHub dispatch endpoint; it cannot claim success for the underlying ClickUp API by itself.
- The existing Firestore snapshot write remains atomic and ClickUp calls remain read-only. The external scheduler stores only the GitHub Actions trigger token in its private job configuration.
- Protect the cron-job.org account with strong authentication; do not enable full response logging of sensitive authorization values. Rotate or revoke the token when the integration is retired, compromised, or expired, and update the header when rotated.
- GitHub workflow success is not a guarantee of a fresh browser view; the signed-in dashboard reads the protected Firestore snapshot, and its Refresh view control does not invoke ClickUp.
- If you prefer not to store even a repository-scoped GitHub token with an external scheduler, stop here and choose a separately approved provider with a managed GitHub App/OIDC flow rather than lowering repository security.
- Native GitHub cron is still present until the external scheduler is operationally verified. Because it has never produced observed events, it is not a proven fallback. Shared concurrency prevents simultaneous sync jobs but does not eliminate sequential duplicate syncs.
- Limits and behavior for cron-job.org: [provider FAQ](https://cron-job.org/en/faq/) and [API documentation](https://docs.cron-job.org/rest-api.html); for the GitHub endpoint see [Create a workflow dispatch event](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event).

## Acceptance evidence

Record without credentials:

- External cron configured and enabled: yes/no
- Provider test: timestamp (Manila), HTTP status
- Unattended run #1: scheduled time, GitHub run URL, conclusion, dashboard `last_sync`
- Unattended run #2: scheduled time, GitHub run URL, conclusion, dashboard `last_sync`
- Native schedule disabled after verification: yes/no
- Token rotation owner and expiration tracked in a private credential manager (never here)
