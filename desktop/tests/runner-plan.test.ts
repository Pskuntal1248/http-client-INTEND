import { it, expect } from 'vitest';
import { validateRunnerPlan } from '../src/lib/workflows';
import { blankRequest, emptyWorkspace } from '../src/types';
it('validates live IDs/settings and refuses stale/extra/unbounded plan', () => {
  const r = blankRequest(),
    w = { ...emptyWorkspace, requests: [r] },
    p = {
      version: 1,
      steps: [{ requestId: r.id, condition: 'previous-failed' }],
      repeats: 2,
      delayMs: 100,
      stopOnFailure: false,
    };
  expect(validateRunnerPlan(p, w)).toEqual(p);
  expect(() => validateRunnerPlan(p, emptyWorkspace)).toThrow();
  expect(() => validateRunnerPlan({ ...p, body: 'private' }, w)).toThrow();
  expect(() => validateRunnerPlan({ ...p, repeats: 21 }, w)).toThrow();
  expect(() => validateRunnerPlan({ ...p, steps: [...p.steps, ...p.steps] }, w)).toThrow();
});
