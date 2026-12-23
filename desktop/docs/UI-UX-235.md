# Account and Team workspace checkpoint 235

Current source for local testing. Not a released frontend or completed product.

## Implemented

Account settings now has separate Identity, Repositories and Teams views. Local-only, connected identity and disconnected repository/team states are explicit. Switching views does not sign in, fetch source, create a team or upload a workspace. Keyboard activation and pressed state work on view controls. Local requests, source tools and BYOK AI remain independent of sign-in.

Identity review shows provider, authorization destination, purpose and no-workspace-upload scope before the exact authorization URL disclosure. The URL still opens only by the user's own action; no automatic authorization was added. Service/session storage and technical acceptance limits are secondary help.

Repository review shows repository, ref, commit and selected file count/bytes. Exact review remains inspectable, and Download reviewed source copy is disabled until exact details have been opened for that review. The original digest/ticket-bound backend fetch remains unchanged. Source access stays separate from sign-in, writes, execution and AI disclosure.

Private Teams has creation/acceptance disclosures, selected-team cards, role/revision/snapshot state and grouped snapshot actions. Exact outgoing/incoming review shows team, revision, destination, action and request count. Snapshot approval is disabled until exact payload details have been opened. Reviewed downloads never replace the local workspace. Member account IDs and roles have readable rows, with exact service details still available. Existing invitations, role management, audit and server checks remain.

## Fresh verification

48 frontend test files / 172 unit tests passed. TypeScript/Vite production build passed; main bundle about 812 KB retains size warning.

Production-preview fixture checks passed for Google/GitHub identity, PKCE/state, cancel/no automatic authorization, memory-only session, logout and local request after sign-out. Read-only repository fixture checked exact grant, metadata-only preview, cancellation without source bytes, signed app JWT, reviewed source copy and no request/model execution. Exact repository details must be opened again after cancelling and preparing a new review.

Full private-team fixture checked exact snapshot approval gates, incoming/outgoing download, three distinct authenticated identities, isolation, one-use invitations, viewer refusal, editor compare-and-swap, stale publish refusal, member removal, last-owner protection, metadata-only audit and sign-out preserving local workspace. Closed exact snapshot details leave approval disabled. Disconnected task views, keyboard activation, pressed state, no account mutation on view switching, local editor preservation and no page errors passed. Full Settings category traversal/hotkey persistence and History interaction regression passed.

Actual identity, repository and team summaries plus dark and 1100-wide light layouts were inspected. Clean source startup check uses existing locked node_modules, not fresh npm ci. All test account/source/team activity used disposable loopback fixtures.

## Remaining

These are focused views within full-screen Account settings, not new live cloud dashboards. Real identity/repository providers, deployed team service, native macOS/Windows build/install/launch, real-model usefulness, accessibility audit and production update channel remain unverified. No push, deployment or paid calls. Earlier ledgers are historical evidence, not fresh backend results. The broader application remains in progress.
