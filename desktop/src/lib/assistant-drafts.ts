import type { ApiRequest, Assertion } from '../types';
const fields = (v: unknown, allowed: string[]): Record<string, unknown> => {
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    Object.keys(v).some((k) => !allowed.includes(k))
  )
    throw Error('Unsupported draft fields');
  return v as Record<string, unknown>;
};
export function reviewedAssertions(value: unknown): Assertion[] {
  if (!Array.isArray(value) || value.length > 100) throw Error('At most100 assertions');
  return value.map((x) => {
    const a = fields(x, ['target', 'operator', 'expected']);
    if (
      typeof a.target !== 'string' ||
      typeof a.operator !== 'string' ||
      typeof a.expected !== 'string' ||
      a.target.length > 500 ||
      a.expected.length > 4096 ||
      !['equals', 'contains', 'exists', 'lessThan'].includes(a.operator) ||
      !(
        ['status', 'time', 'body'].includes(a.target) ||
        /^header:[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(a.target) ||
        (a.target.startsWith('/') && !/~(?![01])/.test(a.target))
      )
    )
      throw Error('Invalid reviewed assertion');
    return a as Assertion;
  });
}
export function reviewedAssistantDraft(
  value: unknown,
): Pick<ApiRequest, 'name' | 'method' | 'url' | 'body' | 'notes'> {
  const d = fields(value, ['name', 'method', 'url', 'body', 'notes']);
  for (const k of ['name', 'method', 'url', 'body', 'notes'])
    if (
      typeof d[k] !== 'string' ||
      (d[k] as string).length > (k === 'body' ? 65536 : k === 'notes' ? 10000 : 8192)
    )
      throw Error('Invalid draft strings');
  if (
    !(d.name as string).trim() ||
    (d.name as string).length > 200 ||
    !['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(d.method as string)
  )
    throw Error('Invalid draft name/method');
  const url = d.url as string,
    u = new URL(url);
  if (
    !['http:', 'https:'].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    /[{}\s\\]/.test(url) ||
    url.includes('?') ||
    url.includes('#')
  )
    throw Error('Literal HTTP(S) URL without credentials/query/fragment required');
  return d as ReturnType<typeof reviewedAssistantDraft>;
}
