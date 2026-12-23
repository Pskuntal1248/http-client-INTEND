import { useState } from 'react';
import type { Workspace } from '../types';
import {
  scenarioForm,
  renameScenarioNode,
  removeScenarioNode,
  ScenarioNode,
  ScenarioForm,
} from '../lib/scenario-form';
export function ScenarioFormEditor({
  text,
  onChange,
  workspace,
  disabled,
}: {
  text: string;
  onChange: (s: string) => void;
  workspace: Workspace;
  disabled: boolean;
}) {
  const [notice, setNotice] = useState('');
  let s: ScenarioForm;
  try {
    s = scenarioForm(text);
  } catch (e) {
    return (
      <section className="scenario-form">
        <p>Structured editor unavailable: {String(e)}. JSON below is unchanged. No request sent.</p>
      </section>
    );
  }
  if (s.version === 2)
    return (
      <p>
        Typed graph fields are edited in node details. Exact JSON below remains available. Backend
        validates node types,source references,bounds and reachability.
      </p>
    );
  const apply = (fn: () => ScenarioForm) => {
    try {
      onChange(JSON.stringify(fn(), null, 2));
      setNotice('Definition edited only. Save and execution review remain separate.');
    } catch (e) {
      setNotice(String(e));
    }
  };
  const node = (id: string, patch: Partial<ScenarioNode>) =>
    apply(() => ({ ...s, nodes: s.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) }));
  return (
    <details className="scenario-form">
      <summary>Structured scenario fields (no canvas)</summary>
      <p>
        Edits change only JSON below. No automatic save or execution. Entry and success/failure
        destinations are explicit. Add nodes,then connect them before backend review;unreachable
        nodes refuse. Retries apply only HTTP GET/HEAD at execution review. This is the alternate
        structured form;the canvas above edits the same definition.
      </p>
      <label>
        Scenario name
        <input
          aria-label="Scenario name"
          disabled={disabled}
          value={s.name}
          maxLength={200}
          onChange={(e) => apply(() => ({ ...s, name: e.target.value }))}
        />
      </label>
      <label>
        Entry node
        <select
          aria-label="Scenario entry node"
          disabled={disabled}
          value={s.entry}
          onChange={(e) => apply(() => ({ ...s, entry: e.target.value }))}
        >
          {s.nodes.map((n) => (
            <option key={n.id}>{n.id}</option>
          ))}
        </select>
      </label>
      <label>
        Total send cap
        <input
          aria-label="Scenario total send cap"
          type="number"
          min={1}
          max={500}
          disabled={disabled}
          value={s.maxSteps}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isInteger(v) && v >= 1 && v <= 500) apply(() => ({ ...s, maxSteps: v }));
          }}
        />
      </label>
      {s.nodes.map((n) => (
        <fieldset key={n.id} aria-label={'Scenario node ' + n.id} disabled={disabled}>
          <legend>{n.id}</legend>
          <label>
            Node ID
            <input
              aria-label={'Node ID ' + n.id}
              defaultValue={n.id}
              onBlur={(e) => {
                if (e.target.value !== n.id) {
                  try {
                    const next = renameScenarioNode(s, n.id, e.target.value);
                    apply(() => next);
                  } catch (error) {
                    e.target.value = n.id;
                    setNotice(String(error));
                  }
                }
              }}
            />
          </label>
          <label>
            Request
            <select
              aria-label={'Node request ' + n.id}
              value={n.requestId}
              onChange={(e) => node(n.id, { requestId: e.target.value })}
            >
              {!workspace.requests.some((r) => r.id === n.requestId) && (
                <option value={n.requestId}>Missing request: {n.requestId}</option>
              )}
              {workspace.requests
                .filter((r) => ['http', 'graphql'].includes(r.protocol))
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.collection} / {r.name}
                  </option>
                ))}
            </select>
          </label>
          {(['onSuccess', 'onFailure'] as const).map((k) => (
            <label key={k}>
              {k === 'onSuccess' ? 'Success destination' : 'Failure destination'}
              <select
                aria-label={k + ' ' + n.id}
                value={n[k]}
                onChange={(e) => node(n.id, { [k]: e.target.value })}
              >
                <option value="">End scenario</option>
                {s.nodes.map((x) => (
                  <option key={x.id}>{x.id}</option>
                ))}
              </select>
            </label>
          ))}
          <label>
            Condition
            <select
              aria-label={'Node condition ' + n.id}
              value={n.condition.kind}
              onChange={(e) =>
                node(n.id, {
                  condition: {
                    kind: e.target.value,
                    ...(e.target.value === 'previous-status' ? { status: 200 } : {}),
                  },
                })
              }
            >
              {['always', 'previous-passed', 'previous-failed', 'previous-status'].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          {n.condition.kind === 'previous-status' && (
            <label>
              Previous status
              <input
                aria-label={'Node status ' + n.id}
                type="number"
                min={100}
                max={599}
                value={n.condition.status}
                onChange={(e) => {
                  const status = Number(e.target.value);
                  if (Number.isInteger(status) && status >= 100 && status <= 599)
                    node(n.id, { condition: { kind: n.condition.kind, status } });
                }}
              />
            </label>
          )}
          {(
            [
              ['repeat', 1, 20],
              ['retries', 0, 3],
              ['delayMs', 0, 10000],
            ] as const
          ).map(([k, min, max]) => (
            <label key={k}>
              {k}
              <input
                aria-label={k + ' ' + n.id}
                type="number"
                min={min}
                max={max}
                value={n[k]}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isInteger(v) && v >= min && v <= max) node(n.id, { [k]: v });
                }}
              />
            </label>
          ))}
          <button onClick={() => apply(() => removeScenarioNode(s, n.id))}>
            Remove node {n.id}
          </button>
        </fieldset>
      ))}
      <button
        disabled={
          disabled ||
          s.nodes.length >= 100 ||
          !workspace.requests.some((r) => ['http', 'graphql'].includes(r.protocol))
        }
        onClick={() =>
          apply(() => {
            let i = 1;
            while (s.nodes.some((n) => n.id === 'node' + i)) i++;
            return {
              ...s,
              nodes: [
                ...s.nodes,
                {
                  id: 'node' + i,
                  requestId: workspace.requests.find((r) =>
                    ['http', 'graphql'].includes(r.protocol),
                  )!.id,
                  repeat: 1,
                  retries: 0,
                  delayMs: 0,
                  onSuccess: '',
                  onFailure: '',
                  condition: { kind: 'always' },
                },
              ],
            };
          })
        }
      >
        Add scenario node
      </button>
      <p role="status">{notice}</p>
    </details>
  );
}
