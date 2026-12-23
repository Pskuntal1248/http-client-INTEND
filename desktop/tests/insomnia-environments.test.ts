import { it, expect } from 'vitest';
import { parseSource } from '../src/lib/import-batch';
import { portable } from '../src/types';
const env = {
    name: 'Base',
    data: { BASE: 'http://127.0.0.1:4320', count: 1, credential: 'private' },
    confidentialKeys: ['credential'],
    subEnvironments: [{ name: 'Stage', data: { count: 2, flag: true } }],
  },
  doc = {
    type: 'collection.insomnia.rest/5.0',
    name: 'API',
    environments: env,
    collection: [
      {
        name: 'Get',
        method: 'GET',
        url: '{{ _.BASE }}/projects',
        headers: [{ name: 'X-Count', value: '{{ _.count }}' }],
      },
    ],
  };
it('flattens v5 base/sub scalar data and converts only plain references', () => {
  const w = parseSource(JSON.stringify(doc), 'i.json');
  expect(w.environments).toHaveLength(2);
  expect(w.environments[1].values.map((v) => v.value)).toEqual([
    'http://127.0.0.1:4320',
    '2',
    'private',
    'true',
  ]);
  expect(w.requests[0].url).toBe('{{BASE}}/projects');
  expect(w.requests[0].headers[0].value).toBe('{{count}}');
  expect(JSON.stringify(portable(w))).not.toContain('private');
});
it('supports standalone v5 environments and preserves confidentiality after overrides', () => {
  const w = parseSource(
    JSON.stringify({
      type: 'environment.insomnia.rest/5.0',
      ...env,
      subEnvironments: [{ name: 'Stage', data: { credential: 'different' } }],
    }),
    'e.json',
  );
  expect(w.requests).toHaveLength(0);
  expect(w.environments[1].values.find((v) => v.key === 'credential')?.secret).toBe(true);
});
it('refuses expressions, malformed/nested/private/folder data rather than running or silently dropping', () => {
  for (const patch of [
    { data: { nested: { x: 1 } } },
    { data: { x: '{{ _.other }}' } },
    { isPrivate: true },
    { subEnvironments: [{ name: 'Private', meta: { isPrivate: true } }] },
    { subEnvironments: [{ name: 'Nested', subEnvironments: [] }] },
  ])
    expect(() =>
      parseSource(JSON.stringify({ ...doc, environments: { ...env, ...patch } }), 'i.json'),
    ).toThrow();
  for (const url of ['{{ _.nested.value }}', '{% uuid %}', '{{ _.a | upper }}', '{{{BASE}}}'])
    expect(() =>
      parseSource(
        JSON.stringify({ ...doc, collection: [{ name: 'Get', method: 'GET', url }] }),
        'i.json',
      ),
    ).toThrow();
  expect(() =>
    parseSource(
      JSON.stringify({
        ...doc,
        collection: [{ name: 'Folder', environment: { a: 1 }, children: doc.collection }],
      }),
      'i.json',
    ),
  ).toThrow();
});

it('marks inherited values confidential in a sub-environment even without value overrides', () => {
  const w = parseSource(
    JSON.stringify({
      ...doc,
      environments: {
        name: 'Base',
        data: { PUBLIC_LABEL: 'fixture-value', count: 1 },
        subEnvironments: [
          { name: 'Private stage', data: { count: 2 }, confidentialKeys: ['PUBLIC_LABEL'] },
        ],
      },
    }),
    'i.json',
  );
  expect(w.environments[0].values.find((v) => v.key === 'PUBLIC_LABEL')?.secret).toBe(false);
  expect(w.environments[1].values.find((v) => v.key === 'PUBLIC_LABEL')).toMatchObject({
    secret: true,
    value: 'fixture-value',
  });
  expect(
    JSON.stringify(
      portable({
        ...w,
        environments: [w.environments[1]],
        selectedEnvironment: w.environments[1].id,
      }),
    ),
  ).not.toContain('fixture-value');
  expect(w.environments[0].values.find((v) => v.key === 'PUBLIC_LABEL')?.value).toBe(
    'fixture-value',
  );
});
it('applies inherited confidentiality to legacy v4 child metadata without changing base row identity', () => {
  const w = parseSource(
    JSON.stringify({
      resources: [
        { _id: 'w', _type: 'workspace', name: 'W' },
        {
          _id: 'r',
          _type: 'request',
          parentId: 'w',
          name: 'Get',
          method: 'GET',
          url: 'https://example.test',
        },
        {
          _id: 'e',
          _type: 'environment',
          parentId: 'w',
          name: 'Base',
          data: { LABEL: 'private-marker' },
        },
        {
          _id: 's',
          _type: 'environment',
          parentId: 'e',
          name: 'Stage',
          data: {},
          confidentialKeys: ['LABEL'],
        },
      ],
    }),
    'i.json',
  );
  expect(w.environments[1].values[0]).toMatchObject({ secret: true, value: 'private-marker' });
  expect(w.environments[0].values[0].secret).toBe(false);
  expect(w.environments[1].values[0]).not.toBe(w.environments[0].values[0]);
});
