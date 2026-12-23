import { it, expect } from 'vitest';
import { parseSource } from '../src/lib/import-batch';
const legacy = () => ({
  _type: 'export',
  __export_format: 4,
  resources: [
    { _id: 'w', _type: 'workspace', name: 'API' },
    {
      _id: 'base',
      parentId: 'w',
      _type: 'environment',
      name: 'Base',
      data: { BASE: 'http://127.0.0.1:4320', count: 1, credential: 'private' },
    },
    { _id: 'stage', parentId: 'base', _type: 'environment', name: 'Stage', data: { count: 2 } },
    { _id: 'f', parentId: 'w', _type: 'request_group', name: 'Nested' },
    {
      _id: 'r',
      parentId: 'f',
      _type: 'request',
      name: 'Get',
      method: 'GET',
      url: '{{ _.BASE }}/projects',
    },
  ],
});
it('reconstructs v4 graph and binds each request to its own base', () => {
  const d = legacy();
  d.resources.push(
    { _id: 'w2', _type: 'workspace', name: 'Other' } as never,
    {
      _id: 'b2',
      _type: 'environment',
      parentId: 'w2',
      name: 'Other base',
      data: { BASE: 'https://example.invalid' },
    } as never,
    {
      _id: 'r2',
      _type: 'request',
      parentId: 'w2',
      name: 'Other request',
      method: 'GET',
      url: '{{ _.BASE }}/other',
    } as never,
  );
  const w = parseSource(JSON.stringify(d), 'v4.json');
  expect(w.environments).toHaveLength(3);
  expect(w.requests[0].environmentId).toBe(w.environments[0].id);
  expect(w.requests[1].environmentId).toBe(w.environments[2].id);
  expect(w.requests[0].url).toBe('{{BASE}}/projects');
  expect(w.environments[1].values.find((v) => v.key === 'count')?.value).toBe('2');
});
it('never lends another workspace environment to a request', () => {
  const d = legacy();
  d.resources.push(
    { _id: 'w2', _type: 'workspace', name: 'Other' } as never,
    {
      _id: 'r2',
      _type: 'request',
      parentId: 'w2',
      name: 'Other request',
      method: 'GET',
      url: 'http://localhost/',
    } as never,
  );
  const w = parseSource(JSON.stringify(d), 'v4.json');
  expect(w.environments.find((e) => e.id === w.requests[1].environmentId)?.values).toHaveLength(0);
});
it('refuses private/orphan/nested/duplicate/ambiguous or nonscalar environments atomically', () => {
  for (const mutate of [
    (d: any) => (d.resources[1].isPrivate = true),
    (d: any) => (d.resources[1].data = { nested: { x: 1 } }),
    (d: any) => (d.resources[2].parentId = 'missing'),
    (d: any) => d.resources.push({ ...d.resources[2], _id: 'deep', parentId: 'stage' }),
    (d: any) => d.resources.push({ ...d.resources[1] }),
    (d: any) => d.resources.push({ ...d.resources[1], _id: 'second' }),
  ]) {
    const d = legacy();
    mutate(d);
    expect(() => parseSource(JSON.stringify(d), 'v4.json')).toThrow();
  }
});
it('accepts environment-only legacy exports', () => {
  const d = legacy();
  d.resources = d.resources.slice(0, 3);
  expect(parseSource(JSON.stringify(d), 'v4.json').requests).toHaveLength(0);
});
it('refuses dangling request parents and folder environments when binding legacy environments', () => {
  for (const mutate of [
    (d: any) => (d.resources[4].parentId = 'missing'),
    (d: any) => (d.resources[3].environment = { count: 9 }),
  ]) {
    const d = legacy();
    mutate(d);
    expect(() => parseSource(JSON.stringify(d), 'v4.json')).toThrow();
  }
});
