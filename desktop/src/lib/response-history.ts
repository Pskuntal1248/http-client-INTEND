export type QueryHistory = { kind: 'jsonpath' | 'xpath'; expression: string };
const KEY = 'intend-response-query-history';
export function queryHistory(): QueryHistory[] {
  try {
    const data = JSON.parse(sessionStorage.getItem(KEY) || '[]');
    return Array.isArray(data)
      ? data
          .filter(
            (x) =>
              x &&
              ['jsonpath', 'xpath'].includes(x.kind) &&
              typeof x.expression === 'string' &&
              x.expression.length <= 512,
          )
          .slice(0, 12)
      : [];
  } catch {
    return [];
  }
}
export function rememberQuery(kind: string, expression: string): QueryHistory[] {
  if (!['jsonpath', 'xpath'].includes(kind) || !expression.trim() || expression.length > 512)
    return queryHistory();
  const current = queryHistory().filter((x) => x.kind !== kind || x.expression !== expression);
  const out = [{ kind: kind as QueryHistory['kind'], expression }, ...current].slice(0, 12);
  try {
    sessionStorage.setItem(KEY, JSON.stringify(out));
  } catch {}
  return out;
}
export function clearQueryHistory() {
  sessionStorage.removeItem(KEY);
}
