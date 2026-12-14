# Waiting On | Task-review standard and Playbook-ready insert

> **Scope:** EJ-authorized NF Operations Health Board and its five connected ClickUp lists. This is the project's working review standard and **proposed language for the owning Playbook(s)**. It is **not** a modification of any external NF Custom Orders, Guild manufacturing, or Product Roadmap Playbook. Those live sources were not accessible in this EJ project, so their existing rules cannot be independently verified or overwritten here.

## Playbook-ready wording

**Waiting On: required reassessment, not mandatory population.**

At task creation, each substantive task review, a status or milestone change, a request or meaningful reply, a handoff, or closure, check whether ClickUp **Waiting On** identifies the person whose action or response is actually needed next.

1. Read the current **Waiting On** field, the task status and comments, and relevant authorized correspondence. Separate the ClickUp assignee, task ownership, task health and personal next-review date from who actually owes the next action.
2. If evidence confirms a new next actor, propose their exact available dropdown option and cite **who, where and when**. Verify the request was actually sent before describing somebody as waiting to respond. If nobody else's action is pending, propose **Nobody**.
3. If evidence is missing or conflicting, **do not guess, backfill from assignees, or change the field just to clear a reminder**. Leave the existing value unchanged and mark the next actor **Needs Waiting On verification** in the task review.
4. Include `Waiting On | Current | Proposed | Evidence (who, where, date)` in the ClickUp update recommendations. Also check the due date or next-review milestone separately.
5. When the reviewer is authorized to edit ClickUp, apply only verified and approved corrections, **re-read the task to confirm the saved value**, and record what remains unresolved. Approval to change a field does not authorize posting comments, sending messages, invoices, supplier instructions, or moving unrelated task statuses.
6. Before closing the review, report whether **Waiting On is verified, requires a proposed correction, or remains unverified**. A review can be complete even if the value is still unknown; do not invent ownership to force completion.

The field should remain optional in ClickUp. A blank value may need review, but it is not automatically an error. **Nobody** is an affirmative choice supported by the facts, not a generic default.

## Where this applies

All five existing ClickUp lists expose a `Waiting On` dropdown:

- New Custom Orders
- The Guild Mold & Sample Tracker
- Product Roadmap
- Improvement Initiatives
- Ad Hoc Tasks

The owner should confirm applicable task-specific Playbook clauses separately. Do not transfer payment gates or manufacturing-stage rules across workstreams. A task assigned to Vicky, Drew, Emily or Arra does not by itself prove that the person owes the next action.

## AI task-check prompt

The board's **Copy prompt** builder (`public/claude-prompts.js`) now includes this mandatory review in all five source-specific prompts. It reports the current saved value, requires a sourced comparison, and holds changes for explicit approval. The board does **not** silently update ClickUp fields or send messages.

## Dashboard reminder

The floating **Follow up** panel has a collapsed **Waiting On to verify** section which appears only when an active task has no recognized Waiting On value **and its actual ClickUp status suggests waiting, awaiting, blocked, or approval**. Generic `in progress`, `to do`, deliberate `Nobody`, and closed tasks do not trigger this reminder.

This is a **review candidate**, not a health warning, breach, assignment recommendation or proof that the field is wrong. It never changes ClickUp risk scoring. The authenticated board builds it from the existing five read-only ClickUp feeds, with no new ClickUp requests. The small indicator appears on the Follow up button only when candidates exist.

## How to maintain

Use this rule in future task-review prompts and, when the owning Playbooks become explicitly available and authorized for editing, incorporate the Playbook-ready wording into their appropriate task-update sections. Do not claim those external Playbooks were updated merely because this repository standard exists.
