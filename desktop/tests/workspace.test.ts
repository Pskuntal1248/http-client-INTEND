import { describe, it, expect } from 'vitest';
import { blankRequest, emptyWorkspace, portable, parseWorkspace, localLint } from '../src/types';
describe('portable workspace', () => {
  it('omits arbitrary body, notes, query and named credentials', () => {
    const r = blankRequest();
    r.url = 'https://user:pass@example.com/path?key=hidden';
    r.body = 'private body';
    r.notes = 'private notes';
    r.auth.secret = 'private auth';
    r.headers = [{ key: 'Authorization', value: 'private header', enabled: true, secret: false }];
    const data = JSON.stringify(portable({ ...emptyWorkspace, requests: [r] }));
    for (const value of [
      'user:pass',
      'key=hidden',
      'private body',
      'private notes',
      'private auth',
      'private header',
    ])
      expect(data).not.toContain(value);
  });
  it('round-trips structured collections', () => {
    const w = { ...emptyWorkspace, requests: [blankRequest()] };
    expect(parseWorkspace(JSON.stringify(w))).toEqual(w);
  });
  it('rejects malformed imports before mutation', () => {
    expect(() => parseWorkspace('{"version":99}')).toThrow();
    expect(() => parseWorkspace(JSON.stringify({ ...emptyWorkspace, requests: [{}] }))).toThrow();
  });
  it('labels local lint rather than claiming model use', () => {
    const r = blankRequest();
    r.body = '{invalid';
    expect(localLint(r).join()).toContain('invalid');
  });
});
import { fromCurl, fromOpenApi, fromPostman } from '../src/lib/importers';
describe('safe import parsers', () => {
  it('parses a quoted JSON cURL body without executing it', () => {
    const r = fromCurl(
      `curl -X POST 'https://example.com/tasks' -H 'Content-Type: application/json' --data-raw '{"name":"test"}'`,
    );
    expect(r.method).toBe('POST');
    expect(r.body).toBe('{"name":"test"}');
    expect(r.headers[0].key).toBe('Content-Type');
  });
  it('rejects shell execution and file reads', () => {
    expect(() => fromCurl('curl https://example.com; whoami')).toThrow();
    expect(() => fromCurl('curl https://example.com -d @secrets.txt')).toThrow();
  });
  it('imports OpenAPI operations without resolving external references', () => {
    const w = fromOpenApi(
      JSON.stringify({
        openapi: '3.1.0',
        info: { title: 'Pets' },
        servers: [{ url: 'http://localhost' }],
        paths: { '/pets/{id}': { get: { summary: 'Get pet' } } },
      }),
    );
    expect(w.requests[0].url).toBe('http://localhost/pets/{{id}}');
  });
  it('imports Postman raw request but not scripts', () => {
    const w = fromPostman(
      JSON.stringify({
        info: {
          name: 'Demo',
          schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
        },
        item: [
          {
            name: 'Get',
            request: { method: 'GET', url: 'http://localhost' },
            event: [{ script: { exec: ['dangerous()'] } }],
          },
        ],
      }),
    );
    expect(w.requests.length).toBe(1);
    expect(JSON.stringify(w)).not.toContain('dangerous()');
  });
});
import { safeContextUrl } from '../src/types';
it('fails closed for templated or malformed URL query secrets', () => {
  const values = [
    '{{BASE_URL}}/path?token=actual-secret',
    'https://{{HOST}}/path?secret=actual-secret',
    'not a URL?x=actual-secret',
  ];
  for (const url of values) {
    const r = blankRequest();
    r.url = url;
    expect(safeContextUrl(url)).not.toContain('actual-secret');
    expect(JSON.stringify(portable({ ...emptyWorkspace, requests: [r] }))).not.toContain(
      'actual-secret',
    );
  }
});

it('rejects unknown auth and environment secret-extension fields', () => {
  const w = structuredClone(emptyWorkspace);
  const r = blankRequest();
  (r.auth as unknown as Record<string, string>).refreshToken = 'PRIVATE';
  w.requests = [r];
  expect(() => parseWorkspace(JSON.stringify(w))).toThrow();
  delete (r.auth as unknown as Record<string, string>).refreshToken;
  (w.environments[0] as unknown as Record<string, string>).privateToken = 'PRIVATE';
  expect(() => parseWorkspace(JSON.stringify(w))).toThrow();
});

