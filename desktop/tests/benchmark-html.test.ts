import { it, expect } from 'vitest';
import { benchmarkSamplesHtml } from '../src/lib/benchmark-html';
const r = {
  kind: 'bounded-sequential-benchmark-v1',
  requestName: '<script>PRIVATE</script>',
  samples: [
    {
      sample: 1,
      state: 'complete',
      status: 500,
      elapsedMs: 12,
      bytes: 3,
      assertions: 1,
      passedAssertions: 0,
      extra: 'PRIVATE',
    },
  ],
};
it('exports standalone fixed-field report without private extra text or scripts', () => {
  const h = benchmarkSamplesHtml(JSON.stringify(r));
  expect(h).toContain('1 observed sample rows');
  expect(h).toContain('class="error"');
  expect(h).toContain('<td>500</td>');
  expect(h).toContain('Content-Security-Policy');
  expect(h).not.toContain('PRIVATE');
  expect(h).not.toContain('<script');
  expect(h).not.toContain('src=');
  expect(h).toContain('Warmup, dropped and unstarted');
});
it('refuses edited injection/formula state and invalid report', () => {
  expect(() =>
    benchmarkSamplesHtml(
      JSON.stringify({
        ...r,
        samples: [{ ...r.samples[0], state: '<img src=x onerror=alert(1)>' }],
      }),
    ),
  ).toThrow();
  expect(() => benchmarkSamplesHtml('{}')).toThrow();
  expect(benchmarkSamplesHtml(JSON.stringify({ ...r, samples: [] }))).toContain(
    '0 observed sample rows',
  );
});

it('exports explicit outcome denominators and n/a without combining rates', () => {
  const h = benchmarkSamplesHtml(JSON.stringify(r));
  expect(h).toContain('HTTP4xx/5xx / completed transports');
  expect(h).toContain('1/1 (100.00%)');
  expect(h).toContain('Do not add these percentages');
  const empty = benchmarkSamplesHtml(JSON.stringify({ ...r, samples: [] }));
  expect(empty).toContain('0/0 (n/a)');
});
