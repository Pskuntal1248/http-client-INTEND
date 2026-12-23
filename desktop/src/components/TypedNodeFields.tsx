import { useState } from 'react';
import { ScenarioForm, ScenarioNode, Binding, Predicate } from '../lib/scenario-form';
export function TypedNodeFields({
  node,
  plan,
  patch,
  disabled,
}: {
  node: ScenarioNode;
  plan: ScenarioForm;
  patch: (p: Partial<ScenarioNode>) => void;
  disabled: boolean;
}) {
  const [error, setError] = useState('');
  const sources = plan.nodes.filter((n) => ['request', 'poll'].includes(n.type || 'request'));
  function pred(p: Partial<Predicate>) {
    patch({
      predicate: {
        source: node.predicate?.source || sources[0]?.id || node.id,
        pointer: '',
        operator: 'equals',
        expected: null,
        ...node.predicate,
        ...p,
      },
    });
  }
  function binding(index: number, p: Partial<Binding>) {
    patch({ bindings: (node.bindings || []).map((b, i) => (i === index ? { ...b, ...p } : b)) });
  }
  return (
    <fieldset disabled={disabled} className="typed-node-fields">
      {['assert', 'if', 'poll'].includes(node.type || '') && (
        <>
          <h4>{node.type === 'poll' ? 'Until response matches' : 'Response predicate'}</h4>
          <label>
            Source node
            <select
              aria-label="Predicate source"
              value={node.predicate?.source || ''}
              onChange={(e) => pred({ source: e.target.value })}
            >
              <option value="">Choose source</option>
              {sources.map((n) => (
                <option key={n.id}>{n.id}</option>
              ))}
            </select>
          </label>
          <label>
            JSON Pointer
            <input
              aria-label="Predicate JSON Pointer"
              value={node.predicate?.pointer || ''}
              onChange={(e) => pred({ pointer: e.target.value })}
            />
          </label>
          <label>
            Comparison
            <select
              aria-label="Predicate comparison"
              value={node.predicate?.operator || 'equals'}
              onChange={(e) => pred({ operator: e.target.value as Predicate['operator'] })}
            >
              {['equals', 'notEquals', 'exists', 'greaterThan', 'lessThan'].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Expected JSON scalar
            <input
              aria-label="Predicate expected JSON"
              key={node.id + JSON.stringify(node.predicate?.expected)}
              defaultValue={JSON.stringify(node.predicate?.expected ?? null)}
              onBlur={(e) => {
                try {
                  const v = JSON.parse(e.target.value);
                  if (v !== null && !['string', 'number', 'boolean'].includes(typeof v))
                    throw Error('Scalar only');
                  pred({ expected: v });
                  setError('');
                } catch {
                  setError(
                    'Expected must be a JSON string,number,boolean or null. Existing predicate unchanged.',
                  );
                }
              }}
            />
          </label>
        </>
      )}
      {node.type === 'poll' && (
        <>
          {(
            [
              ['maxAttempts', 1, 100],
              ['waitMs', 0, 10000],
              ['timeoutMs', 100, 300000],
            ] as const
          ).map(([k, min, max]) => (
            <label key={k}>
              {k}
              <input
                aria-label={'Poll ' + k}
                type="number"
                min={min}
                max={max}
                value={node[k]}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isInteger(v) && v >= min && v <= max) patch({ [k]: v });
                }}
              />
            </label>
          ))}
          <p>
            HTTP GET only. Stops when predicate matches,attempt/deadline bound fails,or
            cancellation. No POST replay.
          </p>
        </>
      )}
      {node.type === 'stop' && (
        <label>
          Stop outcome
          <select
            aria-label="Stop outcome"
            value={node.stopState || 'failed'}
            onChange={(e) => patch({ stopState: e.target.value as 'passed' | 'failed' })}
          >
            <option value="passed">Passed</option>
            <option value="failed">Failed</option>
          </select>
        </label>
      )}
      {['request', 'poll'].includes(node.type || '') && (
        <>
          <h4>Explicit response bindings</h4>
          {(node.bindings || []).map((b, i) => (
            <div className="typed-binding-fields" key={i}>
              <label>
                Source
                <select
                  aria-label={'Binding source ' + i}
                  value={b.source}
                  onChange={(e) => binding(i, { source: e.target.value })}
                >
                  {sources
                    .filter((n) => n.id !== node.id)
                    .map((n) => (
                      <option key={n.id}>{n.id}</option>
                    ))}
                </select>
              </label>
              <label>
                Response JSON Pointer
                <input
                  aria-label={'Binding pointer ' + i}
                  value={b.pointer}
                  onChange={(e) => binding(i, { pointer: e.target.value })}
                />
              </label>
              <label>
                Destination
                <select
                  aria-label={'Binding target ' + i}
                  value={b.target}
                  onChange={(e) => binding(i, { target: e.target.value as Binding['target'] })}
                >
                  {['header', 'query', 'body', 'path'].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label>
                Destination key / path marker
                <input
                  aria-label={'Binding key ' + i}
                  value={b.key}
                  onChange={(e) => binding(i, { key: e.target.value })}
                />
              </label>
              <label>
                Prefix
                <input
                  aria-label={'Binding prefix ' + i}
                  value={b.prefix}
                  onChange={(e) => binding(i, { prefix: e.target.value })}
                />
              </label>
              <button onClick={() => patch({ bindings: node.bindings!.filter((_, j) => j !== i) })}>
                Remove binding {i + 1}
              </button>
            </div>
          ))}
          <button
            disabled={(node.bindings || []).length >= 30 || !sources.some((n) => n.id !== node.id)}
            onClick={() =>
              patch({
                bindings: [
                  ...(node.bindings || []),
                  {
                    source: sources.find((n) => n.id !== node.id)!.id,
                    pointer: '',
                    target: 'header',
                    key: 'X-Value',
                    prefix: '',
                  },
                ],
              })
            }
          >
            Add response binding
          </button>
          <p>
            Bound values only from an already executed source. Header/query keys explicit,body sets
            a top-level raw JSON field,path replaces an encoded {'{key}'} segment at the fixed host.
            No dynamic scheme/host. Missing/object/oversized/unsafe values stop before send.
          </p>
        </>
      )}
      {error && <p role="status">{error}</p>}
    </fieldset>
  );
}
