import { it, expect } from 'vitest';
import { responseAssertion } from '../src/lib/response-actions';
it('drafts exact pointer values safely and supports exists', () => {
  expect(responseAssertion('{"a/b":{"~":["雪"]}}', '/a~1b/~0/0', 'equals')).toEqual({
    target: '/a~1b/~0/0',
    operator: 'equals',
    expected: '雪',
  });
  expect(responseAssertion('{"n":null}', '/n', 'equals').expected).toBe('null');
  expect(responseAssertion('raw', 'body', 'exists').expected).toBe('');
  expect(() => responseAssertion('{}', '/constructor', 'equals')).toThrow();
  expect(() => responseAssertion('{}', '/a~x', 'equals')).toThrow();
  expect(() => responseAssertion('x'.repeat(65537), 'body', 'equals')).toThrow();
  expect(() => responseAssertion('{"n":{"x":1}}', '/n', 'contains')).toThrow();
});
import { responseSchema, reviewedResponseAssertion } from '../src/lib/response-actions';
it('observed schema omits literals and inferred contract constraints', () => {
  const a = responseSchema(
    '{"privateName":"do-not-copy","n":9007199254740993,"items":[1,"x"],"empty":[],"null":null,"__proto__":true}',
    'body',
  );
  expect(a.operator).toBe('schema');
  const s = JSON.parse(a.expected);
  expect(s.properties.n).toEqual({ type: 'number' });
  expect(s.properties.items.items.anyOf).toEqual([{ type: 'number' }, { type: 'string' }]);
  expect(s.properties.empty).toEqual({ type: 'array' });
  expect(Object.hasOwn(s.properties, '__proto__')).toBe(true);
  expect(s.required).toBeUndefined();
  expect(s.additionalProperties).toBeUndefined();
  expect(a.expected).not.toContain('do-not-copy');
  expect(JSON.parse(responseSchema('{"a":[true]}', '/a').expected)).toEqual({
    type: 'array',
    items: { type: 'boolean' },
  });
  expect(reviewedResponseAssertion(JSON.stringify(a))).toEqual(a);
  expect(() => responseSchema('{"a":1}', '/missing')).toThrow();
  expect(() => responseSchema(JSON.stringify(Array(1001).fill(1)), 'body')).toThrow();
  expect(() =>
    reviewedResponseAssertion('{"target":"body","operator":"schema","expected":"[]"}'),
  ).toThrow();
});
