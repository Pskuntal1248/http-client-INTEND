import { OpenApiDiff } from './OpenApiDiff';
import { useState, useRef, useEffect } from 'react';
import { parseDocument } from 'yaml';
import { command } from '../lib/bridge';
import type { Run, Assertion, ApiRequest } from '../types';
type Operation = { path: string; method: string; label: string };
export function OpenApiDocs({
  run,
  onApply,
  requestId,
  request,
}: {
  run?: Run;
  requestId: string;
  request: ApiRequest;
  onApply: (draft: Assertion) => void;
}) {
  const [source, setSource] = useState(''),
    [ops, setOps] = useState<Operation[]>([]),
    [chosen, setChosen] = useState('0'),
    [report, setReport] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [draft, setDraft] = useState('');
  const revision = useRef(0),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      revision.current++;
    };
  }, []);
  useEffect(() => {
    setReport('');
    setDraft('');
    revision.current++;
  }, [run?.id, run?.state, request]);
  return (
    <section className="graphql-docs" aria-label="Local OpenAPI contract">
      <h3>Local OpenAPI response contract</h3>
      <OpenApiDiff />
      <p className="muted">
        Attach a local OpenAPI3 JSON/YAML spec, select its operation, then check the current
        completed response offline. Association is explicit. Save/load below uses a private local
        per-request file, not automatic association or cloud sync. Specs may contain private
        examples/defaults. No requests or model calls. This is a bounded schema subset, not full
        OpenAPI conformance. Confirm the selected operation matches the response.
      </p>
      <label>
        OpenAPI spec
        <input
          aria-label="OpenAPI spec file"
          type="file"
          accept=".json,.yaml,.yml"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const v = ++revision.current;
            setSource('');
            setOps([]);
            setReport('');
            setDraft('');
            setBusy(true);
            try {
              if (file.size > 1024 * 1024) throw Error('Spec exceeds1MB');
              let text = await file.text();
              if (!file.name.toLowerCase().endsWith('.json')) {
                const doc = parseDocument(text, { uniqueKeys: true });
                if (doc.errors.length) throw Error('Invalid YAML');
                text = JSON.stringify(doc.toJS({ maxAliasCount: 20 }));
              }
              const result = await command<{ operations: Operation[] }>('openapi_operations', {
                text,
              });
              if (alive.current && v === revision.current) {
                setSource(text);
                setOps(result.operations);
                setChosen('0');
                setNotice(file.name + ' loaded locally. Nothing checked yet.');
              }
            } catch (error) {
              if (alive.current && v === revision.current) setNotice(String(error));
            } finally {
              if (alive.current) setBusy(false);
              e.target.value = '';
            }
          }}
        />
      </label>
      <div className="contract-record-actions">
        <button
          disabled={busy}
          onClick={async () => {
            const v = ++revision.current;
            setBusy(true);
            setReport('');
            setDraft('');
            try {
              const saved = await command<{
                found: boolean;
                association?: { text: string; path: string; method: string };
              }>('load_contract_association', { requestId });
              if (!saved.found) {
                if (alive.current && v === revision.current)
                  setNotice('No saved contract association for this request.');
                return;
              }
              const a = saved.association!,
                r = await command<{ operations: Operation[] }>('openapi_operations', {
                  text: a.text,
                });
              if (alive.current && v === revision.current) {
                setSource(a.text);
                setOps(r.operations);
                setChosen(
                  String(r.operations.findIndex((o) => o.path === a.path && o.method === a.method)),
                );
                setNotice('Saved local contract loaded. Nothing checked or sent.');
              }
            } catch (error) {
              if (alive.current && v === revision.current) setNotice(String(error));
            } finally {
              if (alive.current) setBusy(false);
            }
          }}
        >
          Load saved local contract
        </button>
        <button
          disabled={busy}
          onClick={async () => {
            if (
              !window.confirm(
                'Delete this request local contract association? Original spec file stays untouched.',
              )
            )
              return;
            try {
              await command('delete_contract_association', { requestId });
              setNotice('Saved association deleted. Current session selection retained.');
            } catch (error) {
              setNotice(String(error));
            }
          }}
        >
          Delete saved contract
        </button>
      </div>
      {ops.length > 0 && (
        <>
          <button
            disabled={busy}
            onClick={async () => {
              const op = ops[Number(chosen)];
              if (!op) return;
              if (
                !window.confirm(
                  'Save this spec and selected operation locally for this request? Spec examples/defaults may be private. No request/model call.',
                )
              )
                return;
              try {
                const result = await command<{ message: string }>('save_contract_association', {
                  requestId,
                  text: source,
                  path: op.path,
                  method: op.method,
                });
                if (alive.current) setNotice(result.message);
              } catch (error) {
                if (alive.current) setNotice(String(error));
              }
            }}
          >
            Save selected contract locally
          </button>
          <details>
            <summary>Review spec before local save</summary>
            <textarea readOnly aria-label="Local contract spec review" value={source} />
          </details>
          <label>
            Operation
            <select
              aria-label="Contract operation"
              value={chosen}
              onChange={(e) => {
                revision.current++;
                setChosen(e.target.value);
                setReport('');
                setDraft('');
              }}
            >
              {ops.map((o, i) => (
                <option key={i} value={i}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={busy}
            onClick={async () => {
              const op = ops[Number(chosen)];
              if (!op) return;
              const v = ++revision.current;
              setBusy(true);
              setReport('');
              setDraft('');
              try {
                const result = await command('check_openapi_path', {
                  text: source,
                  path: op.path,
                  method: op.method,
                  request,
                });
                if (alive.current && v === revision.current)
                  setReport(JSON.stringify(result, null, 2));
              } catch (error) {
                if (alive.current && v === revision.current) setNotice(String(error));
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            Check selected literal URL path offline
          </button>
          <button
            disabled={busy}
            onClick={async () => {
              const op = ops[Number(chosen)];
              if (!op) return;
              const v = ++revision.current;
              setBusy(true);
              setReport('');
              setDraft('');
              try {
                const result = await command('check_openapi_security', {
                  text: source,
                  path: op.path,
                  method: op.method,
                  request,
                });
                if (alive.current && v === revision.current)
                  setReport(JSON.stringify(result, null, 2));
              } catch (error) {
                if (alive.current && v === revision.current) setNotice(String(error));
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            Inspect declared security configuration
          </button>
          <button
            disabled={busy}
            onClick={async () => {
              const op = ops[Number(chosen)];
              if (!op) return;
              const v = ++revision.current;
              setBusy(true);
              setReport('');
              setDraft('');
              try {
                const result = await command('check_openapi_request', {
                  text: source,
                  path: op.path,
                  method: op.method,
                  request,
                });
                if (alive.current && v === revision.current)
                  setReport(JSON.stringify(result, null, 2));
              } catch (error) {
                if (alive.current && v === revision.current) setNotice(String(error));
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            Check raw editor request offline
          </button>
          <button
            disabled={busy || !run || run.state !== 'complete'}
            onClick={async () => {
              const op = ops[Number(chosen)];
              if (!op || !run) return;
              const v = ++revision.current;
              setBusy(true);
              setReport('');
              setDraft('');
              try {
                const result = await command<{ assertionDraft?: Assertion }>(
                  'check_openapi_response',
                  { text: source, path: op.path, method: op.method, id: run.id },
                );
                if (alive.current && v === revision.current) {
                  const { assertionDraft, ...summary } = result;
                  setReport(JSON.stringify(summary, null, 2));
                  setDraft(assertionDraft ? JSON.stringify(assertionDraft, null, 2) : '');
                }
              } catch (error) {
                if (alive.current && v === revision.current) setNotice(String(error));
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            Check completed response
          </button>
          <button
            disabled={busy || !run || run.state !== 'complete'}
            onClick={async () => {
              const op = ops[Number(chosen)];
              if (!op || !run) return;
              const v = ++revision.current;
              setBusy(true);
              setReport('');
              setDraft('');
              try {
                const result = await command('check_openapi_headers', {
                  text: source,
                  path: op.path,
                  method: op.method,
                  id: run.id,
                });
                if (alive.current && v === revision.current)
                  setReport(JSON.stringify(result, null, 2));
              } catch (error) {
                if (alive.current && v === revision.current) setNotice(String(error));
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            Check response headers offline
          </button>
          <small>
            Run: {run?.id || 'none'} · body and header checks are separate. Header check supports
            simple primitives,primitive arrays and flat primitive objects (explode true/false).
            Single header line only; quoted comma/escape syntax,nested types and content forms
            remain incomplete. Values omitted; property names can be private. Raw request check is
            separate and does not resolve templates/session secrets or verify URL path mapping.
            Separate path check compares exact literal pathname with simple/label/matrix
            primitive/primitive-array/flat-object path parameters (label requires leading dot;matrix
            requires semicolonname=value or explodedobject semicolonkey=value;explodedlabel uses dot
            separators,other arrays/objects commas;literal delimiters split before
            decoding,200tokens;arrays support either explode flag;objectexplode=true uses key=value
            pairs,false alternating key,value),no server/base-prefix resolution. Unsupported checks
            are incomplete.
          </small>
        </>
      )}
      <p role="status">{notice}</p>
      {draft && (
        <>
          <label>
            Review schema assertion draft
            <textarea
              aria-label="Contract assertion draft"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <p className="muted">
            Includes the local spec as a reference bundle. Review for private examples or defaults
            before saving/exporting. Applying only appends a test to the editor, not a request send
            or save. Unsupported schema keywords still yield incomplete.
          </p>
          <button
            onClick={() => {
              try {
                const a = JSON.parse(draft);
                if (
                  Object.keys(a).sort().join(',') !== 'expected,operator,target' ||
                  a.target !== 'body' ||
                  a.operator !== 'schema' ||
                  typeof a.expected !== 'string' ||
                  new TextEncoder().encode(a.expected).length > 65536
                )
                  throw Error('Expected body/schema assertion within64KB');
                JSON.parse(a.expected);
                onApply(a);
                setDraft('');
                setReport('');
                setNotice('Assertion appended to editor. Save separately. No request sent.');
              } catch (error) {
                setNotice(String(error));
              }
            }}
          >
            Apply reviewed schema test to editor
          </button>
        </>
      )}
      {report && (
        <>
          <label>
            Editable contract report
            <textarea
              aria-label="Contract report"
              value={report}
              onChange={(e) => setReport(e.target.value)}
            />
          </label>
          <button
            onClick={() => {
              try {
                JSON.parse(report);
                const url = URL.createObjectURL(new Blob([report], { type: 'application/json' }));
                const a = document.createElement('a');
                a.href = url;
                a.download = 'intend-contract-report.json';
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              } catch {
                setNotice('Report needs valid JSON');
              }
            }}
          >
            Download reviewed contract report
          </button>
        </>
      )}
    </section>
  );
}
