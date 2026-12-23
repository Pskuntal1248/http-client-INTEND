# Workspace data-only assertion packs

Settings > Workspace assertion packs: edit array of version1/name/assertions JSON, Review full before/after, Apply to editor, Save separately. Empty array removes presets without changing assertions previously copied to requests.

Request Tests > Data-only assertion extension pack: choose a workspace preset, inspect its draft, Review pack additions, inspect full current/proposed assertions, Append reviewed pack assertions. No automatic application or send. A later explicit Send evaluates copied assertions with existing runtime subsets. Changing the preset later does not retroactively edit requests.

Packs persist per workspace/project and are included in ordinary workspace JSON export/directory snapshots. Expected values can contain private data and are not automatically secret-scrubbed. Export review remains required. Ordinary import/batch merge retains packs; identical names+contents deduplicate, different contents under the same name refuse without partial apply. Rename the incoming pack in full import review to resolve. No executable scripts, hooks, commands, network/model/filesystem access, plugin loading or automatic subscription.

Bounds30packs/256KBtotal,100assertions/64KB per pack, unique exact names1..100chars, strict rows/operators, schema expected object/boolean and JSONPath ordered array container. Not full schema/JSONPath conformance. Settings manages saved pack definitions; request application remains explicit and independently reviewed.

Validation: Java save/reload/directory-portable/duplicate/executable/malformed refusal; frontend parsing/export/batch-dedup/conflicting-name tests. Actual UI settings review/apply/save/reload -> choose pack -> before/after review -> append -> explicit HTTP with passing assertions -> save -> reviewed export -> file import new preset -> choose imported preset. No automatic requests/application, whole flow passed, pixels inspected.
