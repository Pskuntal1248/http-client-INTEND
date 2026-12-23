export type OutcomeRate = { count: number; denominator: number; percent: number | null };
export function benchmarkOutcomes(text: string) {
  if (new TextEncoder().encode(text).length > 2097152) throw Error('Report exceeds2MB.');
  const r = JSON.parse(text);
  if (
    !r ||
    ![
      'bounded-sequential-benchmark-v1',
      'bounded-concurrent-benchmark-v1',
      'bounded-rate-shaped-benchmark-v1',
    ].includes(r.kind) ||
    !Array.isArray(r.samples) ||
    r.samples.length > 1000
  )
    throw Error('Bounded benchmark samples required.');
  let completed = 0,
    httpErrors = 0,
    failedTransport = 0,
    failedSamples = 0,
    assertions = 0,
    failedAssertions = 0;
  for (const s of r.samples) {
    if (
      !s ||
      !['complete', 'error', 'cancelled', 'incomplete', 'timeout'].includes(s.state) ||
      !Number.isInteger(s.status) ||
      s.status < 0 ||
      s.status > 999 ||
      !Number.isSafeInteger(s.assertions) ||
      s.assertions < 0 ||
      !Number.isSafeInteger(s.passedAssertions) ||
      s.passedAssertions < 0 ||
      s.passedAssertions > s.assertions
    )
      throw Error('Sample outcome counts invalid.');
    if (s.state === 'complete') {
      completed++;
      if (s.status >= 400 && s.status < 600) httpErrors++;
    } else failedTransport++;
    assertions += s.assertions;
    failedAssertions += s.assertions - s.passedAssertions;
    if (!Number.isSafeInteger(assertions) || !Number.isSafeInteger(failedAssertions))
      throw Error('Total assertions exceed safe integer bound.');
    if (s.assertions > s.passedAssertions) failedSamples++;
  }
  const rate = (count: number, denominator: number): OutcomeRate => ({
    count,
    denominator,
    percent: denominator ? (count / denominator) * 100 : null,
  });
  return {
    startedSamples: r.samples.length,
    completed,
    transportFailure: rate(failedTransport, r.samples.length),
    httpErrorAmongCompleted: rate(httpErrors, completed),
    assertionFailedSamples: rate(failedSamples, r.samples.length),
    assertionFailures: rate(failedAssertions, assertions),
  };
}
