# Visual workflows (226)

Runner > Workflow editor opens the real visual editor. Existing ordered runner remains separate. Add request/assert/if/poll/stop nodes,inspect a node,edit its routes and parameters,or click a success/failure port then its destination. Arrange with draggable headers or keyboard arrows;zoom and auto-layout are local view controls. Node positions are part of the definition and persist on explicit save/load. Definitions save/load in the existing local slot or project library,not remote storage. JSON remains available for exact inspection. Saving or editing never sends a request.

The approved three-column detail layout is implemented as Input / Parameters / Output,with independently scrollable panes and a fixed close/footer. It shows real configuration and observed results,not illustrative successful responses. Request payload edits remain in the request editor;node routes,predicates and bindings are editable here. Named auth/header/parameter secrets are hidden in configuration previews;ordinary body,URL,pointer and expected data can be private.

## Executable typed version2

- `request`: HTTP/GraphQL request ID,success/failure routes,fixed repeat and explicit safe GET/HEAD retries.
- `assert`: JSON Pointer comparison from an explicit executed source. False follows failure route. It never sends HTTP.
- `if`: same typed comparison,chooses success/false route without HTTP.
- `poll`: HTTP GET only,predicate on its own latest JSON response,maxAttempts1..100,waitMs0..10000,timeoutMs100..300000. No nested repeat/retry. A pending predicate waits then reads again until ready or bounded out. Bound exhaustion takes failure route;deadline/cancellation stops the run. Earlier POSTs never replay because a later node fails.
- `stop`: explicit passed/failed terminal outcome,no outgoing route,no HTTP.

Predicates: `equals`, `notEquals`, `exists`, `greaterThan`, `lessThan`;JSON Pointer source and JSON scalar expected. No expressions,scripts,regex or model calls. Missing/unexecuted source,invalid JSON,missing scalar or unsupported values stop before further sends. Equality compares numeric values numerically. Only the latest response for each executed node is available,not a replay history.

Bindings: explicit source node,JSON Pointer,target,key,prefix. Header/query values use bounded scalars and existing session-secret transport handling. Body sets a top-level raw JSON object field,retaining scalar type when no prefix. Path replaces `{key}` with one encoded scalar at a fixed reviewed scheme/host/path template. Host/scheme/query marker injection,unresolved markers,duplicate destination bindings,newlines/template syntax,object/null/oversized values and unsafe transport headers refuse. Review shows the fixed destination template and all binding sources/targets before execution. Static dashed links are configuration references,not proof every branch makes a source available. Runtime checks actual availability.

Legacy version1 definitions still work. Adding typed nodes upgrades only unconditional legacy definitions;previous-result conditions require explicit conversion rather than silently changing semantics. Rename updates route,predicate and binding references atomically. Remove refuses referenced nodes. Server validation owns reachability,IDs,types,source references and bounds.

## Review,privacy and limits

Every start requires a new exact plan/workspace/destination/payload review,one-use2minute ticket and matching workspace/session/folder-value fingerprint. Mutation retry and Digest challenge replay refused. Global cap1..500 actual sends,500visits,fiveminutes,100nodes,64KiBdefinition. Poll/request attempts count actual sends;assert/if/stop do not. Cancellation cannot undo requests already sent. A terminal failed request/assertion/false condition is `failed`,not `complete`;an explicit recovery route can complete successfully.

Responses live in a private child engine only while needed:latest response per source,total8MiB retained body bound,completed child runs removed,all response maps cleared on completion. Captures are isolated from ordinary project sessions. Reports never contain full response bodies,headers,strings or captured credentials. Predicate diagnostics include expected configuration and numeric/boolean actual values;these can still be private. String actual values are omitted. Reports show actual send count,status,elapsed,node,repeat/retry and branch outcome. Editing plan/workspace invalidates old trace and tickets. No automatic persistence of graph responses or reports. Downloading a metadata report is explicit.

Local/BYOK features remain account-free. No account/team upload,background sync,repository changes,native build acceptance or real-provider/model acceptance is implied.

## Evidence

Production browser `scenario-typed.mjs`:actual local Login POST,Create POST using bound Authorization,encoded orderId GET path,two reads until body status ready,standalone assertion49 versus actual54,failure route to failed Stop. Four actual sends;POST count remains2,no replay. Separate reviewed run expected54 succeeds. Review cancellation causes no traffic. Typed add/if predicate and binding controls exercised. Actual final dark canvas/failure and light poll/binding pixels inspected.

`scenario-canvas.mjs`:visual add/edit/connect,keyboard movement,save,review cancellation,three actual sends,trace/large detail and stale-report invalidation. `graph-scenario.mjs`:legacy save/load,conditions/repeats/exact review and real sends. Java tests cover success/failure,poll bound,source absence,host escape,body/query scalar binding,stale ticket,role-independent core and legacy cancellation/caps/capture isolation. Controlled loopback fixtures,not external API or native acceptance.
