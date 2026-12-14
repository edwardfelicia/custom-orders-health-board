# Four-section AI task reviews | EJ workflow

## User-facing output contract

After reading all relevant authorized evidence, the final review must use ONLY these four top-level headings, in order:

1. **Status Summary**: Up to three short bullets covering the actual current standing, the newest meaningful update and the blocker. Name material missing or conflicting evidence briefly.
2. **Recommendation**: One best next action, its owner and a realistic check-back point, with a short reason.
3. **Drafts**: Short natural copy-ready messages only when necessary. Do not draft duplicates if a request or response already exists. `None` if nothing to send. No messages are sent by this step.
4. **Action Summary**: Only necessary ClickUp changes, with current to proposed values and brief support; Waiting On, responsible person, next review and approval status. No changes if none needed. After approved updates, show exactly what was applied and verified.

The review should normally fit 150 to 250 words excluding necessary drafts. No chronology, exhaustive per-field checklist, raw search log or additional section is shown by default. Provide a cited source or sender/date only where it materially supports a decision. A missing decisive source must not be hidden.

## Required source verification (before that output)

- **ClickUp**: Read the exact live task, description, status, current custom fields, comments, replies and relevant attached references. Understand sequence and participants. Do not substitute the dashboard snapshot for the live record.
- **Email**: If communication affects the task, search the *authorized relevant mailbox* by verified reference, customer and participants. Check full pertinent threads, dates, recipients, attachments and actual sends and replies. Differentiate draft, scheduled, sent and received states. A missing search result alone is not proof that an invoice was not sent. Avoid duplicate nudges when a request has already been answered.
- **Shopify**: Only when an invoice, draft order, Shopify order or billing/payment assertion is relevant, open the matching *authorized Shopify record*. Reconcile customer, identifier, line items, amounts, currency, invoice state and payment/refund evidence against ClickUp and email. Never treat a sent invoice as proof of payment. Do not imply Shopify was checked if it could not be accessed.
- **Playbooks**: Use the corresponding live authorized Playbook; the Custom Orders Playbook has standing rules R101 to R103 for writing, Waiting On and concise four-section reviews. Do not transfer its manufacturing or payment rules to other workstreams.
- **Reconcile**: Prefer contemporary primary evidence and actual decision authority when sources conflict. If evidence access is blocked, disclose the material gap in Status Summary or Action Summary, make only bounded recommendations, and do not invent source facts.

Complete the source checks *in the active review*. This is thorough but not asynchronous work. The research checklist remains within the prompt as instructions rather than being printed in the final output.

## Approval and updates

A task review **does not itself authorize** a ClickUp write, email, invoice, comment or Playbook change. In Action Summary, show the precise proposed ClickUp changes, including Waiting On when relevant, pending user approval.

When the user later **explicitly approves specific ClickUp changes**, use the connected ClickUp tools to perform *only* those approved edits in that turn, and re-read the task to verify. Report what succeeded, what failed and any remaining blockers under Action Summary. Do not ask for the same already-given approval again. Approval to update ClickUp does not grant permission to send a draft, issue an invoice or post a message.

## Implementation

All five dashboard **Copy prompt** variants in `public/claude-prompts.js` now use the same `sourceProtocol()` and `fourSectionResponse()` instruction helpers, while preserving their source-specific gates. The client-side board copies a prompt but does not execute AI research or change ClickUp itself. The actual evidence gathering happens in the authorized ChatGPT or Claude task-review session after the prompt is pasted.

Separate UI fix: The dropdown CSS previously drew large triangles because of a global gradient-based caret and `appearance:none`. `public/select-controls.css` now restores the native platform arrow, removes the gradient and keeps modest inset without changing layout. The PWA cache version was incremented; signed-in browser pixels have not been independently QA'd.

## Regression coverage

`tests/briefing-prompts.test.cjs` checks the four output headings, context-check instructions and approvals for all five source variants. `tests/select-controls.test.cjs` checks that dropdowns remain native with comfortable padding, and `tests/claude-prompt.test.cjs` retains task-specific constraints.
