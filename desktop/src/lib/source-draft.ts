import { blankRequest, type ApiRequest, parseWorkspace, emptyWorkspace } from '../types';
export type SourceRoute = {
  method: string;
  path: string;
  line: number;
  function: string;
  file?: string;
  framework?: string;
  confidence?: string;
};
export function sourceRequestDraft(route: SourceRoute, base: string): ApiRequest {
  if (
    !route ||
    !['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(route.method) ||
    typeof route.path !== 'string' ||
    !route.path.startsWith('/') ||
    route.path.startsWith('//') ||
    route.path.length > 2048 ||
    /[?*#\\\r\n]/.test(route.path)
  )
    throw Error('Unsupported literal route. Edit manually.');
  const url = new URL(base);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw Error('Base URL must be HTTP(S), without credentials, query or fragment');
  if (/\{[^}]+\}|<[^>]+>/.test(route.path))
    throw Error('Parameterized route needs explicit values. Edit manually.');
  const r = blankRequest('Source drafts');
  r.method = route.method;
  r.name = `${route.method} ${route.path}`;
  r.url = base.replace(/\/$/, '') + route.path;
  r.notes =
    'Static source draft. Verify router prefixes, server URL, auth and inputs. Status200 is an editable placeholder,not source evidence. No request was run.' +
    (route.file
      ? '\nEvidence: ' +
        route.file.slice(0, 500) +
        ':' +
        route.line +
        ' ' +
        route.function.slice(0, 200)
      : '') +
    (route.confidence ? '\n' + route.confidence.slice(0, 1000) : '');
  r.assertions = [{ target: 'status', operator: 'equals', expected: '200' }];
  return r;
}
export function reviewedSourceDraft(text: string) {
  if (new TextEncoder().encode(text).length > 256 * 1024) throw Error('Draft exceeds256KB');
  const r = JSON.parse(text);
  return parseWorkspace(JSON.stringify({ ...emptyWorkspace, requests: [r] })).requests[0];
}
