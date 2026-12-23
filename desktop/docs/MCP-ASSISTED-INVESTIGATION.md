# MCP-assisted investigation

This is a working user-directed workflow in the desktop source: connect to an MCP HTTP server, discover and choose a tool, call it with exact review, then ask the Assistant to analyze its reviewed result. Local runtime and browser evidence covers the whole path. Real servers/providers and target-native builds remain unaccepted.

## Use it

1. Open MCP in a request. Choose Session JSON+POST SSE2025 and enter the exact endpoint. Remote endpoints require HTTPS. Enter a bearer key only if the chosen server requires one. Keys stay in the project session by default.
2. Click Prepare server connection, then Prepare exact MCP review. Inspect endpoint, body and hidden credential/session-header notices. Approve and send only if intended.
3. Prepare ready notification, review it and send. This completes the explicit initialization handshake. Nothing auto-sends.
4. Prepare tool discovery, review and send. Choose a discovered tool. Read its untrusted description and declared input schema. Fill the exact arguments JSON yourself. A description is not proof the tool is safe or read-only. Tools may change remote data or cost money.
5. Prepare selected tool call, then prepare exact review. Inspect every argument and endpoint. Decline sends nothing. Approval makes one call with no automatic retry.
6. Inspect the untrusted result. Prepare MCP result snippet for Assistant review. The editable snippet starts excluded from model context. Review or remove private fields. At most64KB is accepted without truncation.
7. In Assistant, select Include this exact reviewed MCP snippet, choose your own model connection, write the question and start investigation. The full outgoing model payload is held for another approval. Declining sends nothing. Every later model turn still needs separate review.
8. Inspect the final answer, MCP workflow trace and Assistant investigation trace. Answers are model claims, not proof of business success. The model does not execute MCP follow-ups through this workflow.

## Stop and cleanup

Stop MCP call cancels local pending transport and forgets the local session. Already-sent remote effects cannot be recalled. Manual resend may duplicate them. No automatic cancellation notification or DELETE is sent. Leaving MCP cancels and clears its local credential. Local forget does not terminate remote state. Explicit session/delete has its own review;405 means the server does not permit termination,so remote expiry remains unknown. Clear MCP snippet or New conversation removes the Assistant snippet. Project/provider changes clear it too.

## Deliberate limits

Supported version is2025-03-26 for session mode;the older stateless2024 JSON inspector is separate. HTTP JSON and a bounded single matching POST SSE response are supported. At most64 preceding notifications remain inert data. Session IDs are hidden in memory,not saved or added to model context. Endpoint/key/capability/lifecycle gates apply.404requires explicit reinitialization,no retry. No stdio,GET listener,resumption,batches,reverse requests,OAuth discovery,automatic argument generation,autonomous MCP model tools or full protocol compatibility claim. Default Java HTTPS server trust and hostname checks remain active.

Input schema is displayed for human review,not a universal schema-validity or safety guarantee. Tool lists are explicit pages,at most100 tools per page. Declared schemas/descriptions/results can be private or hostile. Embedded message roles never become authenticated authority or provider roles. This workflow neither follows those instructions nor promotes them to executable commands.

## Evidence

`python3 scripts/validation/run.py mcp-assisted-investigation.mjs` exercises session initialization,ready notification,tool discovery,selected exact arguments,decline then approve,POST SSE result,default-off model disclosure,decline then approve model analysis and final answer. It checks4 MCP calls,1 approved model inference and0 API-client sends. These are controlled fixtures,not live model quality or external compatibility acceptance. `restored-mcp-cancel.mjs` tests cancellation and no automatic resend. Java tests cover session binding,404,DELETE405,malformed streams and cancellation. Frontend tests cover bounded discovery without executing server metadata.

Sources: https://modelcontextprotocol.io/specification/2025-03-26/basic/transports and https://modelcontextprotocol.io/specification/2025-03-26/basic/lifecycle

## Model-selected tool with independent action review
After explicit initialization, ready notification and tool discovery, choose "Use selected tool in Assistant investigation". It remains off until you enable it in the Assistant. Exact model review includes the selected tool description/schema, both untrusted server documentation. Only that one selected tool is offered, with an internal model name; the MCP call uses its actual server tool name.

The model may propose arguments. Nothing executes from that proposal alone. A separate MCP review shows the exact endpoint, HTTP transport, session metadata, payload, arguments, credential use, and remote effect/cost warning. Decline or cancellation sends no new MCP call. After approval, the result remains untrusted and is held in another exact model review before continuation. Declining continuation does not undo an already approved remote tool call. No automatic retry. Failed/cancelled calls may already have reached the remote server. Stop forgets the local MCP session.

Keep the MCP tab open; leaving it clears this session selection. Model tool selection is not persistent. Session/key changes invalidate pending tool calls. Arguments must be an object within 60,000 bytes. The advertised schema is documentation, not a complete schema validator or a safety guarantee. Results beyond 64KB cannot enter model context, but the approved tool may already have run. Existing four-turn/eight-tool-per-turn limits apply. No stdio, background agents, arbitrary tool registration or reverse MCP calls. Java owns network/model orchestration; Python remains bounded inspection helpers.

Validation: local packaged Java gateway/UI, model->separate exact MCP review->result disclosure review->answer, declined initial model/MCP/result review, key/session changes, cancellation, no API request executed. Real providers/remote servers/native builds remain unverified.
