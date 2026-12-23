import { it, expect } from 'vitest';
import { benchmarkSamplesCsv } from '../src/lib/benchmark-csv';
const r = {
  kind: 'bounded-concurrent-benchmark-v1',
  requestName: '=PRIVATE_FORMULA',
  samples: [
    {
      sample: 1,
      state: 'complete',
      status: 500,
      elapsedMs: 20,
      bytes: 100,
      assertions: 1,
      passedAssertions: 0,
      body: 'PRIVATE_BODY',
    },
  ],
};
it('exports only reviewed bounded sample fields with honest caveats and CRLF', () => {
  const csv = benchmarkSamplesCsv(JSON.stringify(r));
  expect(csv).toContain('1,complete,500,20,100,1,0\r\n');
  expect(csv).not.toContain('PRIVATE');
  expect(csv).toContain('Warmup/dropped/unstarted');
  expect(csv).toContain('Fields edited in review');
  expect(benchmarkSamplesCsv(JSON.stringify({ ...r, samples: [] }))).toContain(
    'sample,state,status',
  );
});
it('rejects formulas strings invalid counts states and oversize input', () => {
  for (const s of [
    { ...r.samples[0], state: '=CMD()' },
    { ...r.samples[0], elapsedMs: '=1' },
    { ...r.samples[0], bytes: -1 },
    { ...r.samples[0], sample: 0 },
    { ...r.samples[0], status: 1000 },
    { ...r.samples[0], passedAssertions: 2 },
  ])
    expect(() => benchmarkSamplesCsv(JSON.stringify({ ...r, samples: [s] }))).toThrow();
  expect(() =>
    benchmarkSamplesCsv(JSON.stringify({ ...r, samples: Array(1001).fill(r.samples[0]) })),
  ).toThrow();
  expect(() => benchmarkSamplesCsv(' '.repeat(2097153))).toThrow();
  expect(() => benchmarkSamplesCsv('{}')).toThrow();
});
