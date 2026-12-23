# Reviewed headless collection testing

Run a saved exact collection without opening the desktop UI:

```sh
INTEND_DATA=/absolute/path/to/your/selected/data java -jar intend-runtime.jar cli collection-run --collection 'Exact collection' --format junit
```

This runs real HTTP/GraphQL traffic and can change server data or incur costs. There is no unattended approval switch. The command first validates every selected request and prepares a private resolved preview without traffic. Read stderr, then enter the exact one-use `APPROVE ...` line on stdin. Anything else or EOF cancels with exit3. Do not paste a secret as approval. Optional `--unlock-stdin` reads the local encrypted-snapshot password first,never as a command argument. Do not log stdin or private stderr.

Options:

- `--project ID`: existing local project,default `default`.
- `--collection NAME`: exact collection only,not descendants. Saved workspace request order is execution order.
- `--environment ID`: override only when it does not conflict with a saved per-request environment binding.
- `--format json|junit`: stdout report format,default JSON.
- `--continue-on-failure`: continue remaining preflighted requests after an observed failure. Default stops and marks the rest skipped.
- `--unlock-stdin`: optional existing encrypted credential snapshot,followed by exact plan approval.

The private plan includes original request/environment data and resolved URL,application headers and Base64 payload. It can include credentials. Never share,commit or retain stderr logs without careful private handling. The report is deliberately different: step numbers,status,timing,assertion counts and failure/skipped metadata only. Names,URLs,response bodies,headers,assertion expected values and local exception details are excluded. stdout is not an audit of private content or a security clearance.

After approval,the command rechecks every original resolved-configuration fingerprint before the first send. Actual target URL/query is pinned to the reviewed preview. Dynamic header/body/form values may regenerate for each send,as stated in the plan. Server state,time and responses are not pinned. A new process creates new session state and approvals. The command never loads project code or calls a model.

At most100requests,serial,45seconds/request and5minutes/collection. Lower existing request deadlines still apply. Once stopped,remaining steps are skipped;no implicit retry. One explicit request per selected step,no redirects. Unknown options,missing collection,unsupported later requests,unresolved templates or missing credentials fail preflight before any traffic. HTTP/GraphQL only. Files,session cookies/captures,proxy,client certificates,generated/challenge/extension auth are unsupported here. Use the separate reviewed graph workflow for dependency/capture setup.

Exit0 means every requested step completed with status below400 and all configured assertions passing. A step with zero assertions only checks transport/status. HTTP status0 is never a successful transport. Exit2 means an observed failure or skipped step;exit3 means approval declined. Other command/preflight errors are nonzero. JUnit carries generic failure descriptions,not private error content. This is local collection testing,not a CI deployment,statistical regression verdict,load test or proof of business success. No report file is written automatically. Redirect stdout only if you intend to save it;never redirect the private stderr plan into a shared log.

## Explicit saved OpenAPI contract regression

Add `--contracts` to run response body and header checks against each request's explicitly saved local association. At most20 steps; finite HTTP only. Every selected request must already have a valid saved association with the same method. Missing/mismatched/unsupported selection refuses before any first send. Choose and save associations in the desktop's Docs panel; this command never fetches a spec or guesses an operation from a URL.

The private stderr plan includes the exact saved specs, selected paths/methods and examples, which may be private. All associations are loaded before review and re-read/compared after approval before the first send. The approved in-memory copies are then frozen for the run; edits after start do not replace them. This is not an atomic filesystem lock. Ordinary collection no-send preparation still runs for all requests. No spec is uploaded, shared or saved by the command.

Each observed response uses existing qualified OpenAPI body and header subset checks. JSON adds `contract: {state, body, headers}` with passed/violated/incomplete only. No schema paths, operations, values or raw diagnostics enter stdout. Both body and headers must pass for the step to pass; unknown/unsupported/missing response content remains incomplete and fails. In particular a spec with no response-header definitions currently yields incomplete, not a vacuous pass. Add intentional header definitions or leave contract mode off; do not invent headers merely to force green. Existing HTTP/assertion failures still fail. Default fail-fast or explicit continue policy applies to contract failures too. JUnit records generic failure without private diagnostic details. A status200 step with no assertions can still fail on its contract.

A saved association is the user's selection, not proof the path/operation matches the on-wire request. This mode checks response body/headers only, not request parameters, URL mapping, security, live server schema, complete OpenAPI/JSON Schema dialects or business semantics. Incomplete is not a compliance or compatibility verdict. Normal mode without `--contracts` is unchanged.

Process proof: `python3 scripts/validation/cli-contracts.py` checks cancellation,200schema violation/fail-fast,continue/JUnit,pure pass,incomplete refusal,stale contract and missing later association before traffic,using disposable loopback data only.
