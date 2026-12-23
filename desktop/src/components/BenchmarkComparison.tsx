import { useState, useEffect } from 'react';
import {
  compareBenchmarks,
  compareBenchmarkThresholds,
  MeasuredBenchmark,
} from '../lib/benchmark-comparison';
export function BenchmarkComparison({ measured }: { measured: MeasuredBenchmark | null }) {
  const [limits, setLimits] = useState({
    p95IncreasePercent: 10,
    transportFailureIncrease: 0,
    httpErrorIncrease: 0,
  });
  const [baseline, setBaseline] = useState<MeasuredBenchmark | null>(null),
    [beforeBuild, setBeforeBuild] = useState(''),
    [afterBuild, setAfterBuild] = useState(''),
    [result, setResult] = useState(''),
    [notice, setNotice] = useState('');
  useEffect(() => {
    setResult('');
    setNotice('');
  }, [measured?.measurementId]);
  return (
    <details className="benchmark-comparison info-box">
      <summary>Compare measured builds</summary>
      <p>
        Pin the actual last completed measurement, run again with matching request/settings, then
        compare. Session only. Build names are your labels, not deployment verification. Matching
        configuration does not prove identical server/network/dynamic values or a statistically
        significant regression. No traffic is sent by pinning or comparing.
      </p>
      <label>
        Baseline build label
        <input
          aria-label="Baseline build label"
          maxLength={100}
          value={beforeBuild}
          onChange={(e) => {
            setBeforeBuild(e.target.value);
            setResult('');
          }}
        />
      </label>
      <button
        disabled={!measured || measured.state !== 'complete'}
        onClick={() => {
          setBaseline(structuredClone(measured));
          setResult('');
          setNotice('Actual completed measurement pinned in this session.');
        }}
      >
        Pin measured baseline
      </button>
      {baseline && (
        <>
          <p>
            Baseline: {baseline.requested} attempts, {baseline.concurrency} worker(s).
          </p>
          <label>
            Current build label
            <input
              aria-label="Current build label"
              maxLength={100}
              value={afterBuild}
              onChange={(e) => {
                setAfterBuild(e.target.value);
                setResult('');
              }}
            />
          </label>
          <button
            disabled={!measured}
            onClick={() => {
              try {
                setResult(
                  JSON.stringify(
                    compareBenchmarks(baseline, measured!, beforeBuild, afterBuild),
                    null,
                    2,
                  ),
                );
                setNotice(
                  'Comparison uses actual measurements; inspect caveats before drawing conclusions.',
                );
              } catch (e) {
                setResult('');
                setNotice(String(e));
              }
            }}
          >
            Compare measured builds
          </button>
          <section className="benchmark-thresholds">
            <h3>Descriptive observation thresholds (optional)</h3>
            <p>
              These starting values are editable,not recommended production limits. Compare matching
              measurements first. Exceeded is an observed change only,not statistical proof,CI
              pass/fail or a deployment decision. Equal to limit stays within limit. Threshold p95
              uses all completed statuses,not status-group percentiles. P95 zero/missing baseline is
              not comparable;error limits use count increases.
            </p>
            {(
              [
                ['p95IncreasePercent', 'Allowed p95 increase (%)'],
                ['transportFailureIncrease', 'Allowed transport failure count increase'],
                ['httpErrorIncrease', 'Allowed HTTP error count increase'],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  aria-label={label}
                  type="number"
                  min={0}
                  max={100000}
                  step={key === 'p95IncreasePercent' ? 0.1 : 1}
                  value={limits[key]}
                  onChange={(e) => {
                    setLimits((l) => ({ ...l, [key]: Number(e.target.value) }));
                    setResult('');
                  }}
                />
              </label>
            ))}
            <button
              disabled={!measured}
              onClick={() => {
                try {
                  setResult(
                    JSON.stringify(
                      compareBenchmarkThresholds(
                        baseline,
                        measured!,
                        beforeBuild,
                        afterBuild,
                        limits,
                      ),
                      null,
                      2,
                    ),
                  );
                  setNotice(
                    'Descriptive thresholds evaluated from matching actual measurements. No traffic or automatic action.',
                  );
                } catch (e) {
                  setResult('');
                  setNotice(String(e));
                }
              }}
            >
              Evaluate observation thresholds
            </button>
          </section>
          <button
            onClick={() => {
              setBaseline(null);
              setResult('');
              setNotice('Baseline cleared.');
            }}
          >
            Clear measured baseline
          </button>
        </>
      )}
      {result && (
        <>
          {(() => {
            try {
              const r = JSON.parse(result);
              return r.kind === 'measured-benchmark-comparison-v1' && r.statusPopulations ? (
                <section aria-label="Build status population comparison">
                  <h4>Observed status populations</h4>
                  <p>{r.statusPopulations.notice}</p>
                  {r.statusPopulations.rows.map(
                    (row: {
                      group: string;
                      beforeCount: number | null;
                      afterCount: number | null;
                      state: string;
                      metrics: { metric: string; delta: number | null }[];
                    }) => (
                      <p key={row.group}>
                        {row.group}: {row.beforeCount ?? 'n/a'} to {row.afterCount ?? 'n/a'}{' '}
                        completed;{row.state}; p95 delta:
                        {row.metrics.find((m) => m.metric === 'p95Ms')?.delta ?? 'n/a'} ms
                      </p>
                    ),
                  )}
                </section>
              ) : r.kind === 'measured-observation-thresholds-v1' ? (
                <section className="threshold-result" aria-label="Threshold observation result">
                  <h3>{r.state}</h3>
                  <p>Descriptive observation only,not statistical proof or a deployment verdict.</p>
                  {r.rows.map(
                    (row: {
                      metric: string;
                      observed: number | null;
                      limit: number;
                      state: string;
                    }) => (
                      <p key={row.metric}>
                        {row.metric}:{' '}
                        {row.observed === null ? 'not comparable' : row.observed.toFixed(2)} / limit{' '}
                        {row.limit} · {row.state}
                      </p>
                    ),
                  )}
                </section>
              ) : null;
            } catch {
              return null;
            }
          })()}
          <label>
            Review build comparison
            <textarea
              aria-label="Build comparison report"
              style={{ width: '100%', minHeight: 240 }}
              value={result}
              onChange={(e) => setResult(e.target.value)}
            />
          </label>
          <button
            onClick={() => {
              const url = URL.createObjectURL(new Blob([result], { type: 'application/json' }));
              const a = document.createElement('a');
              a.href = url;
              a.download = 'intend-build-comparison.json';
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
          >
            Download reviewed build comparison
          </button>
        </>
      )}
      <p role="status">{notice}</p>
    </details>
  );
}
