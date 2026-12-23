import type { ApiRequest, Run } from '../types';
import { curlSnippet } from './snippets';
export function bugReport(request: ApiRequest, run: Run, expected: string, steps: string): string {
  if (
    !['http', 'graphql'].includes(request.protocol) ||
    run.state !== 'complete' ||
    run.requestId !== request.id ||
    run.events.length
  )
    throw Error('A matching completed HTTP/GraphQL response is required.');
  if (expected.length > 4000 || steps.length > 8000)
    throw Error('Expected behavior or steps exceed report limits.');
  const clean = structuredClone(request);
  clean.headers = clean.headers.map((h) => ({
    ...h,
    value: 'REENTER_REVIEWED_HEADER',
    secret: false,
  }));
  const tests =
    run.tests
      .map(
        (t, i) =>
          `${i + 1}. ${t.passed ? 'passed' : 'failed'}${t.schemaResult?.state === 'incomplete' ? ' (schema incomplete)' : ''}`,
      )
      .join('\n') || 'No assertions recorded.';
  return [
    '# API bug report draft',
    '',
    `Request: ${request.name}`,
    `Protocol/method: ${request.protocol} / ${request.protocol === 'graphql' ? 'POST' : request.method}`,
    `Observed HTTP status: ${run.status}`,
    `Elapsed: ${run.elapsedMs} ms; response bytes: ${run.bytes}`,
    '',
    '## Expected behavior',
    expected || '[Describe expected behavior]',
    '',
    '## Reproduction steps',
    steps || '[Describe setup and steps]',
    '',
    '## Request template (not executed)',
    curlSnippet(clean),
    '',
    '## Assertion outcomes',
    tests,
    '',
    '## Privacy and reproducibility limits',
    'Draft only. Review names, URL paths and your notes before sharing. Credentials, query values, request/response bodies, response headers, assertion expected values and environment values are not copied. All request header values require re-entry. Re-enter required private values locally; this redacted template is not a complete runnable reproduction. Cookies, client certificates, proxy configuration, folder values and dynamic captures are not reproduced. No root cause or fix is inferred. The response is one observation, not proof of current server behavior.',
  ].join('\n');
}

