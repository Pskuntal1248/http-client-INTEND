import { it, expect } from 'vitest';
import { curlSnippet } from '../src/lib/snippets';
import { blankRequest, pair } from '../src/types';
it('cURL snippet never includes dedicated secrets/body/query or executable interpolation', () => {
  const r = blankRequest();
  r.url = 'https://example.com/thing?token=PRIVATE';
  r.body = 'PRIVATE';
  r.auth = { kind: 'bearer', username: '', secret: 'PRIVATE' };
  r.headers = [
    { ...pair(), key: 'X-Test', value: "it's $(danger)" },
    { ...pair(), key: 'Authorization', value: 'PRIVATE' },
  ];
  const result = curlSnippet(r);
  expect(result).not.toContain('PRIVATE');
  expect(result).toContain('REENTER_SECRET');
  expect(result).toContain("X-Test: it'\\''s $(danger)");
});
