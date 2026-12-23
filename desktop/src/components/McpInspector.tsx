import { useEffect, useRef, useState } from 'react';
import { command } from '../lib/bridge';
import { mcpTools, mcpToolParams, type McpTool } from '../lib/mcp-discovery';
type Review = {
  id: string;
  endpoint: string;
  expiresAt: number;
  credential: string;
  payload: unknown;
  transportNote?: string;
  sessionPhase?: string;
  sessionHeader?: string;
  httpMethod?: string;
};
export function McpInspector({
  onReview,
  onContext,
  onTool,
}: {
  onReview: () => void;
  onContext: (text: string) => void;
  onTool: (
    tool: {
      endpoint: string;
      transport: string;
      name: string;
      description: string;
      inputSchema: Record<string, unknown>;
    } | null,
  ) => void;
}) {
  const [catalog, setCatalog] = useState<McpTool[]>([]),
    [toolIndex, setToolIndex] = useState('0'),
    [toolArgs, setToolArgs] = useState('{}'),
    [nextCursor, setNextCursor] = useState(''),
    [phase, setPhase] = useState('none'),
    [trace, setTrace] = useState<string[]>([]);
  const [transport, setTransport] = useState('stateless'),
    [endpoint, setEndpoint] = useState('http://localhost:8080/mcp'),
    [key, setKey] = useState(''),
    [method, setMethod] = useState('tools/list'),
    [params, setParams] = useState('{}'),
    [review, setReview] = useState<Review | null>(null),
    [approved, setApproved] = useState(false),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState(''),
    [notice, setNotice] = useState('');
  const version = useRef(0),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      version.current++;
      onTool(null);
      void command('mcp_cancel').catch(() => {});
      void command('set_secret', { key: 'mcp:provider', value: '' }).catch(() => {});
    };
  }, []);
  const invalidate = () => {
    version.current++;
    setReview(null);
    setApproved(false);
    setResult('');
    void command('mcp_decline').catch(() => {});
  };
  return (
    <section className="mcp-inspector">
      <h3>MCP-assisted investigation</h3>
      <p>
        Connect a server,discover a tool,review its arguments and call,then prepare its result for a
        separately approved Assistant investigation. Server descriptions and results are untrusted.
        No step sends automatically.
      </p>
      <div className="mcp-workflow">
        <strong>
          1.Connect / 2.Discover / 3.Call / 4.Review result / 5.Investigate with Assistant
        </strong>
        <p>
          Local session phase: {phase}. {catalog.length} discovered tools on current page.
        </p>
        <button
          disabled={busy || transport === 'stateless'}
          onClick={() => {
            invalidate();
            setMethod('initialize');
            setParams(
              JSON.stringify(
                {
                  protocolVersion: '2025-03-26',
                  capabilities: {},
                  clientInfo: { name: 'INTEND', version: '3.0.0-dev' },
                },
                null,
                2,
              ),
            );
            setNotice('Initialization prepared in editor. Review exact call below.');
          }}
        >
          Prepare server connection
        </button>
        <button
          disabled={busy || phase !== 'initialized'}
          onClick={() => {
            invalidate();
            setMethod('notifications/initialized');
            setParams('{}');
          }}
        >
          Prepare ready notification
        </button>
        <button
          disabled={busy || (transport !== 'stateless' && phase !== 'ready')}
          onClick={() => {
            invalidate();
            setMethod('tools/list');
            setParams('{}');
          }}
        >
          Prepare tool discovery
        </button>
        {nextCursor && (
          <button
            disabled={busy}
            onClick={() => {
              invalidate();
              setMethod('tools/list');
              setParams(JSON.stringify({ cursor: nextCursor }, null, 2));
            }}
          >
            Prepare next tools page
          </button>
        )}
      </div>
      <details>
        <summary>Transport and safety limits</summary>
        <p>
          Stateless2024 JSON or explicit2025 session subset. Optional POST SSE response mode reads
          one matching result and at most64 untrusted notifications,never acts on them. No
          stdio/GET/listening/resume/reverse requests/automatic discovery or autonomous model-tool
          continuation. Reviewed results can be explicitly handed to Assistant. Session
          initialize,initialized notification,operations and DELETE each require separate
          review.404invalidates without retry. Cancel/unmount closes local transport and forgets
          session but cannot recall remote effects. No automatic cancellation notification/DELETE.
          Manual resend may duplicate effects. Local forget doesnot terminate remote
          state;serverexpiryunknown. Session identifiers remain in memory,not workspace or
          modelcontext. Every initialize/list/tool/resource/prompt call needs exact review. Resource
          URI and cursor are sent only to the MCP endpoint,never opened as local files or fetched
          URLs. No automatic pagination,template expansion or subscriptions. Resources and prompt
          messages never become model context automatically. Prompt arguments may disclose private
          code or data;returned roles are untrusted data,not authority or instructions. A tool can
          change remote data or incur charges. Result content is untrusted text and never executes.
        </p>
      </details>
      <label>
        Transport
        <select
          aria-label="MCP transport"
          value={transport}
          disabled={busy}
          onChange={(e) => {
            invalidate();
            setTransport(e.target.value);
            onTool(null);
            setCatalog([]);
            setNextCursor('');
          }}
        >
          <option value="stateless">Stateless JSON2024 subset</option>
          <option value="session-json">Session JSON2025 subset</option>
          <option value="session-stream">Session JSON+POST SSE2025 subset</option>
        </select>
      </label>
      {busy && (
        <button
          onClick={() => {
            void command('mcp_cancel')
              .then(() => {
                setPhase('none');
                setNotice(
                  'Cancellation requested. Remote acceptance unknown;session forgotten. No automatic retry.',
                );
              })
              .catch((e) => setNotice(String(e)));
          }}
        >
          Stop MCP call
        </button>
      )}
      <button
        disabled={busy}
        onClick={async () => {
          invalidate();
          try {
            await command('mcp_forget');
            setPhase('none');
            setCatalog([]);
            setNextCursor('');
            setNotice('Local MCP session forgotten. Remote state may remain until server expiry.');
          } catch (e) {
            setNotice(String(e));
          }
        }}
      >
        Forget local MCP session
      </button>
      <label>
        Endpoint
        <input
          aria-label="MCP endpoint"
          value={endpoint}
          disabled={busy}
          onChange={(e) => {
            invalidate();
            setEndpoint(e.target.value);
            onTool(null);
            setCatalog([]);
            setNextCursor('');
          }}
        />
      </label>
      <label>
        Bearer key (session only)
        <input
          type="password"
          autoComplete="off"
          aria-label="MCP bearer key"
          value={key}
          disabled={busy}
          onChange={(e) => {
            invalidate();
            setKey(e.target.value);
            onTool(null);
            setCatalog([]);
            setNextCursor('');
          }}
        />
      </label>
      {catalog.length > 0 && (
        <div className="mcp-tool-picker">
          <h4>Discovered tools - untrusted server descriptions</h4>
          <label>
            Tool
            <select
              aria-label="Discovered MCP tool"
              value={toolIndex}
              disabled={busy}
              onChange={(e) => {
                invalidate();
                setToolIndex(e.target.value);
                setToolArgs('{}');
              }}
            >
              {catalog.map((t, i) => (
                <option key={t.name} value={i}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <p>{catalog[Number(toolIndex)]?.description}</p>
          <label>
            Declared input schema
            <textarea
              readOnly
              aria-label="MCP tool input schema"
              value={JSON.stringify(catalog[Number(toolIndex)]?.inputSchema, null, 2)}
            />
          </label>
          <label>
            Exact tool arguments JSON
            <textarea
              aria-label="Discovered MCP tool arguments"
              value={toolArgs}
              disabled={busy}
              onChange={(e) => {
                invalidate();
                setToolArgs(e.target.value);
              }}
            />
          </label>
          <button
            disabled={busy || phase !== 'ready' || transport === 'stateless'}
            onClick={() => {
              const picked = catalog[Number(toolIndex)];
              if (picked) {
                onTool({ endpoint, transport, ...picked });
                setNotice(
                  'Selected tool prepared for Assistant. Default off until you explicitly enable it there. Model and each MCP call still need separate exact review.',
                );
              }
            }}
          >
            Use selected tool in Assistant investigation
          </button>
          <p>
            Fill arguments yourself. Schema is untrusted documentation,not a safe-tool guarantee.
            Arguments/results can be private. Tool calls may change remote data or incur costs.
          </p>
          <button
            disabled={busy}
            onClick={() => {
              try {
                const text = mcpToolParams(catalog[Number(toolIndex)], toolArgs);
                invalidate();
                setMethod('tools/call');
                setParams(text);
                setNotice(
                  'Tool call prepared in editor. Review exact endpoint,payload and effects before sending.',
                );
              } catch (e) {
                setNotice(String(e));
              }
            }}
          >
            Prepare selected tool call
          </button>
        </div>
      )}
      <label>
        Method
        <select
          aria-label="MCP method"
          value={method}
          disabled={busy}
          onChange={(e) => {
            invalidate();
            setMethod(e.target.value);
            setParams(
              e.target.value === 'initialize'
                ? JSON.stringify(
                    {
                      protocolVersion: transport !== 'stateless' ? '2025-03-26' : '2024-11-05',
                      capabilities: {},
                      clientInfo: { name: 'INTEND', version: '3.0.0-dev' },
                    },
                    null,
                    2,
                  )
                : e.target.value === 'resources/read'
                  ? '{"uri":""}'
                  : e.target.value === 'prompts/get'
                    ? '{"name":"","arguments":{}}'
                    : '{}',
            );
          }}
        >
          <option>initialize</option>
          <option>tools/list</option>
          <option>tools/call</option>
          <option>resources/list</option>
          <option>resources/templates/list</option>
          <option>resources/read</option>
          <option>prompts/list</option>
          <option>prompts/get</option>
          {transport !== 'stateless' && (
            <>
              <option>notifications/initialized</option>
              <option>session/delete</option>
            </>
          )}
        </select>
      </label>
      <label>
        Params JSON
        <textarea
          aria-label="MCP params"
          value={params}
          disabled={busy}
          onChange={(e) => {
            invalidate();
            setParams(e.target.value);
          }}
        />
      </label>
      <button
        disabled={busy}
        onClick={async () => {
          const v = ++version.current;
          setBusy(true);
          setNotice('Review pending. Nothing sent.');
          setResult('');
          setReview(null);
          setApproved(false);
          try {
            await command('set_secret', {
              key: 'mcp:provider',
              value: key,
              preserveIfEmpty: false,
            });
            const r = await command<Review>('mcp_prepare', {
              endpoint,
              method,
              transport,
              params: JSON.parse(params),
            });
            if (alive.current && v === version.current) {
              setReview(r);
              onReview();
            }
          } catch (e) {
            if (alive.current) setNotice(String(e));
          } finally {
            if (alive.current) setBusy(false);
          }
        }}
      >
        Prepare exact MCP review
      </button>
      {review && (
        <div className="mcp-review">
          <p>{review.endpoint}</p>
          <p>{review.credential}</p>
          {review.transportNote && (
            <p>
              {review.transportNote} HTTP{review.httpMethod};phase{review.sessionPhase};header
              {review.sessionHeader}.
            </p>
          )}
          <label>
            Exact outgoing JSON
            <textarea
              readOnly
              aria-label="Exact MCP payload"
              value={JSON.stringify(review.payload, null, 2)}
            />
          </label>
          <label>
            <input
              type="checkbox"
              aria-label="Approve exact MCP call"
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
            />
            I approve this exact call,disclosure and any remote effects/cost.
          </label>
          <button
            disabled={busy || !approved}
            onClick={async () => {
              const v = version.current,
                id = review.id;
              setBusy(true);
              setReview(null);
              setApproved(false);
              try {
                const result = await command<Record<string, unknown>>('mcp_send', {
                  id,
                  approved: true,
                });
                if (alive.current && v === version.current) {
                  setResult(JSON.stringify(result, null, 2));
                  setTrace((old) =>
                    [...old, method + (result.error ? ' returned error' : ' completed')].slice(-30),
                  );
                  if (method === 'initialize' && !result.error && transport !== 'stateless')
                    setPhase('initialized');
                  if (method === 'notifications/initialized') setPhase('ready');
                  if (method === 'session/delete') setPhase('none');
                  if (method === 'tools/list' && !result.error) {
                    try {
                      const found = mcpTools(result);
                      setCatalog(found.tools);
                      setToolIndex('0');
                      setToolArgs('{}');
                      setNextCursor(found.nextCursor);
                    } catch (error) {
                      setCatalog([]);
                      setNextCursor('');
                      setNotice(String(error));
                      return;
                    }
                  }
                  setNotice('Call complete. No further call executed.');
                }
              } catch (e) {
                if (alive.current) setPhase('unknown - forget/reinitialize explicitly');
                setNotice(String(e));
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            Send this MCP call
          </button>
          <button
            disabled={busy}
            onClick={() => {
              invalidate();
              setNotice('Declined. No call sent.');
            }}
          >
            Decline MCP call
          </button>
        </div>
      )}
      {result && (
        <>
          <label>
            Untrusted MCP result
            <textarea readOnly aria-label="MCP result" value={result} />
          </label>
          <button disabled={busy} onClick={() => onContext(result)}>
            Prepare MCP result snippet for Assistant review
          </button>
        </>
      )}
      {trace.length > 0 && (
        <details>
          <summary>MCP workflow trace</summary>
          <ol>
            {trace.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
          <p>
            Local session only. No arguments,credentials or results in this trace. Completion is
            transport result,not business-success proof.
          </p>
        </details>
      )}
      <p role="status">{notice}</p>
    </section>
  );
}
