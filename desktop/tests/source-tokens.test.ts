import { expect, test } from 'vitest';
import { sourceTokens } from '../src/lib/source-tokens';
test('exact bytes including Unicode and literal markup survive token hints', () => {
  const text =
    'from fastapi import FastAPI\n# <script> not markup\n@app.get("/users")\ndef users():\n return {"雪": 42}\n';
  const t = sourceTokens(text, 'users.py');
  expect(t.map((x) => x.text).join('')).toBe(text);
  expect(t.some((x) => x.kind === 'keyword' && x.text === 'from')).toBe(true);
  expect(t.some((x) => x.kind === 'comment')).toBe(true);
  expect(t.some((x) => x.kind === 'string')).toBe(true);
});
test('large/unknown plain fallback and unterminated input', () => {
  for (const [text, name] of [
    ['x'.repeat(65537), 'x.py'],
    ['"unclosed\\', 'x.ts'],
    ['//text', 'x.js'],
    ['/*closed*/ x', 'x.java'],
    ['<h1>x</h1>', 'x.html'],
  ])
    expect(
      sourceTokens(text, name)
        .map((t) => t.text)
        .join(''),
    ).toBe(text);
  expect(sourceTokens('const x', 'x.unknown')).toEqual([{ text: 'const x', kind: 'plain' }]);
});