it('keeps cURL repeated data, explicit content types, JSON fragments and empty bodies', () => {
  const form = fromCurl('curl https://example.com -d a=1 -d b=2');
  expect(form.body).toBe('a=1&b=2');
  expect(form.headers.find((h) => h.key === 'Content-Type')?.value).toBe(
    'application/x-www-form-urlencoded',
  );
  const json = fromCurl(`curl https://example.com --json '{"a":' --json '1}'`);
  expect(json.body).toBe('{"a":1}');
  expect(json.headers.find((h) => h.key === 'Accept')?.value).toBe('application/json');
  expect(fromCurl("curl https://example.com --data-raw '@literal'").body).toBe('@literal');
  expect(fromCurl("curl https://example.com -d ''").method).toBe('POST');
  expect(
    fromCurl("curl https://example.com --json '{}' -H 'Content-Type: text/plain'").headers.filter(
      (h) => h.key.toLowerCase() === 'content-type',
    ),
  ).toHaveLength(1);
  expect(() => fromCurl('curl https://example.com --json @private')).toThrow('file reads');
  expect(() => fromCurl("curl https://example.com --json '{}' -d a=1")).toThrow('Mixed');
});

it('redacts common secret-name variants in portable pairs', () => {
  const w = structuredClone(emptyWorkspace);
  w.environments[0].values = ['passphrase', 'passwd', 'private_key', 'session'].map((key) => ({
    key,
    value: 'PRIVATE',
    enabled: true,
    secret: false,
  }));
  expect(portable(w).environments[0].values.every((v) => v.secret && v.value === '')).toBe(true);
});

const postmanBody = (body: unknown, extra = {}) =>
  fromPostman(
    JSON.stringify({
      info: {
        name: 'Bodies',
        schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
      },
      item: [
        { name: 'Imported', request: { method: 'POST', url: 'http://localhost', body, ...extra } },
      ],
    }),
  ).requests[0];
