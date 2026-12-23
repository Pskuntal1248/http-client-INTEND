import { it, expect } from 'vitest';
import { runnerCondition, runnerReport, RunnerRow } from '../src/lib/workflows';
import type { Run } from '../src/types';
it('previous-result conditions no scripts or absent-result pass', () => {
  const r = { state: 'complete', status: 200, tests: [] } as unknown as Run;
  expect(runnerCondition('always', null)).toBe(true);
  expect(runnerCondition('previous-passed', null)).toBe(false);
  expect(runnerCondition('previous-failed', null)).toBe(false);
  expect(runnerCondition('previous-passed', r)).toBe(true);
  expect(runnerCondition('previous-failed', { ...r, status: 500 })).toBe(true);
  expect(runnerCondition('previous-passed', { ...r, tests: [{ passed: false }] } as Run)).toBe(
    false,
  );
  expect(() => runnerCondition('script' as never, r)).toThrow();
  const skipped = { state: 'skipped', status: 0, passed: 0, total: 0 } as RunnerRow;
  expect(runnerReport([skipped], true, false).summary).toEqual({
    completed: 0,
    skipped: 1,
    failed: 0,
  });
});
