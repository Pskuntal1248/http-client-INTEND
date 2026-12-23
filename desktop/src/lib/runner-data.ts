import type { Environment, RunnerDataRow } from '../types';
export function runnerData(text: string, kind: 'csv' | 'json'): RunnerDataRow[] {
  if (new TextEncoder().encode(text).length > 1024 * 1024) throw Error('Runner data exceeds 1 MB');
  let rows: unknown;
  if (kind === 'json') rows = JSON.parse(text);
  else {
    const records: string[][] = [];
    let row: string[] = [],
      field = '',
      quoted = false,
      closed = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            quoted = false;
            closed = true;
          }
        } else field += c;
        continue;
      }
      if (c === '"') {
        if (field || closed) throw Error('Invalid CSV quoting');
        quoted = true;
      } else if (c === ',' || c === '\n' || c === '\r') {
        row.push(field);
        field = '';
        closed = false;
        if (c !== ',') {
          if (c === '\r' && text[i + 1] === '\n') i++;
          records.push(row);
          row = [];
        }
      } else {
        if (closed) throw Error('Unexpected text after CSV quote');
        field += c;
      }
    }
    if (quoted) throw Error('Unclosed CSV quote');
    if (field || closed || row.length) records.push([...row, field]);
    if (!records.length) throw Error('CSV needs headers and data');
    const headers = records.shift()!;
    if (headers.some((h) => !h || h.length > 200) || new Set(headers).size !== headers.length)
      throw Error('CSV headers need unique nonempty names');
    rows = records.map((r) => {
      if (r.length !== headers.length) throw Error('CSV row width mismatch');
      return Object.fromEntries(headers.map((h, i) => [h, r[i]]));
    });
  }
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 100)
    throw Error('Use 1 to 100 data rows');
  return rows.map((row) => {
    if (
      !row ||
      typeof row !== 'object' ||
      Array.isArray(row) ||
      Object.keys(row).length < 1 ||
      Object.keys(row).length > 100
    )
      throw Error('Each row needs 1 to 100 named scalar values');
    const out: RunnerDataRow = {};
    for (const [k, v] of Object.entries(row)) {
      if (
        !k ||
        k.length > 200 ||
        ['__proto__', 'constructor', 'prototype'].includes(k) ||
        v === null ||
        !['string', 'number', 'boolean'].includes(typeof v) ||
        (typeof v === 'number' && !Number.isFinite(v))
      )
        throw Error('Invalid data row key or scalar');
      const value = String(v);
      if (value.length > 65536) throw Error('Data value exceeds 65,536 characters');
      Object.defineProperty(out, k, { value, enumerable: true });
    }
    return out;
  });
}
export function dataEnvironment(base: Environment, row: RunnerDataRow): Environment {
  return {
    ...base,
    id: base.id + ':runner:' + crypto.randomUUID(),
    values: [
      ...base.values.filter((p) => !Object.hasOwn(row, p.key)),
      ...Object.entries(row).map(([key, value]) => ({ key, value, enabled: true, secret: false })),
    ],
  };
}
export function runnerHtml(report: unknown): string {
  const escape = (s: string) =>
    s.replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
    );
  return (
    '<!doctype html><meta charset="utf-8"><title>INTEND run report</title><style>body{font:14px/1.6 system-ui;margin:32px;max-width:1000px;color:#222}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f3f3f3;padding:20px}</style><h1>INTEND run report</h1><p>Reviewed local report. No scripts or external resources.</p><pre>' +
    escape(JSON.stringify(report, null, 2)) +
    '</pre>'
  );
}
