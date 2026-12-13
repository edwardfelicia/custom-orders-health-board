# Change checklist

For **significant code, architecture, integration, scoring, workflow or deployment changes**, update the cross-chat memory *in the same change*.

- [ ] Read `docs/PROJECT_CONTEXT.md` and `docs/AI_HANDOFF.md` before modifying source.
- [ ] Confirm current `main`, affected files, and the user's actual instruction.
- [ ] Keep the dashboard read-only toward ClickUp; require approval for any operational writes/messages.
- [ ] Update `docs/AI_HANDOFF.md` with checkpoint, verified status, unresolved work and next action.
- [ ] Append an evidence-linked entry to `docs/DEVELOPMENT_LOG.md` when decisions or implementation meaningfully change.
- [ ] Update `docs/NEXT_PHASES.md` only if feature completion/plans materially change.
- [ ] Record tests, deployments and external verification separately; never mark tests passed if they were not executed.
- [ ] Ensure no private data, secrets or user correspondence enters the public repo.

Documentation-only typo changes may skip handoff/log updates when no project decision or status changes.
