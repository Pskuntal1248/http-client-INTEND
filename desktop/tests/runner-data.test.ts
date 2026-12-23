import { it, expect } from 'vitest';
import { runnerData, dataEnvironment, runnerHtml } from '../src/lib/runner-data';
it('parses CSV quoted commas,escaped quotes,newlines and CRLF', () => {
  expect(runnerData('name,note\r\n"A,B","say ""yes"""\r\nC,"two\nlines"', 'csv')).toEqual([
    { name: 'A,B', note: 'say "yes"' },
    { name: 'C', note: 'two\nlines' },
  ]);
});
it('rejects malformed CSV and oversized/complex/prototype data', () => {
  for (const text of ['x,x\n1,2', 'x,y\n1', 'x\n"oops', 'x\n"yes"bad'])
    expect(() => runnerData(text, 'csv')).toThrow();
  for (const text of [
    '[]',
    '[{"x":{}}]',
    '[{"__proto__":"x"}]',
    JSON.stringify(Array.from({ length: 101 }, () => ({ a: 1 }))),
  ])
    expect(() => runnerData(text, 'json')).toThrow();
});
it('uses per-run row values without changing base environment', () => {
  const base = {
    id: 'a',
    name: 'a',
    values: [{ key: 'x', value: 'before', enabled: true, secret: false }],
  };
  expect(dataEnvironment(base, { x: 'after' }).values[0]).toEqual({
    key: 'x',
    value: 'after',
    enabled: true,
    secret: false,
  });
  expect(base.values[0].value).toBe('before');
});
it('escapes report content and never embeds script', () => {
  const h = runnerHtml({ name: '</pre><script>alert(1)</script>' });
  expect(h).not.toContain('<script>');
  expect(h).toContain('&lt;script&gt;');
});
