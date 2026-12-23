import { ApiRequest, portable, emptyWorkspace } from '../types';
const shell = (s: string) => "'" + s.replace(/'/g, "'\\''") + "'";
export function curlSnippet(request: ApiRequest): string {
  if (!['http', 'graphql'].includes(request.protocol))
    throw Error('cURL snippets support HTTP/GraphQL only.');
  const clean = portable({ ...emptyWorkspace, requests: [request] }).requests[0];
  const parts = [
    'curl',
    '--request',
    shell(request.protocol === 'graphql' ? 'POST' : request.method),
    '--url',
    shell(clean.url),
  ];
  for (const p of clean.headers)
    if (p.enabled && p.key)
      parts.push('--header', shell(`${p.key}: ${p.secret ? 'REENTER_SECRET' : p.value}`));
  if (request.auth.kind !== 'none')
    parts.push(
      '--header',
      shell(
        request.auth.kind === 'apiKey'
          ? `${request.auth.headerName || 'X-API-Key'}: REENTER_SECRET`
          : 'Authorization: REENTER_SECRET',
      ),
    );
  if (request.protocol === 'graphql')
    parts.push(
      '--header',
      shell('Content-Type: application/json'),
      '--data-raw',
      shell(
        JSON.stringify({
          query: 'REENTER_QUERY',
          variables: {},
          ...(request.operationName ? { operationName: request.operationName } : {}),
        }),
      ),
    );
  else if (request.bodyMode === 'multipart')
    parts.push('--form', shell('REENTER_REVIEWED_MULTIPART_FIELDS'));
  else if (request.bodyMode === 'urlencoded')
    parts.push(
      '--header',
      shell('Content-Type: application/x-www-form-urlencoded'),
      '--data-raw',
      shell('REENTER_REVIEWED_ENCODED_FORM'),
    );
  else if (request.body) parts.push('--data-raw', shell('REENTER_REVIEWED_BODY'));
  if (request.params.length)
    parts.push('# Review/re-enter query parameters explicitly; omitted for privacy.');
  return parts.join(' \\\n  ');
}
