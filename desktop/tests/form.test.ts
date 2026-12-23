import { test, expect } from 'vitest';
import { blankRequest, emptyWorkspace, parseWorkspace, portable } from '../src/types';
import { curlSnippet } from '../src/lib/snippets';
test('form shape and portable exclusions', () => {
  const r = blankRequest();
  r.bodyMode = 'urlencoded';
  r.form = [
    { key: 'name', value: 'private-body', secret: false, enabled: true },
    { key: 'password', value: 'private-secret', secret: true, enabled: true },
  ];
  const w = { ...emptyWorkspace, requests: [r] };
  expect(parseWorkspace(JSON.stringify(w)).requests[0].form?.length).toBe(2);
  expect(JSON.stringify(portable(w))).not.toContain('private-');
  expect(curlSnippet(r)).toContain('REENTER_REVIEWED_ENCODED_FORM');
  expect(curlSnippet(r)).not.toContain('private-');
  r.form[0].enabled = 'yes' as never;
  expect(() => parseWorkspace(JSON.stringify(w))).toThrow();
});
