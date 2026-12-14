# Guild production timeline: private read-only Google Sheet connection

**Integration status (verified December 14, 2026):** The user enabled Sheets API, configured the sheet Viewer share and GitHub variable. GitHub Actions run `49248788371` successfully logged `Guild production timeline read: 17 products, 2 sheet-labeled risks.` The authenticated browser presentation was not independently verified. The production timeline remains an independent planning view, not ClickUp task-health evidence.

## Scope and source

Source: the existing **NF_Guild_Production_Timeline** Google spreadsheet, **Timeline** tab (gid 1123785545). It is not edited by this integration. The second **Quote Data** tab and formulas are not changed. The sync reads formatted cells \`'Timeline'!A1:V120\` and stores a bounded snapshot of source parameters and product rows in the existing **authenticated Firestore** board document. Nothing from the spreadsheet is committed to the public repository or shown to unauthenticated visitors.

The data includes product, quantity, mold/sample/production/packing/shipping durations, dates, boat buffer, CNY delay, source status, source health and planning notes. They remain labeled **spreadsheet planning estimates**, not confirmed production evidence. No attempt is made to infer ClickUp task IDs, join product names, or re-score ClickUp warnings from this sheet.

## Steps to enable automatic sheet reads

1. Locate the existing Firebase service account associated with this Health Board. The GitHub workflow already authenticates using the secret named \`FIREBASE_SERVICE_ACCOUNT\`. Its JSON has a \`client_email\`. Find the matching email securely in **Google Cloud Console > IAM & Admin > Service Accounts** for the Health Board's Firebase project. Do not paste the JSON key or email into GitHub public code or this chat.
2. Open the exact Guild spreadsheet from the owner-managed **Norse Foundry Google account** and **Share** it with that service account **as Viewer**. Do not make it public, do not grant Editor, and do not add another spreadsheet.
3. In the Google Cloud project associated with this service account, enable the **Google Sheets API** if it is not already enabled. This permits a service-account request scoped to \`https://www.googleapis.com/auth/spreadsheets.readonly\`, not Sheet writes.
4. Go to GitHub repository **Settings > Secrets and variables > Actions > Variables > New repository variable**. Set **Name** \`GUILD_TIMELINE_SHEET_ID\` and **Value** to the original Guild production spreadsheet ID from the link the user supplied. The value is a file identifier, **not** a token or a service-account key.
5. Use the existing cron-job.org dispatch / GitHub Actions **Sync ClickUp read-only** workflow. The same successful sync will now attempt one private Google Sheets read after fetching the five ClickUp lists. The workflow \`Run npm run sync\` log should contain \`Guild production timeline read: N products, N sheet-labeled risks.\`. Verify that counts align with the current sheet and no API error appears.
6. Open the signed-in dashboard, select **The Guild > Production Timeline**. Check project dates, product count, source health, boat buffer and the Gantt against the live Sheet. The planning view includes its **last successful Sheet read date** independently of ClickUp sync timestamps.
7. Confirm two unattended external-scheduler runs update the source as expected. **Only then** claim the Sheet integration is operational.

## Fail-safe behavior

- If the GitHub Actions variable is missing, the app displays **Production sheet not connected yet**. Existing ClickUp syncs continue.
- If the Sheet returns 403/404, the Google Sheets API is not enabled, or credentials fail, the system marks the Sheet as **unavailable** or, if previously read, **stale**, while leaving the ClickUp sync fully operational. Last valid timeline data is preserved but explicitly labeled stale.
- No Sheet health signals are counted in the ClickUp red/amber/green totals or cross-workstream priority queues. The risk number is **provided by the Sheet** and may differ from ClickUp.
- Dates and notes are source-provided estimates and should be confirmed with the authorized owner before customer-facing commitments.
- The existing read-only service account is reused with a limited Sheets OAuth scope. No new credential or third-party service account is stored.
- Keep the sheet private. Never publish as CSV to bypass OAuth, commit its product notes to the public repo, or turn it into a publicly readable spreadsheet.

## Verification and rollback

- Run \`node --test tests/guild-timeline.test.cjs\`, or review the GitHub Actions job **Guild production timeline regression tests**.
- For temporary removal, clear the GitHub Actions variable \`GUILD_TIMELINE_SHEET_ID\`. New syncs will show the planning source unavailable, while ClickUp queues continue without interruption.
- A disabled source does not automatically purge historical Firestore documents. Separate data removal requires explicit approval and a retention review.
