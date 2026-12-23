export type StatusLatency = {
  count: number;
  p50Ms?: number;
  p90Ms?: number;
  p95Ms?: number;
  p99Ms?: number;
  minMs?: number;
  maxMs?: number;
};
export type MeasuredBenchmark = {
  latencyByStatus?: {
    http2xx3xx: StatusLatency;
    http4xx5xx: StatusLatency;
    otherCompletedStatus: StatusLatency;
    note: string;
  };
  kind: string;
  measurementId: string;
  configurationFingerprint: string;
  requested: number;
  completedSamples: number;
  completedTransports: number;
  concurrency: number;
  state: string;
  cancelled: boolean;
  warmupRequested?: number;
  warmupCompleted?: number;
  warmupFailures?: number;
  targetRps?: number;
  maxDurationSeconds?: number;
  droppedSlots?: number;
  p50Ms?: number;
  p90Ms?: number;
  p95Ms?: number;
  p99Ms?: number;
  completedTransportsPerSecond: number;
  bytesPerSecond: number;
  httpErrorStatuses: number;
  transportFailures: number;
  assertionFailures: number;
};
export function compareBenchmarks(
  before: MeasuredBenchmark,
  after: MeasuredBenchmark,
  beforeBuild: string,
  afterBuild: string,
) {
  if (
    !beforeBuild.trim() ||
    !afterBuild.trim() ||
    beforeBuild.length > 100 ||
    afterBuild.length > 100
  )
    throw Error('Name both builds (1..100 characters).');
  for (const r of [before, after])
    if (
      ![
        'bounded-sequential-benchmark-v1',
        'bounded-concurrent-benchmark-v1',
        'bounded-rate-shaped-benchmark-v1',
      ].includes(r.kind) ||
      r.state !== 'complete' ||
      r.cancelled ||
      r.completedSamples + (r.droppedSlots || 0) !== r.requested ||
      !r.configurationFingerprint ||
      (r.warmupRequested || 0) !== (r.warmupCompleted || 0) ||
      (r.warmupFailures || 0) > 0
    )
      throw Error('Use two completed measured benchmark results.');
  if (!before.measurementId || !after.measurementId || before.measurementId === after.measurementId)
    throw Error('Run a new measurement after pinning the baseline.');
  if (
    before.kind !== after.kind ||
    (before.warmupRequested || 0) !== (after.warmupRequested || 0) ||
    before.targetRps !== after.targetRps ||
    before.maxDurationSeconds !== after.maxDurationSeconds ||
    before.configurationFingerprint !== after.configurationFingerprint ||
    before.requested !== after.requested ||
    before.concurrency !== after.concurrency
  )
    throw Error(
      'Request, resolved configuration, credentials, count or concurrency differ. Run matching settings in this session.',
    );
  const metrics = [
    'p50Ms',
    'p90Ms',
    'p95Ms',
    'p99Ms',
    'completedTransportsPerSecond',
    'bytesPerSecond',
    'httpErrorStatuses',
    'transportFailures',
    'assertionFailures',
    'droppedSlots',
  ] as const;
  return {
    kind: 'measured-benchmark-comparison-v1',
    beforeBuild,
    afterBuild,
    samples: before.requested,
    concurrency: before.concurrency,
    statusPopulations: compareStatusPopulations(before, after),
    changes: metrics.map((metric) => {
      const a = before[metric],
        b = after[metric];
      return {
        metric,
        before: a ?? null,
        after: b ?? null,
        delta: typeof a === 'number' && typeof b === 'number' ? b - a : null,
        percent:
          typeof a === 'number' && typeof b === 'number' && a !== 0
            ? ((b - a) / Math.abs(a)) * 100
            : null,
      };
    }),
    notice:
      'Build labels are user supplied, not verified deployments. Matching session configuration is not proof of identical server state, network, dynamic values, client cache or hardware. Small-sample percentiles are observations, not a statistically proven regression. No automatic pass/fail threshold or traffic.',
  };
}
export function compareStatusPopulations(before: MeasuredBenchmark, after: MeasuredBenchmark) {
  const rows = (['http2xx3xx', 'http4xx5xx', 'otherCompletedStatus'] as const).map((group) => {
    const a = before.latencyByStatus?.[group],
      b = after.latencyByStatus?.[group];
    const valid = (x: StatusLatency | undefined) =>
      !!x &&
      Number.isInteger(x.count) &&
      x.count >= 0 &&
      x.count <= 1000 &&
      (['p50Ms', 'p90Ms', 'p95Ms', 'p99Ms'] as const).every(
        (k) => x[k] === undefined || (Number.isFinite(x[k]) && x[k]! >= 0),
      );
    const av = valid(a),
      bv = valid(b);
    return {
      group,
      beforeCount: av ? a!.count : null,
      afterCount: bv ? b!.count : null,
      state:
        !av || !bv
          ? 'not-comparable'
          : a!.count === 0 || b!.count === 0
            ? 'empty-population'
            : 'observed-populations',
      metrics: (['p50Ms', 'p90Ms', 'p95Ms', 'p99Ms'] as const).map((metric) => {
        const x = av && a!.count > 0 ? a![metric] : undefined,
          y = bv && b!.count > 0 ? b![metric] : undefined;
        return {
          metric,
          before: x ?? null,
          after: y ?? null,
          delta: x !== undefined && y !== undefined ? y - x : null,
          percent:
            x !== undefined && y !== undefined && x !== 0 ? ((y - x) / Math.abs(x)) * 100 : null,
        };
      }),
    };
  });
  return {
    rows,
    notice:
      'Status-only observed populations,not business success. Counts/status mix can change across builds and bias aggregate or within-group observations. Missing/invalid/empty groups have no latency comparison;zero baseline has no percent. No statistical comparability,production or deployment verdict. Aggregate descriptive thresholds are unchanged and do not use these groups.',
  };
}
export type ObservationThresholds = {
  p95IncreasePercent: number;
  transportFailureIncrease: number;
  httpErrorIncrease: number;
};
export function compareBenchmarkThresholds(
  before: MeasuredBenchmark,
  after: MeasuredBenchmark,
  beforeBuild: string,
  afterBuild: string,
  limits: ObservationThresholds,
) {
  const comparison = compareBenchmarks(before, after, beforeBuild, afterBuild);
  for (const key of [
    'p95IncreasePercent',
    'transportFailureIncrease',
    'httpErrorIncrease',
  ] as const) {
    const v = limits[key];
    if (
      !Number.isFinite(v) ||
      v < 0 ||
      v > 100000 ||
      (key !== 'p95IncreasePercent' && !Number.isInteger(v))
    )
      throw Error(
        'Thresholds need finite nonnegative bounds0..100000;error-count limits are integers.',
      );
  }
  const p95 = comparison.changes.find((c) => c.metric === 'p95Ms')!;
  const latency =
    typeof p95.before === 'number' && typeof p95.after === 'number' && p95.before > 0
      ? p95.percent
      : null;
  const rows = [
    { metric: 'p95IncreasePercent', observed: latency, limit: limits.p95IncreasePercent },
    {
      metric: 'transportFailureIncrease',
      observed: after.transportFailures - before.transportFailures,
      limit: limits.transportFailureIncrease,
    },
    {
      metric: 'httpErrorIncrease',
      observed: after.httpErrorStatuses - before.httpErrorStatuses,
      limit: limits.httpErrorIncrease,
    },
  ].map((r) => ({
    ...r,
    state:
      r.observed === null ? 'not-comparable' : r.observed > r.limit ? 'exceeded' : 'within-limit',
  }));
  return {
    kind: 'measured-observation-thresholds-v1',
    comparison,
    thresholds: { ...limits },
    rows,
    state: rows.some((r) => r.state === 'exceeded')
      ? 'observed-limit-exceeded'
      : rows.some((r) => r.state === 'not-comparable')
        ? 'incomplete-observation'
        : 'within-observed-limits',
    notice:
      'User-selected descriptive thresholds only,not a statistically proven regression,production capacity test or CI/deployment verdict. Equal-to-limit is within limit. P95 percent is not comparable if baseline is zero/missing. Error thresholds are absolute count increases across matching requested sample counts;dropped slots and transport mix may differ. No traffic or automatic action.',
  };
}
