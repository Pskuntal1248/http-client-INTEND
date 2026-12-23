import { it, expect } from 'vitest';
import { benchmarkOutcomes } from '../src/lib/benchmark-outcomes';
const sample = { state: 'complete', status: 200, assertions: 2, passedAssertions: 2 };
const report = (samples: unknown[]) =>
  JSON.stringify({ kind: 'bounded-concurrent-benchmark-v1', samples });
it('uses explicit independent denominators without adding overlapping failures', () => {
  const r = benchmarkOutcomes(
    report([
      sample,
      { ...sample, status: 503, passedAssertions: 1 },
      { ...sample, state: 'error', status: 0, passedAssertions: 0 },
    ]),
  );
  expect(r.transportFailure).toEqual({ count: 1, denominator: 3, percent: (1 / 3) * 100 });
  expect(r.httpErrorAmongCompleted).toEqual({ count: 1, denominator: 2, percent: 50 });
  expect(r.assertionFailedSamples.count).toBe(2);
  expect(r.assertionFailures).toEqual({ count: 3, denominator: 6, percent: 50 });
});
it('empty or no completed populations are n/a and bad edited reports refused', () => {
  expect(benchmarkOutcomes(report([])).transportFailure.percent).toBe(null);
  expect(
    benchmarkOutcomes(report([{ ...sample, state: 'cancelled' }])).httpErrorAmongCompleted.percent,
  ).toBe(null);
  expect(() => benchmarkOutcomes(report([{ ...sample, passedAssertions: 3 }]))).toThrow();
  expect(() => benchmarkOutcomes('{}')).toThrow();
});
