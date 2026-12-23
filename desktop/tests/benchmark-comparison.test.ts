import { it, expect } from 'vitest';
import {
  compareBenchmarks,
  compareBenchmarkThresholds,
  MeasuredBenchmark,
} from '../src/lib/benchmark-comparison';
const r: MeasuredBenchmark = {
  kind: 'bounded-concurrent-benchmark-v1',
  measurementId: 'one',
  configurationFingerprint: 'same',
  requested: 8,
  completedSamples: 8,
  completedTransports: 8,
  concurrency: 4,
  state: 'complete',
  cancelled: false,
  p50Ms: 10,
  p90Ms: 20,
  p95Ms: 20,
  p99Ms: 20,
  completedTransportsPerSecond: 2,
  bytesPerSecond: 100,
  httpErrorStatuses: 0,
  transportFailures: 0,
  assertionFailures: 0,
};
it('compares pinned actual metrics and preserves null zero ratios', () => {
  const c = compareBenchmarks(
    r,
    { ...r, measurementId: 'two', p50Ms: 15, httpErrorStatuses: 1 },
    'base',
    'new',
  );
  expect(c.changes.find((x) => x.metric === 'p50Ms')?.percent).toBe(50);
  expect(c.changes.find((x) => x.metric === 'httpErrorStatuses')?.percent).toBe(null);
  expect(c.notice).toContain('not verified deployments');
});
it('refuses mismatched config/count/concurrency and incomplete records', () => {
  for (const changes of [
    { configurationFingerprint: 'different' },
    { requested: 10 },
    { concurrency: 1 },
    { state: 'cancelled' },
    { cancelled: true },
  ])
    expect(() =>
      compareBenchmarks(r, { ...r, measurementId: 'two', ...changes }, 'base', 'new'),
    ).toThrow();
  expect(() => compareBenchmarks(r, r, '', 'new')).toThrow();
  expect(() => compareBenchmarks(r, r, 'base', 'new')).toThrow();
});

it('rate-shaped comparison requires matching rate/time and reports dropped slots', () => {
  const a = {
    ...r,
    kind: 'bounded-rate-shaped-benchmark-v1',
    targetRps: 10,
    maxDurationSeconds: 10,
    completedSamples: 6,
    droppedSlots: 2,
  };
  const b = { ...a, measurementId: 'new', completedSamples: 5, droppedSlots: 3 };
  expect(
    compareBenchmarks(a, b, 'old', 'new').changes.find((c) => c.metric === 'droppedSlots')?.delta,
  ).toBe(1);
  expect(() => compareBenchmarks(a, { ...b, targetRps: 20 }, 'old', 'new')).toThrow();
  expect(() => compareBenchmarks(a, { ...b, maxDurationSeconds: 20 }, 'old', 'new')).toThrow();
});
it('rejects warmup mismatch or failed warmup', () => {
  const a = {
    ...r,
    measurementId: 'warm-a',
    warmupRequested: 2,
    warmupCompleted: 2,
    warmupFailures: 0,
  };
  const b = { ...a, measurementId: 'warm-b', warmupRequested: 1, warmupCompleted: 1 };
  expect(() => compareBenchmarks(a, b, 'a', 'b')).toThrow();
  expect(() =>
    compareBenchmarks(a, { ...a, measurementId: 'warm-b', warmupFailures: 1 }, 'a', 'b'),
  ).toThrow();
  expect(() => compareBenchmarks(a, { ...a, measurementId: 'warm-b' }, 'a', 'b')).not.toThrow();
});
it('descriptive thresholds retain exact limits and zero/missing incomparability', () => {
  const limits = { p95IncreasePercent: 10, transportFailureIncrease: 0, httpErrorIncrease: 0 };
  expect(
    compareBenchmarkThresholds(r, { ...r, measurementId: 'two', p95Ms: 22 }, 'a', 'b', limits)
      .state,
  ).toBe('within-observed-limits');
  const exceeded = compareBenchmarkThresholds(
    r,
    { ...r, measurementId: 'two', p95Ms: 23, httpErrorStatuses: 1 },
    'a',
    'b',
    limits,
  );
  expect(exceeded.state).toBe('observed-limit-exceeded');
  expect(exceeded.thresholds).toEqual(limits);
  expect(exceeded.notice).toContain('not a statistically proven');
  expect(
    compareBenchmarkThresholds({ ...r, p95Ms: 0 }, { ...r, measurementId: 'two' }, 'a', 'b', limits)
      .state,
  ).toBe('incomplete-observation');
  for (const v of [-1, NaN, Infinity, 100001])
    expect(() =>
      compareBenchmarkThresholds(r, { ...r, measurementId: 'two' }, 'a', 'b', {
        ...limits,
        p95IncreasePercent: v,
      }),
    ).toThrow();
  expect(() =>
    compareBenchmarkThresholds(r, { ...r, measurementId: 'two' }, 'a', 'b', {
      ...limits,
      httpErrorIncrease: 0.5,
    }),
  ).toThrow();
  expect(() =>
    compareBenchmarkThresholds(
      r,
      { ...r, measurementId: 'two', configurationFingerprint: 'different' },
      'a',
      'b',
      limits,
    ),
  ).toThrow();
});
it('status population deltas qualify changed counts missing and empty groups', () => {
  const populated = { count: 2, p50Ms: 10, p90Ms: 20, p95Ms: 20, p99Ms: 20 },
    empty = { count: 0 },
    a = {
      ...r,
      latencyByStatus: {
        http2xx3xx: populated,
        http4xx5xx: empty,
        otherCompletedStatus: empty,
        note: 'fixture',
      },
    },
    b = {
      ...a,
      measurementId: 'pop-two',
      latencyByStatus: {
        ...a.latencyByStatus,
        http2xx3xx: { ...populated, count: 3, p95Ms: 30 },
        http4xx5xx: { count: 1, p95Ms: 2 },
      },
    };
  const comparison = compareBenchmarks(a, b, 'a', 'b').statusPopulations;
  expect(comparison.rows[0].metrics.find((x) => x.metric === 'p95Ms')?.delta).toBe(10);
  expect(comparison.rows[0].afterCount).toBe(3);
  expect(comparison.rows[1].state).toBe('empty-population');
  expect(comparison.rows[1].metrics.find((x) => x.metric === 'p95Ms')?.delta).toBe(null);
  expect(
    compareBenchmarks(r, { ...r, measurementId: 'new' }, 'a', 'b').statusPopulations.rows.every(
      (x) => x.state === 'not-comparable',
    ),
  ).toBe(true);
  expect(comparison.notice).toContain('Counts/status mix can change');
  const zero = {
    ...a,
    latencyByStatus: { ...a.latencyByStatus, http2xx3xx: { count: 1, p95Ms: 0 } },
  };
  expect(
    compareBenchmarks(zero, b, 'a', 'b').statusPopulations.rows[0].metrics.find(
      (x) => x.metric === 'p95Ms',
    )?.percent,
  ).toBe(null);
});
