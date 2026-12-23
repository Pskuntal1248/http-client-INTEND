import { it, expect } from 'vitest';
import { runnerBudget } from '../src/lib/workflows';
it('bounds deliberately repeateddata sends', () => {
  expect(runnerBudget(5, 5, 20, 10000)).toBe(500);
  expect(runnerBudget(1, 1, 1, 0)).toBe(1);
  for (const args of [
    [1, 1, 0, 0],
    [1, 1, 21, 0],
    [1, 1, 1, -1],
    [1, 1, 1, 10001],
    [1, 1, 1.5, 0],
    [10, 10, 6, 0],
    [0, 1, 1, 0],
  ])
    expect(() => runnerBudget(...(args as [number, number, number, number]))).toThrow();
});
