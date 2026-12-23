import { it, expect } from 'vitest';
import { parseSource, batchSources } from '../src/lib/import-batch';
import { portable } from '../src/types';
const doc = (auth: unknown) => ({
  info: {
    name: 'Auth migration',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  auth,
  item: [
    { name: 'Inherited', request: { method: 'GET', url: 'http://127.0.0.1:4320/projects' } },
    {
      name: 'Folder',
      auth: {
        type: 'basic',
        basic: [
          { key: 'username', value: 'user' },
          { key: 'password', value: 'private-basic' },
        ],
      },
      item: [
        { name: 'Basic', request: { method: 'GET', url: 'http://127.0.0.1:4320/projects' } },
        {
          name: 'Public',
          request: {
            method: 'GET',
            url: 'http://127.0.0.1:4320/projects',
            auth: { type: 'noauth' },
          },
        },
      ],
    },
  ],
});
it('imports collection and folder helpers with explicit noauth and excludes secrets on save', () => {
  const w = parseSource(
    JSON.stringify(doc({ type: 'bearer', bearer: [{ key: 'token', value: 'private-bearer' }] })),
    'auth.json',
  );
  expect(w.requests.map((r) => r.auth.kind)).toEqual(['bearer', 'basic', 'none']);
  expect(w.requests[1].auth.secret).toBe('private-basic');
  expect(JSON.stringify(portable(w))).not.toContain('private-');
});
it('supports literal explicit header API key', () => {
  const w = parseSource(
    JSON.stringify(
      doc({
        type: 'apikey',
        apikey: [
          { key: 'in', value: 'header' },
          { key: 'key', value: 'X-Client-Key' },
          { key: 'value', value: 'fixture-key' },
        ],
      }),
    ),
    'auth.json',
  );
  expect(w.requests[0].auth).toEqual({
    kind: 'apiKey',
    username: '',
    secret: 'fixture-key',
    headerName: 'X-Client-Key',
  });
});
it('refuses unsupported, malformed, templated or query helpers atomically', () => {
  for (const auth of [
    { type: 'oauth2' },
    { type: 'bearer', bearer: [{ key: 'token', value: '{{TOKEN}}' }] },
    { type: 'bearer', bearer: [{ key: 'token', value: 3 }] },
    {
      type: 'bearer',
      bearer: [
        { key: 'token', value: 'one' },
        { key: 'token', value: 'two' },
      ],
    },
    {
      type: 'apikey',
      apikey: [
        { key: 'in', value: 'query' },
        { key: 'key', value: 'key' },
      ],
    },
  ])
    expect(() =>
      batchSources([
        { name: 'good.json', text: JSON.stringify(doc({ type: 'noauth' })) },
        { name: 'bad.json', text: JSON.stringify(doc(auth)) },
      ]),
    ).toThrow();
});
it('refuses helper/header conflicts instead of silently replacing wire auth', () => {
  const d = doc({ type: 'bearer', bearer: [{ key: 'token', value: 'fixture' }] });
  (d.item[0] as any).request.header = [{ key: 'Authorization', value: 'Other' }];
  expect(() => parseSource(JSON.stringify(d), 'auth.json')).toThrow('conflicts');
});

const insomniaKey = (authentication: unknown, headers: unknown[] = []) => ({
  type: 'collection.insomnia.rest/5.0',
  name: 'Keys',
  collection: [
    { name: 'Key request', method: 'GET', url: 'https://example.test', authentication, headers },
  ],
});
it('imports Insomnia v5 and legacy header API key with secret exclusion', () => {
  const auth = { type: 'apikey', key: 'X-Client-Key', value: 'private-apikey', addTo: 'header' };
  for (const doc of [
    insomniaKey(auth),
    {
      resources: [
        { _id: 'w', _type: 'workspace', name: 'W' },
        {
          _id: 'r',
          _type: 'request',
          parentId: 'w',
          method: 'GET',
          url: 'https://example.test',
          authentication: auth,
        },
      ],
    },
  ]) {
    const w = parseSource(JSON.stringify(doc), 'key.json');
    expect(w.requests[0].auth).toEqual({
      kind: 'apiKey',
      username: '',
      secret: 'private-apikey',
      headerName: 'X-Client-Key',
    });
    expect(JSON.stringify(portable(w))).not.toContain('private-apikey');
  }
});
it('refuses ambiguous/nonheader/template/options/conflicting Insomnia keys atomically', () => {
  const base = { type: 'apikey', key: 'X-Key', value: 'private-apikey', addTo: 'header' };
  for (const patch of [
    { addTo: 'queryParams' },
    { addTo: 'cookie' },
    { addTo: undefined },
    { key: 'Content-Length' },
    { key: 'Cookie' },
    { key: 'Authorization' },
    { key: 'X Bad' },
    { value: '' },
    { key: '' },
    { value: '{{KEY}}' },
    { value: '{% tag %}' },
    { value: 'bad\r\nx' },
    { value: 3 },
    { custom: true },
  ])
    expect(() =>
      batchSources([
        { name: 'good.json', text: JSON.stringify(insomniaKey(base)) },
        { name: 'bad.json', text: JSON.stringify(insomniaKey({ ...base, ...patch })) },
      ]),
    ).toThrow();
  expect(() =>
    parseSource(JSON.stringify(insomniaKey(base, [{ name: 'x-key', value: 'other' }])), 'key.json'),
  ).toThrow('conflicts');
  expect(
    parseSource(JSON.stringify(insomniaKey({ ...base, disabled: true })), 'key.json').requests[0]
      .auth.kind,
  ).toBe('none');
});

it('flattens nearest enabled Insomnia folder auth;none blocks and disabled falls through', () => {
  const auth = { type: 'bearer', token: 'private-folder', prefix: 'Bearer' },
    request = (name: string, authentication?: unknown) => ({
      name,
      method: 'GET',
      url: 'https://example.test',
      authentication,
    });
  const d = {
    type: 'collection.insomnia.rest/5.0',
    name: 'Folders',
    collection: [
      {
        name: 'Outer',
        authentication: auth,
        children: [
          request('Parent inherited'),
          {
            name: 'Inner',
            authentication: { type: 'basic', username: 'u', password: 'private-inner' },
            children: [
              request('Nearest'),
              request('None', { type: 'none' }),
              request('Disabled', { type: 'bearer', token: 'unused', disabled: true }),
            ],
          },
        ],
      },
    ],
  };
  const w = parseSource(JSON.stringify(d), 'i.json');
  expect(w.requests.map((r) => r.auth.kind)).toEqual(['bearer', 'basic', 'none', 'basic']);
  expect(w.requests.map((r) => r.auth.secret)).toEqual([
    'private-folder',
    'private-inner',
    '',
    'private-inner',
  ]);
  expect(JSON.stringify(portable(w))).not.toContain('private-');
});
it('supports legacy folder header auth and skips disabled ancestor,never workspace auth', () => {
  const d = {
    resources: [
      { _id: 'w', _type: 'workspace', name: 'W' },
      {
        _id: 'a',
        _type: 'request_group',
        parentId: 'w',
        name: 'Outer',
        authentication: { type: 'apikey', key: 'X-Key', value: 'private-key', addTo: 'header' },
      },
      {
        _id: 'b',
        _type: 'request_group',
        parentId: 'a',
        name: 'Inner',
        authentication: { type: 'basic', disabled: true, username: 'ignored' },
      },
      {
        _id: 'r',
        _type: 'request',
        parentId: 'b',
        method: 'GET',
        url: 'https://example.test',
        authentication: {},
      },
    ],
  };
  expect(parseSource(JSON.stringify(d), 'i.json').requests[0].auth.kind).toBe('apiKey');
  for (const patch of [
    { type: 'oauth2' },
    { type: 'bearer', token: '{{KEY}}' },
    { type: 'none', custom: true },
  ]) {
    (d.resources[1] as any).authentication = patch;
    expect(() => parseSource(JSON.stringify(d), 'i.json')).toThrow();
  }
  (d.resources[1] as any).authentication = { type: 'none' };
  (d.resources[0] as any).authentication = { type: 'bearer', token: 'not-used' };
  expect(() => parseSource(JSON.stringify(d), 'i.json')).toThrow('workspace');
});
it('refuses inherited header collisions and malformed/cyclic hierarchy atomically', () => {
  const d = {
    resources: [
      { _id: 'w', _type: 'workspace', name: 'W' },
      {
        _id: 'f',
        _type: 'request_group',
        parentId: 'w',
        name: 'F',
        authentication: { type: 'bearer', token: 'folder-key' },
      },
      {
        _id: 'r',
        _type: 'request',
        parentId: 'f',
        method: 'GET',
        url: 'https://example.test',
        headers: [{ name: 'Authorization', value: 'explicit' }],
      },
    ],
  };
  expect(() => parseSource(JSON.stringify(d), 'i.json')).toThrow('conflicts');
  (d.resources[2] as any).headers = [];
  (d.resources[1] as any).authentication = { disabled: 'true' };
  expect(() => parseSource(JSON.stringify(d), 'i.json')).toThrow();
  (d.resources[1] as any).authentication = {};
  d.resources[1].parentId = 'f';
  expect(() => parseSource(JSON.stringify(d), 'i.json')).toThrow('cyclic');
});

it('refuses inherited folder headers rather than altering auth/header precedence', () => {
  const d = {
    type: 'collection.insomnia.rest/5.0',
    collection: [
      {
        name: 'F',
        headers: [{ name: 'Authorization', value: 'other' }],
        authentication: { type: 'bearer', token: 'fixture' },
        children: [{ name: 'R', method: 'GET', url: 'https://example.test' }],
      },
    ],
  };
  expect(() => parseSource(JSON.stringify(d), 'i.json')).toThrow('folder headers');
});
