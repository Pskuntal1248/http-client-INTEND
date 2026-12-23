import { useState, useEffect } from 'react';
import type { Assertion, Run, Pair } from '../types';
import {
  responseAssertion,
  responseCapture,
  responseSchema,
  reviewedResponseAssertion,
} from '../lib/response-actions';
export function ResponseActions({
  run,
  onApply,
  onCapture,
  onReview,
}: {
  run: Run;
  onApply: (a: Assertion) => void;
  onCapture: (p: Pair) => void;
  onReview: () => void;
}) {
  const [captureName, setCaptureName] = useState(''),
    [captureDraft, setCaptureDraft] = useState(''),
    [target, setTarget] = useState('body'),
    [operator, setOperator] = useState<'equals' | 'contains' | 'exists'>('equals'),
    [draft, setDraft] = useState(''),
    [notice, setNotice] = useState('');
  useEffect(() => {
    setDraft('');
    setCaptureDraft('');
    setNotice('');
  }, [run.id, run.state]);
  let schemaPreview = '';
  try {
    const d = JSON.parse(draft);
    if (d.operator === 'schema') schemaPreview = d.expected;
  } catch {}
  return (
    <details className="info-box response-actions">
      <summary>Create test or capture from this response</summary>
      <p>
        Explicit local draft only,no model/network call. Exact expected value may contain
        secrets;review and edit before applying. Saved/exported tests may disclose expected values.
        Numeric JSON values/objects are refused for exact drafts to avoid browser precision changes.
        Use exists or a manually reviewed test. Original response untouched.
      </p>
      <label>
        Target (body or JSON Pointer)
        <input
          aria-label="Response action target"
          value={target}
          onChange={(e) => {
            setTarget(e.target.value);
            setDraft('');
            setCaptureDraft('');
          }}
        />
      </label>
      <label>
        Assertion
        <select
          aria-label="Response action operator"
          value={operator}
          onChange={(e) => {
            setOperator(e.target.value as typeof operator);
            setDraft('');
          }}
        >
          <option value="equals">equals</option>
          <option value="contains">contains</option>
          <option value="exists">exists</option>
        </select>
      </label>
      <button
        disabled={run.state !== 'complete' || run.events.length > 0}
        onClick={() => {
          try {
            setDraft(JSON.stringify(responseAssertion(run.body, target, operator), null, 2));
            setNotice('Draft only. Review private values before applying.');
          } catch (error) {
            setDraft('');
            setNotice(String(error));
          }
        }}
      >
        Prepare response assertion draft
      </button>
      <button
        disabled={run.state !== 'complete' || run.events.length > 0}
        onClick={() => {
          try {
            setDraft(JSON.stringify(responseSchema(run.body, target), null, 2));
            onReview();
            setNotice(
              'Observed type/shape draft only. No values,required fields,closed objects or validation contract inferred. Review property names before save/export. Empty arrays unconstrained;observed variants use anyOf.',
            );
          } catch (error) {
            setDraft('');
            setNotice(String(error));
          }
        }}
      >
        Prepare observed response schema draft
      </button>
      {draft && (
        <>
          <p>
            Schema drafts describe only this sample,not a server contract. Number type does not
            infer integer/range. No literal values copied,but property names may be private. Add
            constraints only after independent review. Shared schema validator is a bounded
            subset;unsupported keywords yield incomplete,not pass.
          </p>
          {schemaPreview && (
            <label>
              Editable observed schema
              <textarea
                className="observed-schema-editor"
                aria-label="Observed schema draft"
                value={schemaPreview}
                onChange={(e) => {
                  try {
                    const d = JSON.parse(draft);
                    d.expected = e.target.value;
                    setDraft(JSON.stringify(d, null, 2));
                  } catch {}
                }}
              />
            </label>
          )}
          <label>
            Review assertion draft
            <textarea
              aria-label="Response assertion draft"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <button
            onClick={() => {
              try {
                const a = reviewedResponseAssertion(draft);
                onApply(a);
                setDraft('');
                setNotice(
                  'Assertion appended to current request editor. Save separately;no request sent.',
                );
              } catch (error) {
                setNotice(String(error));
              }
            }}
          >
            Apply reviewed response test
          </button>
        </>
      )}
      <hr />
      <h4>Capture primitive on future sends</h4>
      <p>
        Draft stores only variable name and JSON Pointer, not this response value. Applying appends
        to request editor only. It does not capture this completed response or send a request. On a
        later explicit successful send, the backend captures that future response value into project
        session memory for subsequent variable expansion. Server values can be private/untrusted and
        can change future destinations/payloads; review every later send. No automatic chaining
        request. Capture metadata is saved only with normal Save.
      </p>
      <label>
        Capture variable name
        <input
          aria-label="Response capture name"
          value={captureName}
          onChange={(e) => {
            setCaptureName(e.target.value);
            setCaptureDraft('');
          }}
        />
      </label>
      <button
        disabled={run.state !== 'complete' || run.events.length > 0}
        onClick={() => {
          try {
            setCaptureDraft(
              JSON.stringify(responseCapture(run.body, target, captureName), null, 2),
            );
            setNotice('Capture metadata draft only. Current response value not copied or stored.');
          } catch (error) {
            setCaptureDraft('');
            setNotice(String(error));
          }
        }}
      >
        Prepare response capture draft
      </button>
      {captureDraft && (
        <>
          <label>
            Review capture metadata
            <textarea
              aria-label="Response capture draft"
              value={captureDraft}
              onChange={(e) => setCaptureDraft(e.target.value)}
            />
          </label>
          <button
            onClick={() => {
              try {
                const a = JSON.parse(captureDraft);
                if (
                  Object.keys(a).sort().join(',') !== 'enabled,key,secret,value' ||
                  a.enabled !== true ||
                  a.secret !== true ||
                  typeof a.key !== 'string' ||
                  typeof a.value !== 'string'
                )
                  throw Error('Capture draft requires exact enabled/secret metadata');
                const checked = responseCapture(run.body, a.value, a.key);
                onCapture(checked);
                setCaptureDraft('');
                setNotice(
                  'Capture metadata appended. No value captured, no send or save. Applies only to future explicit sends.',
                );
              } catch (error) {
                setNotice(String(error));
              }
            }}
          >
            Apply reviewed capture metadata
          </button>
        </>
      )}
      <p role="status">{notice}</p>
    </details>
  );
}
