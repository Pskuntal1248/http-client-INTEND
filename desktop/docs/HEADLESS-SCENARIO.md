# Reviewed headless dependency-scenario testing

Run the existing saved single-slot graph definition against the saved project workspace:

```sh
INTEND_DATA=/absolute/path/to/selected/data java -jar intend-runtime.jar cli scenario-run --format junit
```

This is the same serial graph execution engine as the desktop's advanced scenario core, not a visual node editor or an unattended CI installer. Save the workspace and definition explicitly in the desktop first. Unsaved editor changes are not picked up. Do not modify an existing user's data directory for fixture testing.

Options:
- `--project ID`: existing project, default `default`.
- `--library-id ID`: exact existing scenario-library ID instead of the separate saved single slot. No name matching, fallback or automatic creation.
- `--format json|junit`: stdout metadata report, default JSON.
- `--unlock-stdin`: read the existing encrypted snapshot password first on stdin, then the exact plan approval. Never put passwords in arguments or logs.

Read the private stderr plan before entering its exact one-use `APPROVE ...` line on stdin. EOF or any other answer cancels with exit3 and no requests. No bypass flag exists. The plan shows the definition, bound saved workspace and effective node destinations/environments. Ordinary request bodies, notes and values can be private. Session credentials are hidden but may be used. Captured or generated runtime body/header/query values are not knowable ahead of time. Any reachable request can change server data or cost money. Approval expires after the existing two-minute graph review window. The saved selected scenario and workspace are re-read and compared before starting. Existing graph fingerprint checks also cover session credentials and saved folder values. This is not an atomic filesystem snapshot or ongoing lock: the already-approved in-memory copy runs after start.

Preparation validates graph structure, references, destinations, retry policy and selected unsupported features. It is not the collection CLI's no-send execution preparation for every request. Missing credentials, generated/challenge auth, invalid expanded templates or runtime failures can occur later, after earlier effects. Only use intentional disposable or otherwise approved destinations and limits. No redirect, model call or automatic save. Do not share or log private stderr.

Existing graph semantics remain: finite HTTP/GraphQL, literal URL destinations, serial success/failure edges, previous-result conditions, response JSON-Pointer capture rows, repeat1..20, retry0..3 only HTTP GET/HEAD, delay0..10seconds, maxSteps1..500 attempts, at most500 node visits and five-minute deadline. Captures stay in an isolated child session. Query data is encoded and cannot redirect captures to a new destination. Files, session cookies, client certificates and auth extensions are refused during preparation. No parallel nodes or arbitrary scripts. Cancellation or process termination cannot undo requests already sent. A headless safety deadline requests cancellation after310seconds if the normal engine deadline has not finished.

JSON/JUnit stdout contains row numbers, attempt counts, repeat/retry numbers, status, elapsed time and outcomes only. It omits scenario/node/request IDs and names, URLs, payloads, headers, captures and exception details. A condition-false row is skipped; an unvisited branch is absent, not a claimed test. Incomplete/error/cancel traversal adds a generic failed row. The JUnit tests count is the number of observed rows plus that optional incomplete row, not declared nodes or assertions. Zero configured assertions checks transport/status only.

Exit0 means complete traversal with no failed attempt. Exit2 means any observed failed attempt or incomplete traversal, even if a retry or failure/recovery edge later succeeds. A deliberate false condition alone is not failure; its failure edge still runs. Exit3 means declined approval. Other invalid options, missing saved inputs, unsupported preparation or stale review errors are nonzero without a report. No report file is written automatically; redirect stdout only intentionally. Complete traversal does not mean every declared branch was visited or prove business success. There is no CI/deployment, statistical, production capacity or security verdict.

Local process proof: `python3 scripts/validation/cli-scenario.py`. Uses disposable loopback data only; never a user account, provider or project.
