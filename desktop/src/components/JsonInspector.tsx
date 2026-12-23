import { useMemo, useState } from 'react';
import {
  inspectJson,
  jsonAt,
  jsonChildren,
  jsonSummary,
  pointer,
  JsonPath,
} from '../lib/json-inspector';
export function JsonInspector({ text }: { text: string }) {
  const parsed = useMemo(() => {
    try {
      return { value: inspectJson(text), error: '' };
    } catch {
      return {
        value: null,
        error:
          'This response is not valid JSON within the 2 MB explorer limit. Use raw text instead.',
      };
    }
  }, [text]);
  const [path, setPath] = useState<JsonPath>([]),
    [offset, setOffset] = useState(0);
  if (parsed.error) return <p className="muted">{parsed.error}</p>;
  let value: unknown;
  try {
    value = jsonAt(parsed.value, path);
  } catch {
    value = parsed.value;
  }
  const children = jsonChildren(value, offset),
    total = value !== null && typeof value === 'object' ? Object.keys(value).length : 0;
  const navigate = (next: JsonPath) => {
    setPath(next);
    setOffset(0);
  };
  return (
    <section className="json-inspector" aria-label="JSON explorer">
      <nav aria-label="JSON breadcrumbs">
        <button onClick={() => navigate([])}>Root</button>
        {path.map((key, i) => (
          <button key={i} onClick={() => navigate(path.slice(0, i + 1))}>
            {String(key) || '(empty key)'}
          </button>
        ))}
      </nav>
      <p className="json-pointer">
        JSON Pointer: <code>{pointer(path) || '(root)'}</code>
      </p>
      {total ? (
        <>
          <div className="json-children">
            {children.map((child) => (
              <button
                key={String(child.key)}
                disabled={path.length >= 32}
                onClick={() => navigate([...path, child.key])}
              >
                <strong>{String(child.key) || '(empty key)'}</strong>
                <code>{jsonSummary(child.value)}</code>
              </button>
            ))}
          </div>
          <p className="muted">
            {offset + 1}-{Math.min(offset + 200, total)} of {total} fields. Read-only. Depth limit:
            32.
          </p>
          <div className="json-pagination">
            <button disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 200))}>
              Previous fields
            </button>
            <button disabled={offset + 200 >= total} onClick={() => setOffset(offset + 200)}>
              Next fields
            </button>
          </div>
        </>
      ) : (
        <pre>{JSON.stringify(value, null, 2)}</pre>
      )}
    </section>
  );
}
