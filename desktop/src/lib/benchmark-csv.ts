// Convert the reviewed report only. Never recover hidden request data.
export function benchmarkSamplesCsv(text: string): string {
  if (new TextEncoder().encode(text).length > 2 * 1024 * 1024)
    throw Error('Reviewed report exceeds2MB.');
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
    throw Error('Use a bounded benchmark report with at most1000 samples.');
  const columns = [
    'sample',
    'state',
    'status',
    'elapsedMs',
    'bytes',
    'assertions',
    'passedAssertions',
  ] as const;
  const rows = r.samples.map((s: Record<string, unknown>) => {
    if (
      !s ||
      typeof s !== 'object' ||
      Array.isArray(s) ||
      typeof s.state !== 'string' ||
      !['complete', 'error', 'cancelled', 'incomplete', 'timeout'].includes(s.state)
    )
      throw Error('Unsupported sample state.');
    for (const k of columns)
      if (k !== 'state' && (!Number.isSafeInteger(s[k]) || (s[k] as number) < 0))
        throw Error('Samples need nonnegative safe integer counts/timings.');
    if (
      (s.sample as number) < 1 ||
      (s.status as number) > 999 ||
      (s.passedAssertions as number) > (s.assertions as number)
    )
      throw Error('Invalid sample number/status/assertion counts.');
    return columns.map((k) => String(s[k])).join(',');
  });
  return (
    [
      '# INTEND reviewed bounded benchmark samples',
      '# Descriptive client observations only; not production capacity/statistical or deployment proof.',
      '# Warmup/dropped/unstarted slots excluded. HTTP status is not business success.',
      '# Fields edited in review are user supplied. No request names/URLs/headers/bodies or extra JSON fields exported.',
      columns.join(','),
      ...rows,
    ].join('\r\n') + '\r\n'
  );
}
