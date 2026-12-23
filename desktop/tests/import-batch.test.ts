import { it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import {
  batchSources,
  zipSources,
  fromBru,
  fromInsomnia,
  parseSource,
  structured,
} from '../src/lib/import-batch';
import { collectionTree } from '../src/lib/collections';
import { collectionEdit } from '../src/lib/workflows';
import { blankRequest, emptyWorkspace } from '../src/types';
const postman = {
  info: {
    name: 'API',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  item: [
    {
      name: 'Payments',
      item: [
        {
          name: 'Invoices',
          item: [
            {
              name: 'Read invoice',
              request: { method: 'GET', url: 'https://example.com/invoice' },
            },
          ],
        },
      ],
    },
  ],
};
it('keeps full nested Postman folders, creates hierarchical nodes', () => {
  const w = parseSource(JSON.stringify(postman), 'p.json');
  expect(w.requests[0].collection).toBe('API/Payments/Invoices');
  const roots = collectionTree(w.requests);
  expect(roots[0].children[0].children[0].requests[0].name).toBe('Read invoice');
});
it('renames and deletes descendants atomically and blocks active children', () => {
  const a = blankRequest('API/Payments/Invoices'),
    b = blankRequest('API/Users'),
    w = { ...emptyWorkspace, requests: [a, b] };
  expect(
    collectionEdit(w, 'API/Payments', 'rename', 'API/Billing', new Set()).requests[0].collection,
  ).toBe('API/Billing/Invoices');
  expect(collectionEdit(w, 'API/Payments', 'delete', '', new Set()).requests).toEqual([b]);
  expect(() => collectionEdit(w, 'API', 'rename', 'Root', new Set([a.id]))).toThrow('Stop active');
  expect(() => collectionEdit(w, 'API', 'rename', 'API/Child', new Set())).toThrow('inside itself');
});
it('imports YAML OpenAPI and Swagger with examples, never fetches references', () => {
  const w = parseSource(
    'openapi: 3.0.3\ninfo:\n  title: Test\nservers:\n  - url: https://example.com\npaths:\n  /pets/{id}:\n    get:\n      parameters:\n        - in: query\n          name: limit\n          schema:\n            default: 5\n',
    'o.yaml',
  );
  expect(w.requests[0].url).toBe('https://example.com/pets/{{id}}');
  expect(w.requests[0].params[0].value).toBe('5');
  const sw = parseSource(
    JSON.stringify({
      swagger: '2.0',
      host: 'example.com',
      basePath: '/v1',
      paths: { '/pets': { get: {} } },
    }),
    's.json',
  );
  expect(sw.requests[0].url).toBe('https://example.com/v1/pets');
});
it('imports Insomnia folders and preserves disabled headers', () => {
  const w = parseSource(
    JSON.stringify({
      resources: [
        { _id: 'w', _type: 'workspace', name: 'API' },
        { _id: 'f', _type: 'request_group', parentId: 'w', name: 'Users' },
        {
          _id: 'r',
          _type: 'request',
          parentId: 'f',
          name: 'Get',
          method: 'GET',
          url: 'https://example.com',
          headers: [{ name: 'X-Test', value: '1', disabled: true }],
        },
      ],
    }),
    'i.json',
  );
  expect(w.requests[0].collection).toBe('API/Users');
  expect(w.requests[0].headers[0].enabled).toBe(false);
});
const bru =
  'meta {\n name: Read\n}\nget {\n url: https://example.com\n auth: none\n}\nheaders {\n X-Test: one\n}\n';
it('imports Bruno plain request data but rejects scripts and unsupported auth', () => {
  expect(fromBru(bru).requests[0].headers[0].key).toBe('X-Test');
  expect(() => fromBru(bru + 'script:pre-request {\n run()\n}\n')).toThrow('manual migration');
  expect(() => fromBru(bru.replace('auth: none', 'auth: inherit'))).toThrow('credential review');
});
it('imports multi-source ZIP without running anything, creates unique request IDs', () => {
  const data = zipSync({
    'postman.json': strToU8(JSON.stringify(postman)),
    'bruno/users/read.bru': strToU8(bru),
  });
  const result = zipSources(data);
  expect(result.workspace.requests).toHaveLength(2);
  expect(result.workspace.requests[1].collection).toBe('bruno/users');
  expect(new Set(result.workspace.requests.map((r) => r.id)).size).toBe(2);
});
it('rejects traversal, expanded-size abuse, invalid document, oversized batch', () => {
  expect(() => zipSources(zipSync({ '../bad.json': strToU8('{}') }))).toThrow('Unsafe');
  expect(() => zipSources(zipSync({ 'big.json': new Uint8Array(21 * 1024 * 1024) }))).toThrow(
    'expands',
  );
  expect(() => structured('a: 1\na: 2')).toThrow('Invalid');
  expect(() => parseSource('null', 'x.json')).toThrow('object');
  expect(() =>
    batchSources(Array.from({ length: 1001 }, () => ({ name: 'p.json', text: '{}' }))),
  ).toThrow('1,000');
});

it('shares equivalent batch environments without losing request bindings', () => {
  const result = batchSources(
    Array.from({ length: 120 }, (_, i) => ({
      name: `folder/request${i}.bru`,
      text: bru.replace('name: Read', `name: Read ${i}`),
    })),
  );
  expect(result.workspace.requests).toHaveLength(120);
  expect(result.workspace.environments).toHaveLength(1);
  expect(
    result.workspace.requests.every(
      (r) => r.environmentId === result.workspace.selectedEnvironment,
    ),
  ).toBe(true);
});

it('does not mistake an OpenAPI collection.json document for Bruno metadata', () => {
  const result = batchSources([
    {
      name: 'collection.json',
      text: JSON.stringify({
        openapi: '3.0.3',
        info: { title: 'API' },
        servers: [{ url: 'https://example.invalid' }],
        paths: { '/ok': { get: { summary: 'OK' } } },
      }),
    },
  ]);
  expect(result.workspace.requests).toHaveLength(1);
  expect(result.workspace.environments[0].id).not.toBe('local');
});

it('imports Postman scalar collection variables and flags secrets', () => {
  const source = {
    ...postman,
    variable: [
      { key: 'BASE_URL', value: 'https://example.invalid' },
      { key: 'TOKEN', value: 'fixture-private' },
      { key: 'OFF', value: 5, disabled: true },
      { key: 'FLAG', value: false },
    ],
  };
  const w = batchSources([{ name: 'p.json', text: JSON.stringify(source) }]).workspace;
  expect(w.environments[0].values.map((v) => v.value)).toEqual([
    'https://example.invalid',
    'fixture-private',
    '5',
    'false',
  ]);
  expect(w.environments[0].values[1].secret).toBe(true);
  expect(w.environments[0].values[2].enabled).toBe(false);
  expect(w.requests[0].environmentId).toBe(w.environments[0].id);
  for (const variable of [
    [{ key: 'X', value: {} }],
    [
      { key: 'X', value: 1 },
      { key: 'X', value: 2 },
    ],
  ])
    expect(() => parseSource(JSON.stringify({ ...postman, variable }), 'p.json')).toThrow('scalar');
});

it('uses OpenAPI server precedence/defaults and first inline named examples without fetching refs', () => {
  const doc = {
    openapi: '3.0.3',
    info: { title: 'Examples' },
    servers: [
      { url: 'https://{region}.example.invalid', variables: { region: { default: 'global' } } },
    ],
    paths: {
      '/x': {
        servers: [{ url: 'https://path.example.invalid' }],
        get: {
          parameters: [
            {
              in: 'query',
              name: 'limit',
              examples: { one: { value: 3 }, remote: { $ref: 'https://example.invalid' } },
            },
          ],
        },
        post: {
          servers: [
            { url: 'https://{stage}.example.invalid', variables: { stage: { default: 'test' } } },
          ],
          requestBody: {
            content: {
              'application/json': {
                examples: {
                  remote: { $ref: 'https://example.invalid' },
                  inline: { value: { name: 'Sample' } },
                },
              },
            },
          },
        },
      },
    },
  };
  const w = parseSource(JSON.stringify(doc), 'api.json');
  expect(w.requests[0].url).toBe('https://path.example.invalid/x');
  expect(w.requests[0].params[0].value).toBe('3');
  expect(w.requests[1].url).toBe('https://test.example.invalid/x');
  expect(JSON.parse(w.requests[1].body)).toEqual({ name: 'Sample' });
  expect(() =>
    parseSource(
      JSON.stringify({ ...doc, servers: [{ url: 'https://{missing}.example.invalid' }] }),
      'bad.json',
    ),
  ).toThrow('default');
});

it('imports modern Insomnia nested HTTP and GraphQL data without scripts or environment evaluation', () => {
  const doc = {
    type: 'collection.insomnia.rest/5.0',
    name: 'Modern',
    collection: [
      {
        name: 'Nested',
        children: [
          {
            name: 'Graph',
            method: 'POST',
            url: 'http://localhost/graphql',
            scripts: { preRequest: 'DO_NOT_RUN' },
            body: {
              mimeType: 'application/graphql',
              text: JSON.stringify({
                query: 'query Named { id }',
                variables: { id: 'one' },
                operationName: 'Named',
              }),
            },
          },
        ],
      },
    ],
  };
  const r = parseSource(JSON.stringify(doc), 'i.yaml').requests[0];
  expect(r.collection).toBe('Modern/Nested');
  expect(r.protocol).toBe('graphql');
  expect(r.body).toBe('query Named { id }');
  expect(JSON.parse(r.variables)).toEqual({ id: 'one' });
  expect(r.operationName).toBe('Named');
  expect(JSON.stringify(r)).not.toContain('DO_NOT_RUN');
  for (const collection of [
    [{ method: 'GRPC', url: 'localhost:50051' }],
    [
      {
        method: 'POST',
        url: 'http://localhost',
        body: {
          mimeType: 'multipart/form-data',
          params: [{ name: 'upload', type: 'file', fileName: '/private', value: '/private' }],
        },
      },
    ],
  ])
    expect(() => parseSource(JSON.stringify({ ...doc, collection }), 'i.json')).toThrow();
});
it('keeps Insomnia JSON content type and parses JSON-string GraphQL variables', () => {
  const resources = [
    {
      _id: 'r',
      _type: 'request',
      name: 'JSON',
      method: 'POST',
      url: 'https://example.invalid',
      body: { mimeType: 'application/json', text: '{}' },
    },
  ];
  expect(parseSource(JSON.stringify({ resources }), 'i.json').requests[0].headers[0].value).toBe(
    'application/json',
  );
  resources[0].body = {
    mimeType: 'application/graphql',
    text: JSON.stringify({ query: 'query {id}', variables: '{"id":7}' }),
  };
  expect(
    JSON.parse(parseSource(JSON.stringify({ resources }), 'i.json').requests[0].variables),
  ).toEqual({ id: 7 });
});
it('preserves distinct environment colors when otherwise-equivalent batch environments merge', () => {
  const one = structuredClone(emptyWorkspace),
    two = structuredClone(emptyWorkspace);
  one.requests = [blankRequest()];
  two.requests = [blankRequest()];
  one.environments[0].color = 'red';
  two.environments[0].color = 'blue';
  const w = batchSources([
    { name: 'one.json', text: JSON.stringify(one) },
    { name: 'two.json', text: JSON.stringify(two) },
  ]).workspace;
  expect(w.environments).toHaveLength(2);
  expect(w.environments.map((e) => e.color)).toEqual(['red', 'blue']);
  expect(w.requests[0].environmentId).not.toBe(w.requests[1].environmentId);
});

it('Insomnia text forms preserve ordered duplicate/disabled/secret fields without reading files', () => {
  const source = (mime: string, params: any[], headers: any[] = []) =>
    JSON.stringify({
      resources: [
        { _id: 'w', _type: 'workspace', name: 'Forms' },
        {
          _id: 'r',
          _type: 'request',
          parentId: 'w',
          name: 'form',
          method: 'POST',
          url: 'http://localhost/form',
          headers,
          body: { mimeType: mime, params },
        },
      ],
    });
  for (const mime of ['application/x-www-form-urlencoded', 'multipart/form-data']) {
    const w = fromInsomnia(
      source(mime, [
        { name: 'tag', value: 'one' },
        { name: 'tag', value: 'two', disabled: true },
        { name: 'api_key', value: 'PRIVATE' },
      ]),
    );
    const r = w.requests[0];
    expect(r.bodyMode).toBe(mime.startsWith('multipart') ? 'multipart' : 'urlencoded');
    expect(r.form?.map((p) => p.key)).toEqual(['tag', 'tag', 'api_key']);
    expect(r.form?.[1].enabled).toBe(false);
    expect(r.form?.[2].secret).toBe(true);
    expect(r.upload).toBeUndefined();
    expect(() =>
      fromInsomnia(
        source(mime, [
          { name: 'file', value: '/etc/passwd', type: 'file', fileName: '/etc/passwd' },
        ]),
      ),
    ).toThrow();
  }
  expect(() =>
    fromInsomnia(
      source(
        'multipart/form-data',
        [],
        [{ name: 'Content-Type', value: 'multipart/form-data; boundary=old' }],
      ),
    ),
  ).toThrow();
  expect(() =>
    fromInsomnia(
      source('application/x-www-form-urlencoded', [], [{ name: 'Content-Length', value: '999' }]),
    ),
  ).toThrow();
});
it('imports literal Insomnia Basic/Bearer but refuses inheritance/options/templates/conflicts', () => {
  const input = (authentication: any, headers: any[] = [], parent: any = {}) =>
    JSON.stringify({
      resources: [
        { _id: 'w', _type: 'workspace', name: 'Auth', ...parent },
        {
          _id: 'r',
          _type: 'request',
          parentId: 'w',
          method: 'GET',
          url: 'http://localhost',
          headers,
          authentication,
        },
      ],
    });
  expect(
    fromInsomnia(input({ type: 'basic', username: 'user', password: 'fixture' })).requests[0].auth,
  ).toEqual({ kind: 'basic', username: 'user', secret: 'fixture' });
  expect(
    fromInsomnia(input({ type: 'bearer', token: 'fixture', prefix: 'Bearer' })).requests[0].auth
      .kind,
  ).toBe('bearer');
  expect(fromInsomnia(input({ type: 'oauth2', disabled: true })).requests[0].auth.kind).toBe(
    'none',
  );
  expect(fromInsomnia(input({})).requests[0].auth.kind).toBe('none');
  for (const auth of [
    { type: 'oauth2' },
    { type: 'bearer', token: 'x', prefix: '' },
    { type: 'bearer', token: ' x' },
    { type: 'basic', username: '{{u}}' },
    { type: 'basic', username: 'a:b' },
    { type: 'basic', password: 'x', useOriginalContentType: true },
  ])
    expect(() => fromInsomnia(input(auth))).toThrow();
  expect(() =>
    fromInsomnia(
      input({ type: 'bearer', token: 'x' }, [{ name: 'Authorization', value: 'Basic x' }]),
    ),
  ).toThrow('conflicts');
  expect(() =>
    fromInsomnia(input({}, [], { authentication: { type: 'bearer', token: 'x' } })),
  ).toThrow('workspace');
});
it('normalizes plain Insomnia form references and refuses expression tags', () => {
  const input = (value: string) =>
    JSON.stringify({
      resources: [
        {
          _id: 'r',
          _type: 'request',
          method: 'POST',
          url: 'http://localhost',
          body: { mimeType: 'application/x-www-form-urlencoded', params: [{ name: 'tag', value }] },
        },
      ],
    });
  expect(fromInsomnia(input('{{ _.tag }}')).requests[0].form?.[0].value).toBe('{{tag}}');
  expect(() => fromInsomnia(input('{% response %}'))).toThrow('tags');
});

it('refuses Insomnia custom form semantics including disabled rows but accepts presentation metadata', () => {
  const body = {
    mimeType: 'multipart/form-data',
    params: [{ name: 'tag', value: 'one', description: 'note', id: 'fixture-id', multiline: true }],
  };
  const source = (b: unknown) =>
    JSON.stringify({
      type: 'collection.insomnia.rest/5.0',
      name: 'F',
      collection: [{ name: 'R', method: 'POST', url: 'https://example.test', body: b }],
    });
  expect(parseSource(source(body), 'i.json').requests[0].form?.[0].value).toBe('one');
  for (const patch of [
    { contentType: 'image/png' },
    { encoding: 'base64' },
    { fileName: '' },
    { custom: true },
    { description: 3 },
    { id: {} },
    { multiline: 3 },
  ]) {
    for (const disabled of [false, true])
      expect(() =>
        parseSource(
          source({ ...body, params: [{ ...body.params[0], ...patch, disabled }] }),
          'i.json',
        ),
      ).toThrow();
  }
  for (const patch of [{ options: {} }, { fileName: '' }, { text: {} }, { encoding: 'base64' }])
    expect(() => parseSource(source({ ...body, ...patch }), 'i.json')).toThrow();
});
