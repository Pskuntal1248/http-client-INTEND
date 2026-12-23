import { test, expect } from 'vitest';
import { fieldReview } from '../src/components/ImportFieldReview';
import { blankRequest, emptyWorkspace } from '../src/types';
test('full before after,removed optional values and oversize refusal', () => {
  const before = { ...blankRequest('API'), id: 'stable', body: 'old', jsonComments: true },
    after = { ...blankRequest('API'), id: 'incoming', body: 'new' };
  const w = { ...emptyWorkspace, requests: [before] },
    incoming = { ...emptyWorkspace, requests: [after] };
  const audit = fieldReview(w, incoming, new Set());
  expect(audit.rows.find((r) => r.field === 'body')).toMatchObject({
    before: '"old"',
    after: '"new"',
  });
  expect(audit.rows.find((r) => r.field === 'jsonComments')?.after).toBe('[field absent]');
  after.body = 'x'.repeat(262145);
  expect(() => fieldReview(w, incoming, new Set())).toThrow('Split the import');
});
