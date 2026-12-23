import { TypedNodeFields } from './TypedNodeFields';
import { useEffect, useRef, useState } from 'react';
import {
  ScenarioForm,
  ScenarioNode,
  scenarioForm,
  renameScenarioNode,
  removeScenarioNode,
  upgradeScenario,
} from '../lib/scenario-form';
import { positions, bindingHints, requestPreview, GraphResult } from '../lib/scenario-canvas';
import type { Workspace } from '../types';
export function ScenarioCanvas({
  text,
  onChange,
  workspace,
  disabled,
  result,
}: {
  text: string;
  onChange: (s: string) => void;
  workspace: Workspace;
  disabled: boolean;
  result: GraphResult | null;
}) {
  const [selected, setSelected] = useState(''),
    [layout, setLayout] = useState<Record<string, { x: number; y: number }>>({}),
    [connect, setConnect] = useState<{ id: string; edge: 'onSuccess' | 'onFailure' }>(),
    [notice, setNotice] = useState(''),
    [zoom, setZoom] = useState(1);
  const drag = useRef<{ id: string; x: number; y: number; left: number; top: number } | undefined>(
    undefined,
  );
  let s: ScenarioForm | undefined,
    error = '';
  try {
    s = scenarioForm(text);
  } catch (e) {
    error = String(e);
  }
  const ids = (s?.nodes.map((n) => n.id).join('|') || '') + JSON.stringify(s?.layout || {});
  useEffect(() => {
    if (s) {
      const fresh = positions(s);
      setLayout((old) =>
        Object.fromEntries(
          s!.nodes.map((n) => [n.id, s!.layout?.[n.id] || old[n.id] || fresh[n.id]]),
        ),
      );
      if (!s.nodes.some((n) => n.id === selected)) setSelected('');
    }
  }, [ids]);
  if (!s)
    return (
      <p role="status">
        Canvas unavailable: {error}. JSON preserved below;fix the definition before visual editing.
      </p>
    );
  const plan = s,
    defaults = positions(plan),
    point = (id: string) => layout[id] || defaults[id],
    node = plan.nodes.find((n) => n.id === selected),
    request = workspace.requests.find((r) => r.id === node?.requestId),
    safe = requestPreview(request),
    hints = bindingHints(plan, workspace);
  const width = Math.max(1120, ...plan.nodes.map((n) => point(n.id).x + 300)),
    height = Math.max(740, ...plan.nodes.map((n) => point(n.id).y + 280));
  function apply(next: ScenarioForm) {
    try {
      scenarioForm(JSON.stringify(next));
      onChange(JSON.stringify(next, null, 2));
      setNotice('Editor changed only. Save and exact execution review remain separate.');
    } catch (e) {
      setNotice(String(e));
    }
  }
  function patch(id: string, patch: Partial<ScenarioNode>) {
    apply({ ...plan, nodes: plan.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) });
  }
  function choose(id: string) {
    if (connect && !disabled) {
      patch(connect.id, { [connect.edge]: id });
      setConnect(undefined);
      setNotice('Control edge changed. No request sent.');
    } else setSelected(id);
  }
  function add(type: ScenarioNode['type'] = 'request') {
    let i = 1;
    while (plan.nodes.some((n) => n.id === 'node' + i)) i++;
    const r = workspace.requests.find((r) => ['http', 'graphql'].includes(r.protocol));
    if (!r) return;
    let base: ScenarioForm;
    try {
      base = type !== 'request' || plan.version === 2 ? upgradeScenario(plan) : plan;
    } catch (e) {
      setNotice(String(e));
      return;
    }
    const typed = base.version === 2,
      newNode: ScenarioNode = {
        id: 'node' + i,
        requestId: r.id,
        repeat: 1,
        retries: 0,
        delayMs: 0,
        onSuccess: '',
        onFailure: '',
        condition: { kind: 'always' },
        ...(typed ? { type, bindings: [] } : {}),
        ...(['assert', 'if', 'poll'].includes(type || '')
          ? {
              predicate: {
                source:
                  type === 'poll'
                    ? 'node' + i
                    : base.nodes.find((n) => ['request', 'poll'].includes(n.type || 'request'))
                        ?.id || base.entry,
                pointer: '',
                operator: 'equals',
                expected: null,
              },
            }
          : {}),
        ...(type === 'poll' ? { maxAttempts: 3, waitMs: 1000, timeoutMs: 5000 } : {}),
        ...(type === 'stop' ? { stopState: 'failed' } : {}),
      };
    apply({ ...base, nodes: [...base.nodes, newNode] });
    setSelected('node' + i);
  }
  const rows = result?.rows.filter((r) => r.node === selected) || [];
  return (
    <section className="scenario-visual" aria-label="Visual workflow editor">
      <div className="scenario-toolbar">
        <strong>{plan.name}</strong>
        <span>Serial control graph · ordered runner unchanged</span>
        <button disabled={disabled || plan.nodes.length >= 100} onClick={() => add()}>
          Add visual node
        </button>
        {(['assert', 'if', 'poll', 'stop'] as const).map((t) => (
          <button key={t} disabled={disabled || plan.nodes.length >= 100} onClick={() => add(t)}>
            Add {t} node
          </button>
        ))}
        <button
          disabled={disabled}
          onClick={() => {
            const arranged = positions(plan);
            setLayout(arranged);
            apply({ ...plan, layout: arranged });
          }}
        >
          Auto layout
        </button>
        <button
          onClick={(e) => {
            const canvas = e.currentTarget
              .closest('.scenario-visual')
              ?.querySelector('.scenario-canvas-scroll');
            if (canvas) {
              setZoom(
                Math.max(
                  0.2,
                  Math.min(
                    1,
                    (canvas.clientWidth - 24) /
                      Math.max(400, ...plan.nodes.map((n) => point(n.id).x + 280)),
                  ),
                ),
              );
              canvas.scrollTo(0, 0);
            }
          }}
        >
          Fit canvas
        </button>
        <label>
          Zoom
          <select
            aria-label="Workflow zoom"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          >
            {[
              0.3,
              0.4,
              0.5,
              0.6,
              0.8,
              1,
              1.2,
              ...(![0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.2].includes(zoom) ? [zoom] : []),
            ]
              .sort((a, b) => a - b)
              .map((v) => (
                <option key={v} value={v}>
                  {Math.round(v * 100)}%
                </option>
              ))}
          </select>
        </label>
      </div>
      <div className="canvas-legend">
        <span>Solid: success control</span>
        <span className="failure">Rose: failure control</span>
        <span>Dashed: explicit binding or legacy capture hint</span>
      </div>
      {connect && (
        <p role="status">
          Choose destination node for {connect.id}{' '}
          {connect.edge === 'onSuccess' ? 'success' : 'failure'}.{' '}
          <button onClick={() => setConnect(undefined)}>Cancel connection</button>
          <button
            disabled={disabled}
            onClick={() => {
              patch(connect.id, { [connect.edge]: '' });
              setConnect(undefined);
            }}
          >
            End this route
          </button>
        </p>
      )}
      <div className="scenario-canvas-scroll">
        <div style={{ width: width * zoom, height: height * zoom }}>
          <div
            className="scenario-canvas"
            style={{ width, height, transform: `scale(${zoom})`, transformOrigin: '0 0' }}
          >
            {plan.nodes
              .filter((n) => n.type === 'poll')
              .map((n) => {
                const p = point(n.id);
                return (
                  <div
                    className="workflow-poll-group"
                    key={n.id}
                    style={{ left: p.x - 25, top: p.y - 48, width: 300, height: 265 }}
                  >
                    <strong>Poll until ready</strong>
                    <span>
                      Max {n.maxAttempts} reads · {n.waitMs}ms wait · {n.timeoutMs}ms deadline
                    </span>
                    <small>
                      {n.predicate?.pointer} {n.predicate?.operator}{' '}
                      {JSON.stringify(n.predicate?.expected)}
                    </small>
                  </div>
                );
              })}
            <svg
              className="scenario-edges"
              width={width}
              height={height}
              aria-label="Configured workflow edges"
            >
              <defs>
                <marker
                  id="scenario-success-arrow"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto"
                >
                  <path d="M0 0L10 5L0 10" />
                </marker>
              </defs>
              {plan.nodes.flatMap((n, i) =>
                (['onSuccess', 'onFailure'] as const)
                  .filter((k) => n[k])
                  .map((k) => {
                    const a = point(n.id),
                      b = point(n[k]),
                      failure = k === 'onFailure',
                      sx = a.x + 250,
                      sy = a.y + (failure ? 142 : 110),
                      tx = b.x,
                      ty = b.y + 75;
                    const lane = 295 + (i % 3) * 7;
                    const curve = failure
                      ? `M${a.x + 220} ${a.y + 175} V${Math.max(a.y, b.y) + 215} H${b.x + 125} V${b.y + 175}`
                      : a.y === b.y && tx > sx
                        ? `M${sx} ${sy} C${sx + 45} ${sy},${tx - 45} ${ty},${tx} ${ty}`
                        : b.y > a.y
                          ? `M${sx} ${sy} H${sx + 18} V${lane} H${tx - 18} V${ty} H${tx}`
                          : b.y < a.y
                            ? `M${sx} ${sy} H${sx + 65} V${lane} H${tx - 18} V${ty} H${tx}`
                            : `M${sx} ${sy} H${sx + 18} V${Math.max(a.y, b.y) + 205} H${tx - 18} V${ty} H${tx}`;
                    return (
                      <g key={n.id + k} className={failure ? 'failure' : ''}>
                        <path d={curve} markerEnd="url(#scenario-success-arrow)" />
                        {!failure && (
                          <text x={sx + 7} y={sy - 7}>
                            success
                          </text>
                        )}
                      </g>
                    );
                  }),
              )}
              {hints.map((h, i) => {
                const a = point(h.source),
                  b = point(h.target);
                return (
                  <g className="binding-hint" key={h.source + h.target + h.key + i}>
                    <path
                      d={`M${a.x + 120} ${a.y + 175} Q${a.x + 120} ${a.y + 205},${b.x + 120} ${b.y + 175}`}
                    />
                    <title>
                      {h.source}: {h.pointer} → {h.target}: {h.key}. Configured hint only;branch
                      order and value availability not proven.
                    </title>
                  </g>
                );
              })}
            </svg>
            {plan.nodes.map((n) => {
              const r = workspace.requests.find((r) => r.id === n.requestId),
                p = point(n.id),
                last = result?.rows.filter((row) => row.node === n.id).at(-1);
              return (
                <article
                  key={n.id}
                  className={
                    'workflow-node ' +
                    (selected === n.id ? 'selected ' : '') +
                    (last?.outcome === 'failed' ? 'failed' : '')
                  }
                  style={{ left: p.x, top: p.y }}
                >
                  <div
                    className="workflow-node-drag"
                    role="button"
                    tabIndex={disabled ? -1 : 0}
                    aria-label={'Move node ' + n.id}
                    onKeyDown={(e) => {
                      if (
                        disabled ||
                        !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
                      )
                        return;
                      e.preventDefault();
                      setLayout((old) => ({
                        ...old,
                        [n.id]: {
                          x: Math.max(
                            20,
                            p.x + (e.key === 'ArrowLeft' ? -20 : e.key === 'ArrowRight' ? 20 : 0),
                          ),
                          y: Math.max(
                            50,
                            p.y + (e.key === 'ArrowUp' ? -20 : e.key === 'ArrowDown' ? 20 : 0),
                          ),
                        },
                      }));
                      const moved = {
                        x: Math.max(
                          20,
                          p.x + (e.key === 'ArrowLeft' ? -20 : e.key === 'ArrowRight' ? 20 : 0),
                        ),
                        y: Math.max(
                          50,
                          p.y + (e.key === 'ArrowUp' ? -20 : e.key === 'ArrowDown' ? 20 : 0),
                        ),
                      };
                      apply({ ...plan, layout: { ...layout, [n.id]: moved } });
                    }}
                    onPointerDown={(e) => {
                      if (disabled || e.button !== 0) return;
                      drag.current = { id: n.id, x: e.clientX, y: e.clientY, left: p.x, top: p.y };
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      const d = drag.current;
                      if (d?.id === n.id)
                        setLayout((old) => ({
                          ...old,
                          [n.id]: {
                            x: Math.round(
                              Math.max(20, Math.min(5000, d.left + (e.clientX - d.x) / zoom)),
                            ),
                            y: Math.round(
                              Math.max(50, Math.min(10000, d.top + (e.clientY - d.y) / zoom)),
                            ),
                          },
                        }));
                    }}
                    onPointerUp={() => {
                      if (drag.current) {
                        apply({
                          ...plan,
                          layout: Object.fromEntries(plan.nodes.map((n) => [n.id, point(n.id)])),
                        });
                        drag.current = undefined;
                      }
                    }}
                    onPointerCancel={() => {
                      drag.current = undefined;
                    }}
                  >
                    ⠿ {n.id}
                    {plan.entry === n.id ? ' · Start' : ''}
                  </div>
                  <button
                    className="workflow-node-inspect"
                    aria-label={'Inspect node ' + n.id}
                    onClick={() => choose(n.id)}
                  >
                    <span>
                      {['request', 'poll'].includes(n.type || 'request')
                        ? r?.method || '?'
                        : (n.type || 'request').toUpperCase()}
                    </span>
                    <strong>
                      {['request', 'poll'].includes(n.type || 'request')
                        ? r?.name || 'Missing request'
                        : n.id}
                    </strong>
                    <code>
                      {['request', 'poll'].includes(n.type || 'request')
                        ? r?.url || n.requestId
                        : n.predicate
                          ? `${n.predicate.source} ${n.predicate.pointer} ${n.predicate.operator} ${JSON.stringify(n.predicate.expected)}`
                          : 'Stop ' + n.stopState}
                    </code>
                    <small>
                      {['request', 'poll'].includes(n.type || 'request')
                        ? `${n.type || n.condition?.kind} · repeat ${n.repeat} · retries ${n.retries}`
                        : n.type === 'stop'
                          ? 'Explicit ' + n.stopState + ' termination'
                          : 'JSON Pointer predicate · no HTTP send'}
                    </small>
                  </button>
                  <div className="workflow-ports">
                    <button
                      disabled={disabled || n.type === 'stop'}
                      aria-label={'Connect success ' + n.id}
                      onClick={() => setConnect({ id: n.id, edge: 'onSuccess' })}
                    >
                      ○ Success {n.onSuccess ? '→ ' + n.onSuccess : '→ End'}
                    </button>
                    <button
                      disabled={disabled || n.type === 'stop'}
                      aria-label={'Connect failure ' + n.id}
                      onClick={() => setConnect({ id: n.id, edge: 'onFailure' })}
                    >
                      ○ Fail {n.onFailure ? '→ ' + n.onFailure : '→ End'}
                    </button>
                  </div>
                  {last && (
                    <small className="workflow-node-outcome">
                      {last.outcome} {last.status || ''}
                    </small>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      </div>
      <p className="scenario-local-note">
        Drag node headers or use arrow keys to arrange. Positions persist with explicit Save graph
        definition below. Click a route port,then a destination to connect. Node details edit plan
        fields,not saved request payloads.
      </p>
      <section className="workflow-trace" aria-label="Workflow run trace">
        <strong>{result ? 'Run: ' + result.state : 'No run in this view'}</strong>
        <span>
          {result?.attempts || 0} actual sends. Maximum configured: {plan.maxSteps}. Five-minute
          deadline.
        </span>
        {result?.error && <p className="failure">{result.error}</p>}
        {result?.rows.length ? (
          <div className="workflow-trace-rows">
            {result.rows.map((r, i) => (
              <button
                key={i}
                className={r.outcome === 'failed' ? 'failure' : ''}
                onClick={() => setSelected(r.node)}
              >
                <span>{String(i + 1).padStart(2, '0')}</span>
                <strong>{r.node}</strong>
                <span>
                  {r.outcome}
                  {r.status ? ' · HTTP ' + r.status : ''}
                  {r.comparison
                    ? ' · expected ' +
                      JSON.stringify(r.expected) +
                      ' / actual ' +
                      JSON.stringify(r.actual)
                    : ''}{' '}
                  · repeat {r.repeat} / retry {r.retry}
                </span>
                <span>{r.elapsedMs === undefined ? 'No send' : r.elapsedMs + 'ms'}</span>
              </button>
            ))}
          </div>
        ) : (
          <p>
            No sample output presented as real. Run only after the separate exact
            destination/payload review.
          </p>
        )}
      </section>
      <p role="status">{notice}</p>
      {node && (
        <div
          className="workflow-detail-backdrop"
          role="presentation"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setSelected('');
            }
          }}
        >
          <section
            className="workflow-node-detail"
            role="dialog"
            aria-modal="true"
            aria-label="Workflow node details"
          >
            <header>
              <span className="workflow-method">
                {['request', 'poll'].includes(node.type || 'request')
                  ? request?.method || '?'
                  : node.type?.toUpperCase()}
              </span>
              <div>
                <h2>
                  {['request', 'poll'].includes(node.type || 'request')
                    ? request?.name || node.id
                    : node.id}
                </h2>
                <p>
                  {node.id} ·{' '}
                  {['request', 'poll'].includes(node.type || 'request')
                    ? request?.url || 'Missing request'
                    : 'Local ' + node.type + ' · no HTTP send'}
                </p>
              </div>
              <button onClick={() => setSelected('')}>Close node details</button>
            </header>
            <div className="workflow-detail-grid">
              <section>
                <h3>INPUT</h3>
                <h4>Control predecessors</h4>
                {plan.nodes
                  .filter((n) => [n.onSuccess, n.onFailure].includes(node.id))
                  .map((n) => (
                    <p key={n.id}>
                      {n.id}: {n.onSuccess === node.id ? 'success' : ''}{' '}
                      {n.onFailure === node.id ? 'failure' : ''}
                    </p>
                  ))}
                {plan.entry === node.id && <p>Entry node. No previous result on first visit.</p>}
                <h4>Response bindings / capture references</h4>
                {hints
                  .filter((h) => h.target === node.id)
                  .map((h, i) => (
                    <p className="workflow-binding" key={i}>
                      {h.source} · {h.pointer} → {'{{' + h.key + '}}'}
                    </p>
                  ))}
                <details className="workflow-help">
                  <summary>How input bindings work</summary>
                  <p>
                    Dashed links come from explicit typed bindings or enabled request
                    captures/template text. Typed bindings are checked at execution;legacy capture
                    hints do not prove order or availability. Captures depend on executed branches.
                    Values stay private to the run;this view does not expose captured secrets.
                  </p>
                </details>
                <h4>Input configuration,not resolved wire data</h4>
                <pre>
                  {JSON.stringify(
                    { headers: safe?.headers, params: safe?.params, auth: safe?.auth },
                    null,
                    2,
                  )}
                </pre>
              </section>
              <section>
                <h3>PARAMETERS</h3>
                <fieldset disabled={disabled}>
                  <label>
                    Node ID
                    <input
                      aria-label="Visual node ID"
                      key={node.id}
                      defaultValue={node.id}
                      onBlur={(e) => {
                        if (e.target.value === node.id) return;
                        try {
                          const next = renameScenarioNode(plan, node.id, e.target.value);
                          apply(next);
                          setSelected(e.target.value);
                        } catch (error) {
                          e.target.value = node.id;
                          setNotice(String(error));
                        }
                      }}
                    />
                  </label>
                  {['request', 'poll'].includes(node.type || 'request') && (
                    <label>
                      Request
                      <select
                        aria-label="Visual node request"
                        value={node.requestId}
                        onChange={(e) => patch(node.id, { requestId: e.target.value })}
                      >
                        {!request && <option value={node.requestId}>Missing request</option>}
                        {workspace.requests
                          .filter((r) => ['http', 'graphql'].includes(r.protocol))
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.collection} / {r.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                  {node.type !== 'stop' &&
                    (['onSuccess', 'onFailure'] as const).map((k) => (
                      <label key={k}>
                        {k === 'onSuccess' ? 'Success route' : 'Failure route'}
                        <select
                          aria-label={'Visual ' + k}
                          value={node[k]}
                          onChange={(e) => patch(node.id, { [k]: e.target.value })}
                        >
                          <option value="">End</option>
                          {plan.nodes.map((n) => (
                            <option key={n.id}>{n.id}</option>
                          ))}
                        </select>
                      </label>
                    ))}
                  {plan.version === 1 && (
                    <>
                      <label>
                        Condition
                        <select
                          aria-label="Visual condition"
                          value={node.condition.kind}
                          onChange={(e) =>
                            patch(node.id, {
                              condition: {
                                kind: e.target.value,
                                ...(e.target.value === 'previous-status' ? { status: 200 } : {}),
                              },
                            })
                          }
                        >
                          {['always', 'previous-passed', 'previous-failed', 'previous-status'].map(
                            (v) => (
                              <option key={v}>{v}</option>
                            ),
                          )}
                        </select>
                      </label>
                      {node.condition.kind === 'previous-status' && (
                        <label>
                          Previous HTTP status
                          <input
                            aria-label="Visual previous status"
                            type="number"
                            min={100}
                            max={599}
                            value={node.condition.status}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              if (Number.isInteger(v) && v >= 100 && v <= 599)
                                patch(node.id, {
                                  condition: { kind: 'previous-status', status: v },
                                });
                            }}
                          />
                        </label>
                      )}
                    </>
                  )}
                  {(node.type || 'request') === 'request' &&
                    (
                      [
                        ['repeat', 1, 20],
                        ['retries', 0, 3],
                        ['delayMs', 0, 10000],
                      ] as const
                    ).map(([k, min, max]) => (
                      <label key={k}>
                        {k}
                        <input
                          aria-label={'Visual ' + k}
                          type="number"
                          min={min}
                          max={max}
                          value={node[k]}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isInteger(v) && v >= min && v <= max)
                              patch(node.id, { [k]: v });
                          }}
                        />
                      </label>
                    ))}
                  {plan.version === 2 && (
                    <TypedNodeFields
                      node={node}
                      plan={plan}
                      patch={(p) => patch(node.id, p)}
                      disabled={disabled}
                    />
                  )}
                  <button onClick={() => apply({ ...plan, entry: node.id })}>
                    Make entry node
                  </button>
                  <button
                    onClick={() => {
                      try {
                        apply(removeScenarioNode(plan, node.id));
                        setSelected('');
                      } catch (e) {
                        setNotice(String(e));
                      }
                    }}
                  >
                    Remove visual node
                  </button>
                </fieldset>
                <h4>Request body (read-only configuration)</h4>
                <pre>{safe?.body || '(empty)'}</pre>
                <p>
                  Edit payload/assertions/captures in the request editor. Named header/parameter
                  secrets are hidden;body/URLs can still be private. No save or send from this
                  detail view.
                </p>
              </section>
              <section>
                <h3>OUTPUT</h3>
                <h4>
                  {rows.length ? 'Observed run metadata' : 'No observed output for this node'}
                </h4>
                <pre>{JSON.stringify(rows, null, 2)}</pre>
                <details className="workflow-help">
                  <summary>Result privacy and lifetime</summary>
                  <p>
                    Metadata only. Response bodies are retained only in private bounded memory
                    during execution for explicit typed predicates/bindings,then cleared. No
                    response body,headers or string captures retained in this metadata report.
                    Predicate numeric/boolean actuals and configured expected values may be private.
                    Editing the plan clears this view's old report. This is not a sample response.
                  </p>
                </details>
                <h4>Configured captures</h4>
                <pre>{JSON.stringify(request?.captures || [], null, 2)}</pre>
                <h4>{node.predicate ? 'Configured predicate' : 'Configured assertions'}</h4>
                <pre>{JSON.stringify(node.predicate || request?.assertions || [], null, 2)}</pre>
                <details className="workflow-help workflow-failure-note">
                  <summary>Failure and retry policy</summary>
                  <p>
                    Request or assertion failure follows the explicit failure route,or terminates
                    with a failed result when no route exists. A later failure never replays an
                    earlier POST automatically. Condition-false follows the failure route without a
                    send. Typed assertion/if nodes compare a JSON Pointer scalar from their explicit
                    source;poll nodes use bounded GET reads.
                  </p>
                  <p>
                    Request repeats are fixed counts;typed poll nodes stop on their body predicate.
                    Explicit retries only HTTP GET/HEAD. Total attempt/visit/deadline bounds stop
                    cycles.
                  </p>
                </details>
              </section>
            </div>
            <footer>
              Definition edits only. Execution still needs a fresh exact review.
              <button onClick={() => setSelected('')}>Done editing node</button>
            </footer>
          </section>
        </div>
      )}
    </section>
  );
}
