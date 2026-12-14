# Team follow-up dock | Explicit Waiting On in five ClickUp lists

## User-facing behavior

A small **Follow up** floating button opens a native HTML popover. Select any teammate discovered in the **Waiting On** dropdown options of the five connected lists (currently including Drew, Vicky, Emily, Arra and Tim) to review every nonterminal task explicitly marked `Waiting On` that person, then click **Copy draft**. Nothing is sent and no ClickUp tasks are edited by the dashboard. It works on every dashboard workspace, mobile and desktop.

The panel covers all five connected lists, not only Custom Orders and not only red/amber alerts. A green task or a currently blocked Product Roadmap task is included if its `Waiting On` field explicitly names the teammate. Reviewed tasks are temporarily hidden until the dashboard's next 6 AM Manila workday, consistent with the existing Reviewed behavior. Tasks in a completed/cancelled/closed state are excluded. A paused or held task remains visible if it is explicitly Waiting On someone, labeled as on hold; no delay is inferred. Duplicate task IDs and invalid external links are excluded.

## Authoritative ClickUp field setup, verified December 14, 2026

| Source list | List ID | Waiting On field ID |
| --- | --- | --- |
| New Custom Orders | `901327795187` | `91e265d2-9556-4ad8-8f69-1a18082d7484` (existing field) |
| The Guild Mold & Sample | `901329093756` | `a2c2d9cc-60f8-4a6c-9b42-95cbebdcb46f` (new field) |
| Product Roadmap | `901328341270` | `d9a3487c-b7d4-4681-a98a-1a5c7e580caf` (new field) |
| Improvement Initiatives | `1400670000001914` | `bfd57437-22de-435e-b3e6-6400100af1aa` (new field) |
| Ad Hoc Tasks | `901327827443` | `989cc6ea-9aa6-47e9-a16f-aa92697821e2` (new field) |

All five were re-read live and contain exactly one `Waiting On` dropdown each, with the options Drew, Vicky, Emily, Arra, Tim, Customer and Nobody. **Emily** was added to the pre-existing Custom Orders field without replacing its options. The four new list-level fields were created with no default and are **not required**. Existing task values have deliberately **not** been backfilled from assignees or other guesses. Users must select the actual next action owner in each task's `Waiting On` dropdown before it appears as a follow-up.

**Adding a new teammate:** Add their name as a **Waiting On** dropdown option in the ClickUp list or lists where they might receive follow-ups. The next successful read-only synchronization automatically discovers the option and displays a new teammate pill, including a count of zero when no tasks are waiting on them. No code change or hardcoded member list is required. The pill rail wraps and scrolls for larger teams. Generic `Nobody`, `Customer` and similar nonperson choices are not teammate filters; they remain valid field values. Joining the ClickUp workspace alone does not automatically add a member to these separate dropdown fields.

## Required review practice and missing-field candidates

The owner approved a mandatory **Waiting On reassessment** at task creation, relevant reply, stage or status change, handoff and each substantive AI task review. It requires checking the exact dropdown and live evidence, proposing a sourced correction, waiting for explicit authorization before editing, and re-reading ClickUp afterward. A task can be reviewed while ownership is still uncertain. **Nobody** must be an informed choice, not an automatic default. See [WAITING_ON_REVIEW_STANDARD.md](WAITING_ON_REVIEW_STANDARD.md) for Playbook-ready wording. The NF Custom Orders Playbook was subsequently updated with **R102** and a Process Map reference; other workstream-specific Playbooks are not confirmed updated.

All five **Copy prompt** variants now include the same review step, identify the latest saved Waiting On value, distinguish it from assignee and health, and require `Current | Proposed | Evidence (who, where, date)`.

The floating Follow up panel now has a **collapsed Waiting On to verify** section, displayed only when candidates exist. A candidate is an active task with a blank or unrecognized Waiting On choice and a ClickUp status suggesting a handoff or approval, such as `waiting`, `awaiting`, `blocked`, `pending approval`, `for approval` or `client approval`. It does not flag generic `to do`, `in progress`, `inquiry` or `paused` tasks, deliberate `Nobody`, verified other dropdown choices, or closed tasks. It is **not** a ClickUp health flag or accusation that the field is wrong. Reviewed candidates remain temporarily hidden until the same 6 AM Manila reset.

No new external integrations, ClickUp API calls or Firestore documents are used. The data is drawn from the existing five sync feeds and published only inside the approved authenticated snapshot. Dashboard and prompts still never change ClickUp or send messages automatically.

## Data collection and guarantees

The existing five read-only ClickUp feeds already retrieve field definitions and all tasks, including subtasks and closed task metadata. The worker now resolves explicit dropdown options server-side and publishes a compact `board.followup_index` under the existing authenticated Firestore snapshot. No additional ClickUp GET requests, Cloud Monitoring activity, new Firestore documents, new permissions, or external services were required. No email addresses, customer details, descriptions or comments are copied into this index.

The UI does not treat task assignees as evidence of `Waiting On`. The list includes all matches, even more than ten, with source and task link, using the five-source workstream ordering and available urgency. It never substitutes a health alert count for a Waiting On count.

### Validation

- [GitHub Actions read-only sync run 49288592492](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49288592492) completed successfully with **3** currently populated explicit Waiting On records across five sources. Other newly created dropdowns can remain unpopulated until teammates mark the next owner in ClickUp.
- [GitHub Actions regression run 49288764075](https://github.com/edwardfelicia/custom-orders-health-board/actions/runs/49288764075) passed **272 tests**, with **0 failures**, including field decoding, closed-status filtering, blocked and green tasks, all five sources, long queues, reviewed tasks, and read-only drafts.
- Browser-level interaction in the signed-in app has **not** been visually verified. Inspect the latest successful GitHub Pages deploy before declaring the feature live on every device. A forced refresh may be needed because the app uses a service worker.

This new feature does not modify the established ClickUp task health-scoring, due-date or scheduling logic.
