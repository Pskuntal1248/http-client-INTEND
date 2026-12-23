import { it, expect } from 'vitest';
import { parseSource, batchSources } from '../src/lib/import-batch';
import { localObject } from '../src/lib/openapi-local';
import { portable } from '../src/types';
const spec = {
  openapi: '3.0.3',
  info: { title: 'Refs' },
  servers: [{ url: 'http://127.0.0.1:4320' }],
  paths: { '/projects': { $ref: '#/components/pathItems/Read' } },
  components: {
    pathItems: {
      Read: {
        get: { parameters: [{ $ref: '#/components/parameters/Name' }] },
        post: { requestBody: { $ref: '#/components/requestBodies/Create' } },
      },
    },
    parameters: {
      Name: { in: 'query', name: 'name', schema: { $ref: '#/components/schemas/Name' } },
    },
    schemas: { Name: { type: 'string', default: '東京 ✓' } },
    requestBodies: {
      Create: {
        content: {
          'application/json': { examples: { first: { $ref: '#/components/examples/Body' } } },
        },
      },
    },
    examples: { Body: { value: { name: 'Restored' } } },
  },
};
it('restores selected path/parameter/schema/body/example local chains', () => {
  const w = parseSource(JSON.stringify(spec), 'a.json');
  expect(w.requests).toHaveLength(2);
  expect(w.requests[0].params[0].value).toBe('東京 ✓');
  expect(JSON.parse(w.requests[1].body)).toEqual({ name: 'Restored' });
});
it('rejects external, missing, cyclic, malformed, primitive and sibling references', () => {
  for (const ref of [
    'https://example.invalid/schema',
    '#/missing',
    '#/bad~2key',
    '#/primitive',
    '#/cycle',
  ])
    expect(() =>
      localObject({ primitive: 4, cycle: { $ref: '#/cycle' } }, { $ref: ref }),
    ).toThrow();
  expect(() => localObject({ x: {} }, { $ref: '#/x', schema: {} })).toThrow('siblings');
  expect(localObject({ 'a/b': { '~name': { value: 3 } } }, { $ref: '#/a~1b/~0name' }).value).toBe(
    3,
  );
});
it('restores standalone environments without requests and blanks secrets for persistence', () => {
  const w = batchSources([
    {
      name: 'e.json',
      text: JSON.stringify({
        _postman_variable_scope: 'environment',
        name: 'Stage',
        values: [
          { key: 'BASE_URL', value: 'https://example.invalid' },
          { key: 'TOKEN', value: 'private' },
          { key: 'OFF', value: 4, enabled: false },
        ],
      }),
    },
  ]).workspace;
  expect(w.requests).toHaveLength(0);
  expect(w.environments[0].values[2].enabled).toBe(false);
  expect(portable(w).environments[0].values[1].value).toBe('');
});
it('rejects invalid environment rows atomically', () => {
  for (const values of [
    [{ key: 'x', value: {} }],
    [
      { key: 'x', value: 1 },
      { key: 'x', value: 2 },
    ],
    [{ key: 'x', enabled: 'no' }],
  ])
    expect(() =>
      parseSource(JSON.stringify({ _postman_variable_scope: 'environment', values }), 'x.json'),
    ).toThrow();
});
