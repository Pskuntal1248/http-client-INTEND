import { it, expect } from 'vitest';
import { responseCapture } from '../src/lib/response-actions';
it('drafts primitive pointer metadata only,not value', () => {
  expect(responseCapture('{"a/b":{"~":"private-value"}}', '/a~1b/~0', 'captured')).toEqual({
    key: 'captured',
    value: '/a~1b/~0',
    enabled: true,
    secret: true,
  });
  expect(responseCapture('{"number":9007199254740993}', '/number', 'n').value).toBe('/number');
  expect(responseCapture('{"bool":false}', '/bool', 'flag').secret).toBe(true);
  for (const [body, pointer, key] of [
    ['{}', '/missing', 'x'],
    ['{"a":null}', '/a', 'x'],
    ['{"a":{}}', '/a', 'x'],
    ['{"a":[]}', '/a', 'x'],
    ['{}', '/constructor', 'x'],
    ['{"a":1}', '/a', 'bad key'],
    ['{"a":1}', 'body', 'x'],
    ['{"a":1}', '/a~x', 'x'],
  ])
    expect(() => responseCapture(body, pointer, key)).toThrow();
});