it('imports Postman URL-encoded fields as ordered editable rows', () => {
  const r = postmanBody({
    mode: 'urlencoded',
    urlencoded: [
      { key: 'a b', value: 'é+&=' },
      { key: 'a b', value: '' },
      { key: 'hidden', value: 'omit', disabled: true },
      { key: 'empty' },
    ],
  });
  expect(r.bodyMode).toBe('urlencoded');
  expect(r.body).toBe('');
  expect(r.form?.map((p) => [p.key, p.value, p.enabled])).toEqual([
    ['a b', 'é+&=', true],
    ['a b', '', true],
    ['hidden', 'omit', false],
    ['empty', '', true],
  ]);
  expect(() =>
    postmanBody(
      { mode: 'urlencoded', urlencoded: [] },
      { header: [{ key: 'Content-Type', value: 'custom' }] },
    ),
  ).toThrow('Content-Type');
  expect(() =>
    postmanBody({ mode: 'urlencoded', urlencoded: [{ key: 'x', value: { private: 'bad' } }] }),
  ).toThrow('text');
  expect(
    postmanBody({ mode: 'urlencoded', urlencoded: [{ key: 'x', value: '{{TOKEN}}' }] }).form?.[0]
      .value,
  ).toBe('{{TOKEN}}');
});
it('imports Postman GraphQL as editable query and object variables', () => {
  const r = postmanBody({
    mode: 'graphql',
    graphql: {
      query: 'query Pick($id:ID!){item(id:$id){id}}',
      variables: '{"id":"x"}',
      operationName: 'Pick',
    },
  });
  expect(r.protocol).toBe('graphql');
  expect(r.method).toBe('POST');
  expect(JSON.parse(r.variables)).toEqual({ id: 'x' });
  expect(r.operationName).toBe('Pick');
  expect(r.body).toContain('query Pick');
  for (const variables of ['[]', 'null', 'invalid'])
    expect(() =>
      postmanBody({ mode: 'graphql', graphql: { query: 'query { id }', variables } }),
    ).toThrow();
});
it('omits disabled Postman bodies and refuses enabled external file or unknown bodies', () => {
  expect(postmanBody({ mode: 'raw', raw: 'PRIVATE', disabled: true }).body).toBe('');
  expect(postmanBody({ mode: 'file', file: { src: 'private' }, disabled: true }).body).toBe('');
  for (const mode of ['file', 'future'])
    expect(() => postmanBody({ mode })).toThrow('manual migration');
  expect(
    postmanBody({ mode: 'raw', raw: '{}', options: { raw: { language: 'json' } } }).headers[0]
      .value,
  ).toBe('application/json');
});
it('imports Postman URL-string shorthand as GET', () => {
  const w = fromPostman(
    JSON.stringify({
      info: { schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
      item: [{ request: 'https://example.invalid/path' }],
    }),
  );
  expect(w.requests[0].method).toBe('GET');
  expect(w.requests[0].url).toBe('https://example.invalid/path');
});

it('imports Postman structured queries once with disabled/repeated rows and secrets', () => {
  const r = postmanBody(undefined, {
    url: {
      raw: 'https://example.invalid/path?a=stale&token=private&disabled=no',
      query: [
        { key: 'a', value: 'a & b' },
        { key: 'a', value: '' },
        { key: 'disabled', value: 'no', disabled: true },
        { key: 'token', value: 'private' },
        { key: 'empty', value: null },
      ],
    },
  });
  expect(r.url).toBe('https://example.invalid/path');
  expect(r.params.map((x) => [x.key, x.value, x.enabled])).toEqual([
    ['a', 'a & b', true],
    ['a', '', true],
    ['disabled', 'no', false],
    ['token', 'private', true],
    ['empty', '', true],
  ]);
  expect(r.params[3].secret).toBe(true);
  expect(() =>
    postmanBody(undefined, { url: { raw: 'https://example.invalid', query: [{ key: 7 }] } }),
  ).toThrow('text');
  for (const key of ['', null, '{{KEY}}'])
    expect(() =>
      postmanBody(undefined, {
        url: { raw: 'https://example.invalid', query: [{ key, value: 'x' }] },
      }),
    ).toThrow('literal');
});

it('imports literal cURL data-urlencode forms without reading files or encoding names again', () => {
  expect(
    fromCurl(
      "curl https://example.invalid --data-urlencode 'q=雪 +&=' --data-urlencode '=a b' --data-urlencode 'no space'",
    ).body,
  ).toBe('q=%E9%9B%AA%20%2B%26%3D&a%20b&no%20space');
  expect(
    fromCurl("curl https://example.invalid --data-urlencode 'already%20key=value@literal'").body,
  ).toBe('already%20key=value%40literal');
  expect(fromCurl("curl https://example.invalid --data-urlencode 'x=!()*'").body).toBe(
    'x=%21%28%29%2A',
  );
  for (const arg of ['@file', 'name@file', '{{VALUE}}'])
    expect(() => fromCurl("curl https://example.invalid --data-urlencode '" + arg + "'")).toThrow();
});

it('rejects unsupported import sizes and optional field shapes before editor mutation', () => {
  const bad = [
    { notes: { bad: 'shape' } },
    { environmentId: 0 },
    { environmentId: '' },
    { name: 'x'.repeat(501) },
    { url: 'http://localhost/' + 'x'.repeat(8192) },
    { body: '雪'.repeat(700000) },
    { operationName: 7 },
    {
      headers: Array.from({ length: 1001 }, () => ({
        key: 'x',
        value: '',
        enabled: true,
        secret: false,
      })),
    },
    { assertions: [{ target: 'status', operator: 'equals', expected: '200', unknown: true }] },
    { upload: { name: 'bad\nfile', mime: 'text/plain', data: 'AA==' } },
  ];
  for (const patch of bad)
    expect(() =>
      parseWorkspace(
        JSON.stringify({ ...emptyWorkspace, requests: [{ ...blankRequest(), ...patch }] }),
      ),
    ).toThrow();
});

it('round trips saved grpc descriptor batch without rejecting supported protocol', () => {
  const r = blankRequest();
  r.protocol = 'grpc';
  r.url = 'grpc://127.0.0.1:4322';
  r.body = JSON.stringify({
    descriptorSet: 'fixture',
    service: 'fixture.Echo',
    method: 'Client',
    message: [{ text: 'one' }, { text: 'two' }],
  });
  const w = { ...emptyWorkspace, requests: [r] };
  expect(parseWorkspace(JSON.stringify(w))).toEqual(w);
});