export function reproductionScript(request: ApiRequest, run: Run): string {
  bugReport(request, run, '', '');
  if (
    request.upload ||
    request.useClientCertificate ||
    request.useSessionCookies ||
    request.proxyUrl ||
    !['none', '', 'basic', 'bearer', 'apiKey'].includes(request.auth.kind)
  )
    throw Error(
      'Runnable companion excludes files, cookie jars, client certificates, proxies and challenge/generated auth. Use the reviewed Markdown template for this request.',
    );
  const formMode = ['urlencoded', 'multipart'].includes(request.bodyMode || '')
    ? request.bodyMode
    : 'raw';
  const headers = request.headers
    .filter((h) => h.enabled && h.key)
    .map((h, i) => {
      if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(h.key)) throw Error('Header name invalid');
      return { name: h.key, env: `REPRO_HEADER_${i + 1}` };
    });
  if (new Set(headers.map((h) => h.name.toLowerCase())).size !== headers.length)
    throw Error('Runnable companion does not support duplicate header names.');
  if (
    formMode !== 'raw' &&
    headers.some((h) =>
      ['content-type', 'content-length', 'transfer-encoding'].includes(h.name.toLowerCase()),
    )
  )
    throw Error(
      'Form companion generates its own framing and Content-Type;remove explicit framing headers before generating.',
    );
  if (
    formMode === 'raw' &&
    (request.body || request.protocol === 'graphql') &&
    !headers.some((h) => h.name.toLowerCase() === 'content-type')
  )
    headers.push({ name: 'Content-Type', env: 'REPRO_CONTENT_TYPE' });
  if (request.auth.kind && request.auth.kind !== 'none') {
    const name =
      request.auth.kind === 'apiKey' ? request.auth.headerName || 'x-api-key' : 'Authorization';
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name)) throw Error('Auth header name invalid');
    if (!headers.some((h) => h.name.toLowerCase() === name.toLowerCase()))
      headers.push({ name, env: 'REPRO_AUTHORIZATION' });
  }
  const config = {
    bodyMode: formMode,
    method: request.protocol === 'graphql' ? 'POST' : request.method,
    bodyRequired: request.protocol === 'graphql' || Boolean(request.body),
    headers,
  };
  return `#!/usr/bin/env python3
"""Reviewed local reproduction companion. Python3 standard library.
No request is made without --send. No original URL/query/body/header/auth/env values
are embedded. Re-enter exact private setup locally. This is not full reproduction
until you supply those values; server state/cookies/cert/proxy are not reconstructed. Generated form encoding is not byte-for-byte INTEND multipart boundary equality. urllib may add transport
headers and differs from INTEND wire/TLS/HTTP versions. 10s is socket timeout,
not a guaranteed whole-response deadline. DNS/network environment may differ.
Set REPRO_URL to the exact resolved URL INCLUDING intended query/params.
Set each header env below to its exact value; set auth including Basic/Bearer prefix.
For raw body/GraphQL use REPRO_BODY_FILE containing exact wire bytes (GraphQL envelope).
For form mode use REPRO_FORM_FILE: UTF-8 JSON array of objects with key,value strings
and optional enabled boolean. Re-enter resolved fields locally,ordered duplicates allowed.
Disabled rows omitted. No template expansion or files/part MIME. Multipart boundary generated
locally;repeated text parts UTF-8. This is not automatic replay of captured private data.
No automatic credentials, redirects, retry, proxy environment, cookie jar or AI.
"""
import argparse, json, os, pathlib, sys, secrets, urllib.request, urllib.error, urllib.parse
CONFIG = json.loads(${JSON.stringify(JSON.stringify(config))})
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--send', action='store_true', help='Explicitly send once to locally configured REPRO_URL; may change data/incur costs')
    args = parser.parse_args()
    if not args.send:
        print('No request sent. Configure REPRO_URL, header env variables and optional REPRO_BODY_FILE, review locally, then use --send.')
        print(json.dumps(CONFIG, indent=2))
        return 0
    url = os.environ.get('REPRO_URL', '')
    target = urllib.parse.urlsplit(url)
    if target.scheme not in ('http', 'https') or not target.hostname or target.username or target.password or target.fragment:
        raise ValueError('REPRO_URL needs http(s), host, no userinfo or fragment')
    headers = {}
    for row in CONFIG['headers']:
        if row['env'] not in os.environ:
            raise ValueError('Missing local env ' + row['env'])
        value = os.environ[row['env']]
        if '\\r' in value or '\\n' in value:
            raise ValueError('Header contains newline')
        headers[row['name']] = value
    mode = CONFIG.get('bodyMode', 'raw')
    if mode in ('urlencoded', 'multipart'):
        if os.environ.get('REPRO_BODY_FILE'):
            raise ValueError('Raw body file conflicts with form mode')
        form_path = os.environ.get('REPRO_FORM_FILE', '')
        if not form_path:
            raise ValueError('Set REPRO_FORM_FILE with reviewed resolved text rows')
        raw = pathlib.Path(form_path).read_bytes()
        if len(raw) > 2 * 1024 * 1024:
            raise ValueError('Form file exceeds2MB')
        rows = json.loads(raw.decode('utf-8'))
        if not isinstance(rows, list) or len(rows) > 1000:
            raise ValueError('Form needs up to1000rows')
        pairs = []
        for row in rows:
            if not isinstance(row, dict) or set(row) - {'key','value','enabled'} or not isinstance(row.get('key'), str) or not isinstance(row.get('value'), str) or type(row.get('enabled', True)) is not bool:
                raise ValueError('Form needs explicit text key/value and optional enabled bool')
            key, value = row['key'], row['value']
            if len(key) > 500 or len(value) > 65536 or '{{' in key or '{{' in value or any(c in key for c in ['\\r','\\n','\\x00','"','\\\\']):
                raise ValueError('Use bounded resolved text and simple field names')
            if row.get('enabled', True):
                pairs.append((key,value))
        if mode == 'urlencoded':
            body = urllib.parse.urlencode(pairs).encode('utf-8')
            headers['Content-Type'] = 'application/x-www-form-urlencoded'
        else:
            boundary = 'repro-' + secrets.token_hex(24)
            parts = []
            for key, value in pairs:
                parts.append(('--' + boundary + '\\r\\nContent-Disposition: form-data; name="' + key + '"\\r\\nContent-Type: text/plain; charset=UTF-8\\r\\n\\r\\n' + value + '\\r\\n').encode('utf-8'))
            parts.append(('--' + boundary + '--\\r\\n').encode('ascii'))
            body = b''.join(parts)
            headers['Content-Type'] = 'multipart/form-data; boundary=' + boundary
    else:
        body_path = os.environ.get('REPRO_BODY_FILE', '')
        if CONFIG['bodyRequired'] and not body_path:
            raise ValueError('Set REPRO_BODY_FILE with reviewed exact wire body')
        body = pathlib.Path(body_path).read_bytes() if body_path else None
    if body is not None and len(body) > 2 * 1024 * 1024:
        raise ValueError('Body exceeds2MB')
    request = urllib.request.Request(url, data=body, headers=headers, method=CONFIG['method'])
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    try:
        response = opener.open(request, timeout=10)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        preview = response.read(2 * 1024 * 1024 + 1)
        print(json.dumps({'status': response.code, 'bytesRead': len(preview), 'truncated': len(preview) > 2 * 1024 * 1024, 'note': 'Response body/headers not printed or saved. Redirects not followed. One observation, not proof of current bug/root cause.'}))
    return 0
if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception:
        print('Reproduction failed. Inspect local configuration/server privately. No retry; error details omitted to avoid private-value disclosure.', file=sys.stderr)
        sys.exit(1)
`;
}
