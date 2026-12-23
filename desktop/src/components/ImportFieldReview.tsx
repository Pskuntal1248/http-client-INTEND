import React from 'react';
import { ApiRequest, Workspace } from '../types';
import { importPlan } from '../lib/import-merge';
export function fieldReview(existing: Workspace, incoming: Workspace, active: Set<string>) {
  const plan = importPlan(existing, incoming, true, active);
  let bytes = 0,
    count = 0;
  const rows = plan.changes
    .filter((c) => c.kind === 'replace')
    .flatMap((c) => {
      const before = existing.requests.find((r) => r.id === c.id)!,
        after = plan.requests.find((r) => r.id === c.id)!;
      return c.fields.map((field) => {
        if (['id', 'name', 'collection', 'protocol'].includes(field))
          throw Error('Identity cannot be changed in field review');
        const old = JSON.stringify(before[field as keyof ApiRequest], null, 2) ?? '[field absent]',
          next = JSON.stringify(after[field as keyof ApiRequest], null, 2) ?? '[field absent]';
        bytes += old.length + next.length;
        if (bytes > 256 * 1024 || ++count > 200)
          throw Error(
            'Field review exceeds200fields/256KB. Split the import; no hidden or truncated replacement.',
          );
        return { id: c.id, name: c.collection + '/' + c.name, field, before: old, after: next };
      });
    });
  return { plan, rows };
}
export function ImportFieldReview({
  rows,
  choices,
  onChange,
}: {
  rows: ReturnType<typeof fieldReview>['rows'];
  choices: Record<string, string[]>;
  onChange: (choices: Record<string, string[]>) => void;
}) {
  return (
    <section className="import-field-review">
      <p>
        Incoming values are selected by default. Uncheck a field to keep its existing value. Each
        array/object is one field, replaced whole. Full before/after shown locally and may contain
        private data. No field is hidden or truncated.
      </p>
      {rows.map((r) => (
        <div key={r.id + ':' + r.field}>
          <label>
            <input
              type="checkbox"
              aria-label={'Use incoming ' + r.name + ' ' + r.field}
              checked={(choices[r.id] || []).includes(r.field)}
              onChange={(e) =>
                onChange({
                  ...choices,
                  [r.id]: e.target.checked
                    ? [...(choices[r.id] || []), r.field]
                    : (choices[r.id] || []).filter((f) => f !== r.field),
                })
              }
            />
            {r.name} · {r.field}
          </label>
          <div className="import-field-values">
            <div>
              <strong>Existing</strong>
              <pre>{r.before}</pre>
            </div>
            <div>
              <strong>Incoming</strong>
              <pre>{r.after}</pre>
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}
