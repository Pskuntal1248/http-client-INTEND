import { Environment, pair, sensitive, Workspace } from '../types';
/** Flat data only. No expression evaluator, network or credential lookup. */
export function insomniaEnvironments(
  source: any,
  fallback = 'Insomnia environment',
): Environment[] {
  if (
    !source ||
    typeof source !== 'object' ||
    Array.isArray(source) ||
    source.meta?.isPrivate ||
    source.isPrivate
  )
    throw Error('Insomnia environment must be a non-private object');
  const data = (raw: any) => {
    if (raw === undefined) return [];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length > 1000)
      throw Error('Insomnia environment needs up to1000scalar keys');
    return Object.entries(raw).map(([key, value]) => {
      if (
        !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) ||
        key.length > 492 ||
        (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) ||
        (typeof value === 'number' && !Number.isFinite(value))
      )
        throw Error('Insomnia nested/nonidentifier values need manual migration');
      const text = value === null ? '' : String(value);
      if (text.length > 65536 || text.includes('{%') || text.includes('{{'))
        throw Error('Insomnia environment expressions or oversized values need manual migration');
      return { ...pair(), key, value: text, secret: sensitive(key) };
    });
  };
  const confidential = (raw: any) => {
    if (raw === undefined) return new Set<string>();
    if (!Array.isArray(raw) || raw.length > 1000 || raw.some((x) => typeof x !== 'string'))
      throw Error('Invalid confidentialKeys');
    return new Set<string>(raw);
  };
  const name = (raw: any) => {
    if (raw === undefined) return fallback;
    if (typeof raw !== 'string' || !raw || raw.length > 200)
      throw Error('Invalid environment name');
    return raw;
  };
  const base = data(source.data),
    secrets = confidential(source.confidentialKeys);
  for (const row of base) if (secrets.has(row.key)) row.secret = true;
  const baseName = name(source.name),
    result: Environment[] = [{ id: crypto.randomUUID(), name: baseName, values: base }];
  if (source.subEnvironments !== undefined && !Array.isArray(source.subEnvironments))
    throw Error('Invalid subEnvironments');
  for (const sub of source.subEnvironments || []) {
    if (
      result.length >= 100 ||
      !sub ||
      typeof sub !== 'object' ||
      Array.isArray(sub) ||
      sub.subEnvironments !== undefined ||
      sub.meta?.isPrivate ||
      sub.isPrivate
    )
      throw Error('Nested/private environment needs manual migration');
    const values = new Map(base.map((row) => [row.key, { ...row }])),
      privateKeys = confidential(sub.confidentialKeys);
    for (const row of data(sub.data))
      values.set(row.key, {
        ...row,
        secret: row.secret || privateKeys.has(row.key) || secrets.has(row.key),
      });
    for (const [key, row] of values)
      if (privateKeys.has(key) || secrets.has(key)) row.secret = true;
    if (values.size > 1000) throw Error('Merged environment exceeds1000keys');
    result.push({
      id: crypto.randomUUID(),
      name: baseName + ' / ' + name(sub.name),
      values: [...values.values()],
    });
  }
  return result;
}
export function insomniaTemplates(text: string): string {
  if (text.includes('{%') || text.includes('{{{') || text.includes('}}}'))
    throw Error('Insomnia tags need manual migration');
  const output = text.replace(/\{\{([^{}]+)\}\}/g, (_, inner: string) => {
    const match = /^\s*(?:_\.)?([A-Za-z_][A-Za-z0-9_]*)\s*$/.exec(inner);
    if (!match) throw Error('Insomnia expressions/nested paths need manual migration');
    return '{{' + match[1] + '}}';
  });
  if (output.replace(/\{\{[A-Za-z_][A-Za-z0-9_]*\}\}/g, '').match(/\{\{|\}\}/))
    throw Error('Malformed Insomnia variable reference');
  return output;
}
export function convertInsomniaTemplates(w: Workspace): Workspace {
  for (const r of w.requests) {
    r.url = insomniaTemplates(r.url);
    if (r.protocol !== 'graphql') {
      r.body = insomniaTemplates(r.body);
      r.variables = insomniaTemplates(r.variables);
    }
    for (const p of [...r.params, ...r.headers, ...(r.form || [])])
      p.value = insomniaTemplates(p.value);
  }
  return w;
}
