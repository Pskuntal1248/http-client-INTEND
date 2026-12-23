export type JsonPath = (string | number)[];
export function inspectJson(text: string): unknown {
  if (text.length > 2 * 1024 * 1024) throw Error('JSON explorer limit is 2 MB');
  return JSON.parse(text);
}
export function jsonAt(root: unknown, path: JsonPath): unknown {
  let value = root;
  for (const key of path) {
    if (
      value === null ||
      typeof value !== 'object' ||
      !Object.prototype.hasOwnProperty.call(value, key)
    )
      throw Error('JSON path no longer exists');
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}
export function pointer(path: JsonPath): string {
  return path.length
    ? '/' + path.map((x) => String(x).replace(/~/g, '~0').replace(/\//g, '~1')).join('/')
    : '';
}
export function jsonChildren(
  value: unknown,
  offset = 0,
): { key: string | number; value: unknown }[] {
  if (value === null || typeof value !== 'object') return [];
  if (Array.isArray(value))
    return value.slice(offset, offset + 200).map((v, i) => ({ key: offset + i, value: v }));
  return Object.keys(value)
    .slice(offset, offset + 200)
    .map((key) => ({ key, value: (value as Record<string, unknown>)[key] }));
}
export function jsonSummary(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return `Array (${value.length})`;
  if (typeof value === 'object') return `Object (${Object.keys(value).length})`;
  const text = JSON.stringify(value);
  return text.length > 240 ? text.slice(0, 240) + '...' : text;
}
