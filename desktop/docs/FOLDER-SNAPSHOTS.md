# Reviewed project folder-value snapshots

Working in the local Java gateway: Docs > Saved folder variables > Transfer project folder values.

1. Save and inspect ordinary literal folder values as before.
2. Load project folder snapshot. This reads every exact folder record in the current project into a plaintext review, without downloading or sending requests.
3. Inspect the JSON for private values. Download reviewed folder snapshot saves that exact text locally.
4. To restore or transfer, open the downloaded JSON as text and paste into Project folder snapshot in the destination project. Review folder snapshot replacement validates every path/key/value and displays existing/incoming counts.
5. Replace reviewed project folder values asks for confirmation, checks the saved-record revision again, and atomically replaces ALL folder records. Missing records are removed; an empty records object clears all records. A concurrent record change forces a new review. Cancel changes nothing.
6. Reload exact/inherited values to inspect. Restart preserves them. Only a later explicit request/runner/benchmark send uses them.

This is separate from workspace JSON and directory snapshots. Requests, collections and environments are neither transferred nor modified. Rename/delete of workspace folders still does not migrate/remove these separate records. Transfer is project-wide replacement, not merge. JSON file upload UI is not provided: paste the text for review.

These values are plaintext. Secret-like key/template rejection is not secret detection. No automatic network request, cloud sync or AI disclosure. Existing strict bounds remain: 200 folder records, 200 values per record, 4KB per value, total record JSON 1MB. Import rejects unknown top-level fields/format and invalid records before writing.

Acceptance: backend snapshot round-trip, stale review refusal, malformed secret-key refusal without overwrite, project isolation and empty replacement; actual UI download, declined replacement, clear, restore, reload, inherited-value inspection and explicit HTTP send using the restored value. UI transfer caused zero request sends.

## Saved subtree management

Docs > Saved folder variables > Manage saved folder subtree offers separate reviewed move/delete of the selected request's exact saved folder path and descendants. Enter a destination saved path for move, review the exact resulting project records, then confirm Apply reviewed saved subtree change. No request or collection is moved/deleted. Move the collection separately in the collection tree, or edit a request's Collection name. This separation is explicit because saved values persist immediately while workspace edits need a separate Save.

Move preserves descendants, refuses path collisions, refuses moving inside itself, validates every resulting path, and keeps unrelated/ancestor records. Delete removes the selected saved subtree but does not remove ancestor records. Both use revision-checked atomic replacement; stale reviews refuse. Unit acceptance covers parent+descendant move, unrelated sibling boundary, collision/self-child refusal, stale refusal and subtree delete. UI acceptance covers declined move, confirmed move, moving a request separately, explicit wire use, deletion without network sends and ancestor preservation. This is a complete saved-record management workflow, not automatic collection/value transaction support.

## Collection lifecycle and ordinary workspace import/export

Saving a collection rename or delete now offers a reviewed follow-up for matching saved folder records. After the workspace save, each recorded collection change with saved values opens a review showing the exact resulting records; Apply saved-value change moves or deletes them, Keep saved values unchanged leaves them at the previous path. Nothing is sent either way, and collections without saved records stay silent. Requests and saved values still change under separate confirmations: the collection edit is not a combined transaction.

Ordinary workspace export has an opt-in Include saved folder values checkbox (off by default) that adds a validated folderValues object to the reviewed export JSON. Import of a file carrying folderValues requires a separate Review folder values merge step: the review shows added/replaced/unchanged counts against existing records, and Import applies that exact revision-checked merge. The merge never deletes existing records absent from the file and identical records stay unchanged. Folder records save immediately on import, unlike requests, which stay in the editor until Save. Plaintext values may be private; key checks are not secret detection. The directory mirror still excludes saved folder records, and the full replacement snapshot above remains the separate transfer path.

Acceptance: Java merge preview/apply/stale/bounds/unrelated-retention tests; frontend folderValues validation tests; actual UI rename-save-reviewed move with explicit wire use of the moved value, opt-in export include, reviewed import merge with added/replaced/unchanged counts and unrelated record retention, and delete-save-reviewed deletion with empty-workspace reload. Import and transfer caused zero implicit request sends.

