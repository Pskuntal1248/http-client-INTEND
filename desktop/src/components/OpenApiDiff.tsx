import { useState, useRef, useEffect } from 'react';
import { parseDocument } from 'yaml';
import { command } from '../lib/bridge';
export function OpenApiDiff() {
  const [mode, setMode] = useState('structural');
  const [before, setBefore] = useState(''),
    [after, setAfter] = useState(''),
    [result, setResult] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const version = useRef(0),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      version.current++;
    };
  }, []);
  const load = async (file: File, which: 'before' | 'after') => {
    const v = ++version.current;
    setResult('');
    (which === 'before' ? setBefore : setAfter)('');
    setBusy(true);
    try {
      if (file.size > 1024 * 1024) throw Error('Spec exceeds1MB');
      let text = await file.text();
      if (!file.name.endsWith('.json')) {
        const doc = parseDocument(text, { uniqueKeys: true });
        if (doc.errors.length) throw Error('Invalid YAML');
        text = JSON.stringify(doc.toJS({ maxAliasCount: 20 }));
      }
      await command('openapi_operations', { text });
      if (alive.current && v === version.current) {
        (which === 'before' ? setBefore : setAfter)(text);
        setNotice(which + ': ' + file.name + ' loaded locally');
      }
    } catch (error) {
      if (alive.current) setNotice(String(error));
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  return (
    <details className="openapi-diff">
      <summary>Compare two local OpenAPI specs</summary>
      <p>
        Choose structural locations or conservative change-risk hints. Neither is a breaking-change
        verdict or compatibility assurance. Operation/path/key names may be private. Values/examples
        omitted. Structural references compare as data. Both specs stay local;no requests or model
        calls.
      </p>
      <label>
        Before spec
        <input
          type="file"
          aria-label="Before OpenAPI spec"
          disabled={busy}
          accept=".json,.yaml,.yml"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void load(file, 'before');
            e.target.value = '';
          }}
        />
      </label>
      <label>
        After spec
        <input
          type="file"
          aria-label="After OpenAPI spec"
          disabled={busy}
          accept=".json,.yaml,.yml"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void load(file, 'after');
            e.target.value = '';
          }}
        />
      </label>
      <label>
        Comparison kind
        <select
          aria-label="OpenAPI comparison kind"
          disabled={busy}
          value={mode}
          onChange={(e) => {
            version.current++;
            setResult('');
            setMode(e.target.value);
          }}
        >
          <option value="structural">Structural locations only</option>
          <option value="risk">Conservative change-risk hints (incomplete)</option>
        </select>
      </label>
      <p>
        Change-risk hints flag selected likely compatibility hazards. No findings is not a
        compatibility pass. Selected common parameter/body schema shape, constraint, property and
        composition changes are flagged without deciding direction or breakage.
        Annotation/vendor-extension changes ignored. Full dialect, semantic equivalence,
        serialization, servers and runtime behavior are not analyzed.
      </p>
      <button
        disabled={busy || !before || !after}
        onClick={async () => {
          const v = ++version.current;
          setBusy(true);
          setResult('');
          try {
            const r = await command(
              mode === 'risk' ? 'review_openapi_change_risks' : 'diff_openapi_specs',
              { before, after },
            );
            if (alive.current && v === version.current) setResult(JSON.stringify(r, null, 2));
          } catch (error) {
            if (alive.current) setNotice(String(error));
          } finally {
            if (alive.current) setBusy(false);
          }
        }}
      >
        Compare specs offline
      </button>
      {result && (
        <>
          <label>
            {mode === 'risk' ? 'Review conservative change-risk hints' : 'Review structural diff'}
            <textarea
              aria-label={
                mode === 'risk' ? 'OpenAPI change-risk review' : 'OpenAPI structural diff'
              }
              value={result}
              onChange={(e) => setResult(e.target.value)}
            />
          </label>
          <button
            onClick={() => {
              try {
                JSON.parse(result);
                const url = URL.createObjectURL(new Blob([result], { type: 'application/json' }));
                const a = document.createElement('a');
                a.href = url;
                a.download = 'intend-openapi-diff.json';
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              } catch {
                setNotice('Report needs valid JSON');
              }
            }}
          >
            Download reviewed spec diff
          </button>
        </>
      )}
      <p role="status">{notice}</p>
    </details>
  );
}
