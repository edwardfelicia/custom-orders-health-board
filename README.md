# NF Operations Health Board

A read-only operations dashboard using GitHub Pages for the browser application, Firebase Authentication and Firestore for protected data, and GitHub Actions for source synchronization.

## Documentation and privacy

This repository is **public**. Source, documentation, workflow configuration and historical Git commits may be read by anyone. The authoritative AI development handoff, custom-order Playbook and detailed internal project logs are kept outside this repository in private, expressly authorized EJ project documents. Their URLs and contents must not be copied into this public repository, GitHub issues, pull requests, workflow logs or commit messages.

The content previously maintained in detailed public `docs/` runbooks has been copied into the private AI handoff. The public files now contain only notices. **These replacements do not erase historical Git commits.** Historical disclosure should be assessed separately before any disruptive history rewrite.

## Where to find the code

- `public/`: GitHub Pages interface, task-review Copy prompt builders and public Firebase web configuration.
- `src/` and `scripts/sync.mjs`: read-only source adapters, risk scoring, and protected snapshot synchronization.
- `firestore.rules`: intended access rules; live deployment and unauthorized access must be verified separately.
- `.github/workflows/pages.yml`: GitHub Pages deployment.
- `.github/workflows/sync.yml`: server-side, read-only sync using protected GitHub Actions credentials.
- `.github/workflows/deploy.yml`: Firestore rules deployment.
- `tests/`: Node regression tests, run with `npm test`.

The dashboard does not edit ClickUp, send customer messages, approve products or issue invoices. ClickUp and other explicitly authorized systems remain the source of truth.

## Safe development

Start in an authorized EJ project conversation. Read the **private Google Docs AI handoff** and the relevant, separately authorized Playbook using connected access; if unavailable, ask for access and state the limitation instead of retrieving confidential context from public Git history. Compare the handoff with current main-branch code, applicable tests, production rules, and deployment evidence.

For meaningful changes, record verified results and decisions in the private handoff. Keep this repository and its public discussions free of customer, supplier, finance, personnel, internal document-link and access-token information.

Run `npm test` and the appropriate GitHub Actions regression workflow before merging. Tests are not a substitute for verifying live deployment or signed-in behavior.

## Security guardrails

Do not commit secrets, Firebase service-account keys, ClickUp tokens, raw task exports, private documents or operational incident records. Client-side Firebase config is public metadata, not authorization. Firestore must deny unauthorized requests using deployed security rules. GitHub Pages assets are public, even when the application requires sign-in.

This documentation cleanup does not modify the running database, GitHub Actions secrets, Firestore rules or existing customer data.
