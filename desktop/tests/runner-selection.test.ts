import { describe, it, expect } from 'vitest';
import { blankRequest, emptyWorkspace } from '../src/types';
import { runnerSelection } from '../src/lib/workflows';
describe('crossfolder selection', () => {
  it('retains explicitorder,crossfolder,pins without modifyingworkspace', () => {
    const a = { ...blankRequest('A'), id: 'a' },
      b = { ...blankRequest('B'), id: 'b', environmentId: 'local' },
      w = { ...emptyWorkspace, requests: [a, b] };
    expect(runnerSelection(w, ['b', 'a'])).toEqual([b, a]);
    expect(w.requests).toEqual([a, b]);
  });
  it('refuses missing/duplicate/nonrequest/empty/overflow', () => {
    const a = { ...blankRequest('A'), id: 'a' },
      w = { ...emptyWorkspace, requests: [a] };
    for (const ids of [
      [],
      ['a', 'a'],
      ['missing'],
      Array.from({ length: 101 }, (_, i) => String(i)),
    ])
      expect(() => runnerSelection(w, ids)).toThrow();
    expect(() =>
      runnerSelection({ ...w, requests: [{ ...a, protocol: 'websocket' }] }, ['a']),
    ).toThrow();
  });
});
