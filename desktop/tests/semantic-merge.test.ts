import { it, expect } from 'vitest';
import { semanticMerge } from '../src/lib/semantic-merge';
const merge = (b: unknown, o: unknown, t: unknown, c = {}) =>
  semanticMerge(JSON.stringify(b), JSON.stringify(o), JSON.stringify(t), c);
it('merges independent fields and request/environment IDs without input mutation', () => {
  const b = {
    requests: [
      { id: 'a', name: 'A', url: 'u' },
      { id: 'b', name: 'B' },
    ],
    environments: [{ id: 'local', name: 'Local' }],
  };
  const o = structuredClone(b),
    t = structuredClone(b);
  o.requests[0].name = 'O';
  t.requests[0].url = 'T';
  o.requests.push({ id: 'c', name: 'C' });
  t.environments[0].name = 'Theirs';
  const r = merge(b, o, t);
  expect(r.conflicts).toEqual([]);
  expect(JSON.parse(r.draft).requests[0]).toEqual({ id: 'a', name: 'O', url: 'T' });
  expect(JSON.parse(r.draft).requests[2].id).toBe('c');
  expect(b.requests[0].name).toBe('A');
});
it('overlap,delete/edit and same-ID additions require explicit choices', () => {
  let r = merge({ x: 1 }, { x: 2 }, { x: 3 });
  expect(r.conflicts[0].path).toBe('/x');
  expect(JSON.parse(merge({ x: 1 }, { x: 2 }, { x: 3 }, { '/x': 'theirs' }).draft).x).toBe(3);
  r = merge(
    { requests: [{ id: 'a', name: 'A' }] },
    { requests: [] },
    { requests: [{ id: 'a', name: 'T' }] },
  );
  expect(r.conflicts[0].oursMissing).toBe(true);
  expect(
    JSON.parse(
      merge(
        { requests: [{ id: 'a', name: 'A' }] },
        { requests: [] },
        { requests: [{ id: 'a', name: 'T' }] },
        { '/requests/@id=a': 'ours' },
      ).draft,
    ).requests,
  ).toEqual([]);
  expect(
    merge(
      { requests: [] },
      { requests: [{ id: 'a', name: 'O' }] },
      { requests: [{ id: 'a', name: 'T' }] },
    ).conflicts.length,
  ).toBe(1);
});
it('array order and ambiguous identities are never silently reconciled', () => {
  expect(merge({ headers: [1] }, { headers: [2] }, { headers: [3] }).conflicts[0].reason).toContain(
    'Ordered array',
  );
  expect(
    merge(
      { requests: [{ id: 'a' }, { id: 'b' }] },
      { requests: [{ id: 'b' }, { id: 'a' }] },
      { requests: [{ id: 'a', name: 'T' }, { id: 'b' }] },
    ).conflicts[0].reason,
  ).toContain('order');
  expect(
    merge({ requests: [] }, { requests: [{ id: 'x' }, { id: 'x' }] }, { requests: [{ id: 't' }] })
      .conflicts[0].reason,
  ).toContain('duplicate');
});
it('null differs from missing and key order is irrelevant', () => {
  expect(merge({ x: null }, {}, { x: 1 }).conflicts[0].oursMissing).toBe(true);
  expect(
    merge({ x: { a: 1, b: 2 } }, { x: { b: 2, a: 1 } }, { x: { a: 2, b: 2 } }).conflicts,
  ).toEqual([]);
  expect(() => semanticMerge('{"__proto__":{}}', '{}', '{}')).toThrow('Unsafe');
  expect(() => semanticMerge('bad', '{}', '{}')).toThrow();
});

it('bounds input depth before equality recursion', () => {
  let a: unknown = {};
  for (let i = 0; i < 40; i++) a = { nested: a };
  expect(() => merge(a, a, a)).toThrow('depth32');
});
