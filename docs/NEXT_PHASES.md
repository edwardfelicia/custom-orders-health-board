# NF Operations Health Board | Future phases (planning only)

Updated: 2026-12-13. **No work beyond the two active workspaces is authorized or implemented by this document.**

## Current phase: foundations
- Workspace selector: The Guild (Mold & Sample Tracker) and Custom Orders.
- Within each: Today for red/amber, On-track for green. Custom Orders also has History.
- Independent health scoring, independent per-workspace counters, read-only ClickUp data, Firebase-authenticated snapshots, Copy Claude prompt per item.
- The Guild is temporary. Remove its navigation when the workstream finishes, but keep archive/historical audit data where appropriate.

## Later phase: five-workstream portfolio overview

Potential workstreams:
1. The Guild (temporary, removable).
2. Custom Orders (existing).
3. Product Roadmap (new).
4. Improvement Initiatives (new).
5. Ad Hoc Tasks (new).

Introduce **Overview** as a top-level workspace only after the new sources, workflow statuses and owners are confirmed. Overview provides a portfolio-level health table/cards, not a replacement for detailed workstream views.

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

### Workstream-specific health rules (not implemented)
- Product Roadmap: milestones, dependencies, approvals and decisions outstanding, stage age, planned vs approved dates. Confirm authoritative task list, statuses, owner and handoff process first.
- Improvement Initiatives: measurable outcome, responsible person, target/review date, blocked deliverables, evidence for savings, checkpoints.
- Ad Hoc Tasks: due dates, next action/owner, priority and stale work. Separate intentional waiting from action overdue.
- The Guild: existing freshness and target-date checks; when completed, hide via configuration without deleting history.
- Custom Orders: current stages, payment gates, Waiting On, production milestones and closeout checks.

### Rollout acceptance criteria
A. Verify target ClickUp list IDs and custom fields inside the authorized scope.
B. Agree on distinct red/amber rules, due-date semantics, definition of green and rules for parked/completed per workstream.
C. Introduce a typed adapter per list and independent sync error reporting; one list's failure must not wipe the others.
D. Normalize state into a single Firestore board snapshot accessible only to approved authorized accounts.
E. Add Overview cards and drill-down links; preserve existing Today/On-track/History workflows.
F. Audit counters, privacy, accessibility and mobile layout. No automatic task changes, messages or invoices.

## Later phase: Gmail thread map for Custom Orders (planning only)

### Goal
Display which **verified Gmail conversations** belong to each ClickUp custom order, including whether a response is required, without turning every email into a new task or accidentally showing unrelated correspondence.

### Permission and access boundary
- Gmail access is **not enabled by this plan**. At implementation time the user must explicitly authorize which Gmail account, which scope, and whether read-only metadata or message previews are appropriate for this EJ project.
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
- Copy Claude prompt can pass verified thread links and ask Claude to check the full thread only when that connector/project has explicit authorization; never invent the contents.
- No automatic sending, archiving, marking read, labeling, or altering ClickUp without explicit user approval.

### Suggested phased rollout
G1. Manual verified Gmail thread links per Custom Order (safe baseline).
G2. Read-only metadata synchronization for explicitly linked threads: message dates, from/to roles and last response direction.
G3. Suggested candidate matching and human review. Optional scheduled-send state only if the selected Gmail source supports it reliably.
G4. Add thread-aware next follow-up to the health engine, with separate **order health** and **user action due**, plus auditable evidence and a manual override.
G5. End-to-end tests: ambiguous matches never auto-link; scheduled emails do not falsely count as sent; stale sync is apparent; other users' mail cannot appear.

**Decisions to confirm later:** authorized account and its owner, OAuth/connector capabilities, retention period, preferred ClickUp field for thread IDs, and whether to expose message previews or metadata-only. Do not enable Gmail access or create fields in this phase.
