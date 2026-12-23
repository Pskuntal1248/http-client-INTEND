import { benchmarkOutcomes } from '../lib/benchmark-outcomes';
import { benchmarkSamplesHtml } from '../lib/benchmark-html';
import { benchmarkSamplesCsv } from '../lib/benchmark-csv';
import { BenchmarkComparison } from './BenchmarkComparison';
import type { MeasuredBenchmark } from '../lib/benchmark-comparison';
import { useState, useEffect, useRef } from 'react';
import { command } from '../lib/bridge';
import { ApiRequest, Environment } from '../types';
export function BenchmarkPanel({
  request,
  environment,
  sync,
}: {
  request: ApiRequest;
  environment: Environment;
  sync: () => Promise<void>;
}) {
  const [resolved, setResolved] = useState<{
    ticket: string;
    destination: string;
    notice: string;
  } | null>(null);
  const [warmupCount, setWarmupCount] = useState(0);
  const [rateShaped, setRateShaped] = useState(false),
    [targetRps, setTargetRps] = useState(10),
    [maxDurationSeconds, setMaxDurationSeconds] = useState(60);
  const [measured, setMeasured] = useState<MeasuredBenchmark | null>(null),
    [count, setCount] = useState(3),
    [concurrency, setConcurrency] = useState(1),
    [review, setReview] = useState(''),
    [approved, setApproved] = useState(false),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(''),
    [result, setResult] = useState(''),
    [notice, setNotice] = useState('');
  const alive = useRef(true);
  const latest = useRef('');
  const fingerprint = JSON.stringify({
    request,
    environment,
    count,
    concurrency,
    rateShaped,
    targetRps,
    maxDurationSeconds,
    warmupCount,
  });
  latest.current = fingerprint;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      void command('benchmark_cancel').catch(() => {});
    };
  }, []);
  useEffect(() => {
    setReview('');
    setResolved(null);
    setApproved(false);
    setResult('');
    setMeasured(null);
  }, [fingerprint]);
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(
      () =>
        command<{
          phase?: string;
          warmupCompleted?: number;
          warmupRequested?: number;
          completed?: number;
          requested?: number;
        }>('benchmark_poll')
          .then((r) => {
            if (alive.current)
              setProgress(
                r.phase === 'warmup'
                  ? `Warmup ${r.warmupCompleted || 0}/${r.warmupRequested || 0} attempts`
                  : `${r.completed || 0}/${r.requested || count} measured samples`,
              );
          })
          .catch(() => {}),
      250,
    );
    return () => clearInterval(t);
  }, [busy]);
  return (
    <section className="benchmark-panel">
      <h3>Bounded repeat benchmark</h3>
      <p>
        HTTP GET/HEAD only,no body/file. Repeat mode:1 to20 samples,1 to4 workers,60seconds overall.
        Target-rate mode bounds appear below. At most10seconds per sample (lower request timeout
        applies). Sequential repeat by default. Concurrent mode excludes response captures and
        session cookies. Optional0..5 sequential warmup attempts are excluded from measured
        metrics,share the overall deadline and total attempt cap,and forbid captures/session
        cookies. No automatic retry. This sends real repeated traffic,can incur server cost,and is
        not production load capacity.
      </p>
      <label>
        <input
          type="checkbox"
          aria-label="Rate shaped load"
          checked={rateShaped}
          disabled={busy}
          onChange={(e) => {
            setRateShaped(e.target.checked);
            setCount(3);
            setConcurrency(1);
          }}
        />
        Target-rate mode (bounded)
      </label>
      {rateShaped && (
        <>
          <p>
            Open-loop target rate,1..100RPS,up to1000 slots/8workers/120seconds. Full workers or
            late scheduler drop scheduled slots instead of queueing or sending catch-up bursts.
            Reports distinguish dropped/unstarted slots from actual attempts. Client limits/jitter
            mean target rate is not guaranteed. Warmup shares the overall deadline. No retries or
            production-capacity claim.
          </p>
          <label>
            Target requests per second
            <input
              aria-label="Target requests per second"
              type="number"
              min="1"
              max="100"
              value={targetRps}
              disabled={busy}
              onChange={(e) => setTargetRps(Number(e.target.value))}
            />
          </label>
          <label>
            Maximum duration seconds
            <input
              aria-label="Maximum duration seconds"
              type="number"
              min="1"
              max="120"
              value={maxDurationSeconds}
              disabled={busy}
              onChange={(e) => setMaxDurationSeconds(Number(e.target.value))}
            />
          </label>
        </>
      )}
      <label>
        Warmup attempts
        <input
          aria-label="Benchmark warmup attempts"
          type="number"
          min="0"
          max="5"
          value={warmupCount}
          disabled={busy}
          onChange={(e) => setWarmupCount(Number(e.target.value))}
        />
      </label>
      <label>
        Samples
        <input
          aria-label="Benchmark samples"
          type="number"
          min="1"
          max={rateShaped ? 1000 : 20}
          value={count}
          disabled={busy}
          onChange={(e) => setCount(Number(e.target.value))}
        />
      </label>
      <label>
        Concurrent workers
        <input
          aria-label="Benchmark concurrency"
          type="number"
          min="1"
          max={rateShaped ? 8 : 4}
          value={concurrency}
          disabled={busy}
          onChange={(e) => setConcurrency(Number(e.target.value))}
        />
      </label>
      <button
        disabled={busy}
        onClick={async () => {
          if (
            !Number.isInteger(warmupCount) ||
            warmupCount < 0 ||
            warmupCount > 5 ||
            warmupCount + count > (rateShaped ? 1000 : 20) ||
            !Number.isInteger(count) ||
            count < 1 ||
            count > (rateShaped ? 1000 : 20) ||
            !Number.isInteger(concurrency) ||
            concurrency < 1 ||
            concurrency > (rateShaped ? 8 : 4) ||
            (rateShaped &&
              (!Number.isFinite(targetRps) ||
                targetRps < 1 ||
                targetRps > 100 ||
                !Number.isInteger(maxDurationSeconds) ||
                maxDurationSeconds < 1 ||
                maxDurationSeconds > 120))
          ) {
            setNotice(
              'Use warmup0..5;warmup+samples at most20 repeat/1000 rate-shaped. Workers4/8,rate1..100RPS,duration1..120seconds',
            );
            return;
          }
          setReview('');
          setApproved(false);
          setResult('');
          try {
            await sync();
            const r = await command<{ ticket: string; destination: string; notice: string }>(
              'benchmark_prepare',
              {
                request,
                environment,
                count,
                concurrency,
                rateShaped,
                targetRps,
                maxDurationSeconds,
                warmupCount,
              },
            );
            if (alive.current && latest.current === fingerprint) {
              setResolved(r);
              setReview(fingerprint);
            }
          } catch (e) {
            setNotice(String(e));
          }
        }}
      >
        Review repeated traffic
      </button>
      {review === fingerprint && (
        <div className="benchmark-review">
          <p>
            Resolved destination: {request.method} {resolved?.destination}
          </p>
          <p>{resolved?.notice}</p>
          <p>
            Proxy:{request.proxyUrl || 'none'}. Proxy operator sees destination/plain HTTP contents.
            No direct fallback.
          </p>
          <p>
            Environment:{environment.name}. {warmupCount + count} maximum actual attempts:{' '}
            {warmupCount} sequential warmup attempts excluded from metrics,then {count} scheduled{' '}
            {rateShaped ? `slots at ${targetRps}RPS, deadline ${maxDurationSeconds}s` : 'attempts'},
            with {concurrency} concurrent worker(s). Enabled environment/query/header/auth/session
            capture values will be resolved for each attempt. Review those values in the editor
            first.{' '}
            {rateShaped || concurrency > 1 || warmupCount > 0
              ? 'Captures and session cookies are refused in this mode.'
              : 'Captures can affect later attempts.'}{' '}
            No source/model disclosure.
          </p>
          <label>
            <input
              type="checkbox"
              aria-label="Approve benchmark traffic"
              checked={approved}
              disabled={busy}
              onChange={(e) => setApproved(e.target.checked)}
            />
            I approve repeated traffic to this destination and its server costs.
          </label>
          <button
            disabled={!approved || busy}
            onClick={async () => {
              setBusy(true);
              setResult('');
              setNotice('');
              try {
                await sync();
                const report = await command('benchmark_run', {
                  request,
                  environment,
                  count,
                  concurrency,
                  rateShaped,
                  targetRps,
                  maxDurationSeconds,
                  warmupCount,
                  ticket: resolved?.ticket,
                  approved: true,
                });
                if (alive.current) {
                  setResult(JSON.stringify(report, null, 2));
                  setMeasured(report as MeasuredBenchmark);
                }
              } catch (e) {
                if (alive.current) setNotice(String(e));
              } finally {
                if (alive.current) {
                  setBusy(false);
                  setApproved(false);
                  setReview('');
                }
              }
            }}
          >
            Run reviewed benchmark
          </button>
        </div>
      )}
      {busy && (
        <>
          <p>{progress}</p>
          <button onClick={() => command('benchmark_cancel').catch((e) => setNotice(String(e)))}>
            Stop benchmark
          </button>
        </>
      )}
      {result && (
        <>
          {(() => {
            try {
              const summary = benchmarkOutcomes(result);
              return (
                <section aria-label="Reviewed benchmark outcome rates">
                  <h4>Reviewed sample outcome rates</h4>
                  <p>
                    Derived from the edited report below,not an independent measurement.
                    Denominators differ and failures can overlap;do not add these percentages.
                    Warmup,dropped and unstarted slots excluded. Completed HTTP2xx/3xx does not
                    prove business success.
                  </p>
                  {(
                    [
                      ['transportFailure', 'Transport failures / started samples'],
                      ['httpErrorAmongCompleted', 'HTTP4xx/5xx / completed transports'],
                      [
                        'assertionFailedSamples',
                        'Samples with failed assertions / started samples',
                      ],
                      ['assertionFailures', 'Failed assertions / evaluated assertions'],
                    ] as const
                  ).map(([key, label]) => {
                    const row = summary[key];
                    return (
                      <p key={key}>
                        {label}: {row.count}/{row.denominator} (
                        {row.percent === null ? 'n/a' : row.percent.toFixed(2) + '%'})
                      </p>
                    );
                  })}
                </section>
              );
            } catch {
              return (
                <p role="status">
                  Outcome rates unavailable: reviewed report is invalid or outside the supported
                  subset.
                </p>
              );
            }
          })()}
          <p>
            Warmup requested:{measured?.warmupRequested || 0};completed:
            {measured?.warmupCompleted || 0};failures:{measured?.warmupFailures || 0}. Warmup
            excluded from measured metrics. Failed warmup blocks build comparison. HTTP warmup
            failures do not stop measurements.
          </p>
          {measured?.latencyByStatus && (
            <section aria-label="Benchmark status latency groups">
              <h4>Completed transport latency by status</h4>
              <p>
                Existing aggregate includes every completed status. Status2xx/3xx does not prove
                business success;no redirects followed. Transport failures,warmup,dropped/unstarted
                slots excluded. Empty groups have no percentiles. No statistical verdict.
              </p>
              {(['http2xx3xx', 'http4xx5xx', 'otherCompletedStatus'] as const).map((key) => {
                const row = measured.latencyByStatus![key];
                return (
                  <p key={key}>
                    {key}: {row.count} completed; p50:{row.p50Ms ?? 'n/a'} ms; p90:
                    {row.p90Ms ?? 'n/a'} ms; p95:{row.p95Ms ?? 'n/a'} ms; p99:{row.p99Ms ?? 'n/a'}{' '}
                    ms
                  </p>
                );
              })}
            </section>
          )}
          <label>
            Review benchmark report
            <textarea
              aria-label="Benchmark report"
              value={result}
              onChange={(e) => setResult(e.target.value)}
            />
          </label>
          <p>
            Includes request name/status/timings/assertion counts,no URLs/headers/bodies/capture
            values. Request name may be private.
          </p>
          <button
            onClick={() => {
              try {
                JSON.parse(result);
                const url = URL.createObjectURL(new Blob([result], { type: 'application/json' }));
                const a = document.createElement('a');
                a.href = url;
                a.download = 'intend-benchmark.json';
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              } catch {
                setNotice('Report needs valid JSON');
              }
            }}
          >
            Download reviewed benchmark report
          </button>
          <button
            onClick={() => {
              try {
                const csv = benchmarkSamplesCsv(result),
                  url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
                const a = document.createElement('a');
                a.href = url;
                a.download = 'intend-benchmark-samples.csv';
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                setNotice(
                  'Reviewed sample fields exported as CSV. Warmup/dropped/unstarted excluded;no extra report fields.',
                );
              } catch (e) {
                setNotice(String(e));
              }
            }}
          >
            Download reviewed benchmark samples CSV
          </button>
          <button
            onClick={() => {
              try {
                const html = benchmarkSamplesHtml(result),
                  url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
                const a = document.createElement('a');
                a.href = url;
                a.download = 'intend-benchmark-samples.html';
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                setNotice(
                  'Reviewed standalone HTML report exported. No scripts or external resources.',
                );
              } catch (e) {
                setNotice(String(e));
              }
            }}
          >
            Download reviewed benchmark samples HTML
          </button>
          <p>
            CSV and standalone HTML export only reviewed sample counts/status/timing fields,not
            request names or extra report fields. Edits are user supplied. Warmup/dropped/unstarted
            slots excluded. No traffic from export.
          </p>
        </>
      )}
      <BenchmarkComparison measured={measured} />
      <p role="status">{notice}</p>
    </section>
  );
}
