import { it, expect } from 'vitest';
import { fromHar } from '../src/lib/har-import';
import { parseSource, batchSources } from '../src/lib/import-batch';
import { portable } from '../src/types';
const request = () => ({
  method: 'POST',
  url: 'https://example.test/echo?x=1&x=2&token=PRIVATE',
  httpVersion: 'HTTP/2',
  cookies: [{ name: 'session', value: 'PRIVATE_COOKIE' }],
  headers: [
    { name: 'Host', value: 'example.test' },
    { name: 'Content-Length', value: '999' },
    { name: 'X-Duplicate', value: 'one' },
    { name: 'X-Duplicate', value: 'two' },
    { name: 'Authorization', value: 'Bearer PRIVATE_AUTH' },
  ],
  queryString: [
    { name: 'x', value: '1' },
    { name: 'x', value: '2' },
    { name: 'token', value: 'PRIVATE' },
  ],
  bodySize: 2,
  postData: { mimeType: 'application/json', text: '{}' },
});
const har = (q: any = request()) =>
  JSON.stringify({
    log: {
      version: '1.2',
      entries: [
        {
          request: q,
          response: { content: { text: 'PRIVATE_RESPONSE' } },
          comment: 'PRIVATE_METADATA',
        },
      ],
    },
  });
it('HAR request-only draft preserves duplicates,blanks sensitive rows,excludes responses and metadata', () => {
  const w = fromHar(har()),
    r = w.requests[0];
  expect(r.url).toBe('https://example.test/echo');
  expect(r.params.map((x) => x.value)).toEqual(['1', '2', '']);
  expect(r.params[2].secret).toBe(true);
  expect(r.headers.map((x) => x.key)).toEqual([
    'X-Duplicate',
    'X-Duplicate',
    'Authorization',
    'Content-Type',
  ]);
  expect(r.headers[2].value).toBe('');
  expect(r.body).toBe('{}');
  expect(r.assertions).toEqual([]);
  const s = JSON.stringify(w);
  for (const value of ['PRIVATE_RESPONSE', 'PRIVATE_COOKIE', 'PRIVATE_AUTH', 'PRIVATE_METADATA'])
    expect(s).not.toContain(value);
  expect(r.notes).toContain('incomplete');
  expect(portable(w).requests[0].params[2].value).toBe('');
});
it('HAR URL-encoded forms preserve ordered duplicate unicode rows and session-only markers', () => {
  const q = request();
  q.postData = {
    mimeType: 'application/x-www-form-urlencoded',
    params: [
      { name: 'x', value: 'é' },
      { name: 'x', value: 'two' },
      { name: 'password', value: 'PRIVATE' },
    ],
  } as any;
  const r = fromHar(har(q)).requests[0];
  expect(r.bodyMode).toBe('urlencoded');
  expect(r.form?.map((x) => [x.key, x.value, x.secret])).toEqual([
    ['x', 'é', false],
    ['x', 'two', false],
    ['password', '', true],
  ]);
});
it('unsupported entries fail whole capture and never guess payload or encoding', () => {
  for (const mutate of [
    (q: any) => (q.url = 'file:///private'),
    (q: any) => (q.url = 'https://u:p@example.test/'),
    (q: any) => (q.queryString[2].value = 'DIFFERENT'),
    (q: any) => (q.postData.params = []),
    (q: any) => (q.postData.mimeType = 'application/octet-stream'),
    (q: any) => (q.postData.encoding = 'base64'),
    (q: any) => (q.postData.text = '{{timestamp}}'),
    (q: any) =>
      (q.postData = {
        mimeType: 'multipart/form-data',
        params: [{ name: 'file', fileName: 'private' }],
      }),
    (q: any) => q.headers.push({ name: 'Content-Encoding', value: 'gzip' }),
    (q: any) => delete q.postData,
  ]) {
    const q = request();
    mutate(q);
    expect(() => fromHar(har(q))).toThrow();
  }
  expect(() => fromHar('{bad')).toThrow();
  expect(() => fromHar(JSON.stringify({ log: { version: '1.1', entries: [] } }))).toThrow();
});
it('direct HAR and JSON-detected HAR integrate ordinary batch review', () => {
  expect(parseSource('\uFEFF' + har(), 'capture.har').requests.length).toBe(1);
  expect(parseSource(har(), 'capture.json').requests.length).toBe(1);
  expect(batchSources([{ name: 'capture.har', text: har() }]).workspace.requests.length).toBe(1);
});
