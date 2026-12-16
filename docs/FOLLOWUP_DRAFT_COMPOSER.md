# Team follow-up Google Chat draft composer

## User-facing workflow

In **Follow up**, pick a teammate with explicit ClickUp **Waiting On** tasks, then choose **Preview & copy N**. A copy-only dialog opens with all currently visible Waiting On tasks selected. Each task provides its original workstream, verified Product Roadmap parent context (if any), a live ClickUp task link, and a conservative evidence-based contact warning.

- **Select all** includes every currently visible task, as in the previous all-task copy feature.
- **Check-in candidates** selects only items without a recorded follow-up hold under the existing Smart Follow-Up rules; this is a suggestion, not evidence that no previous outreach occurred.
- **Clear** and individual checkboxes let the user select any subset.
- The right pane displays the complete Google Chat-friendly plain-text message. Workstreams and verified Product Roadmap parents are grouped; each task has its own ClickUp link.
- Users may edit the entire preview. Changes are copied exactly as shown. If task selection changes *after* manual edits, **Copy** is disabled until **Regenerate preview** is explicitly selected. That reset replaces previous manual edits to avoid silently copying a stale list.
- Copy only writes to the local clipboard. Clipboard failure selects the message for manual copying. The dialog never sends or posts communications.

## Boundaries and data semantics

- Data comes exclusively from the existing protected ClickUp snapshot with explicit Waiting On values; no new API calls or ClickUp writes.
- Tasks already hidden by **Reviewed** remain absent, consistent with the existing Follow Up panel. "All" means all **visible** tasks for this person, not hidden tasks or unsynced sources. The UI reports the source sync timestamp and unavailable source count.
- User-recorded evidence, replies, completions and future ET check-backs remain advisory and visible. They never silently clear an underlying warning or certify a message as sent.
- The dialog is browser-local and ephemeral. Closing discards edits and selections. It stores no new Firestore data and sends no network requests.
- Canonical ClickUp task links are reconstructed from validated task IDs for the modal, and all task labels/reasons are placed via safe DOM text nodes. No user-supplied HTML is rendered.

## Verification

The Node suite checks source ordering, source-safe links, task grouping, and invariant copy-only behavior. Synthetic authenticated browser QA covers all selected items, candidate-only filtering, empty selection, edited text being copied exactly, blocking out-of-sync edits until explicit regeneration, no write calls, and desktop/mobile/Fold dialog geometry. Verify the real signed-in UI manually after deployment; automated browser QA uses synthetic records and cannot certify any real teammate communications.
