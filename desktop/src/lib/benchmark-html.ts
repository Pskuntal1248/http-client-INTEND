import { benchmarkOutcomes } from './benchmark-outcomes';
import { benchmarkSamplesCsv } from './benchmark-csv';
export function benchmarkSamplesHtml(text: string): string {
  // Reuse the same bounds and strict fixed-field validation as CSV.
  const csv = benchmarkSamplesCsv(text),
    outcome = benchmarkOutcomes(text),
    lines = csv
      .trimEnd()
      .split('\r\n')
      .filter((l) => !l.startsWith('#')),
    head = lines.shift()!.split(','),
    rows = lines.map((l) => l.split(','));
  const rates = [
    ['Transport failures / started samples', outcome.transportFailure],
    ['HTTP4xx/5xx / completed transports', outcome.httpErrorAmongCompleted],
    ['Samples with failed assertions / started samples', outcome.assertionFailedSamples],
    ['Failed assertions / evaluated assertions', outcome.assertionFailures],
  ] as const;
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>INTEND reviewed benchmark samples</title><style>body{font:16px system-ui,sans-serif;margin:0;background:#f5f6f8;color:#18202a}main{max-width:1050px;margin:40px auto;padding:24px}h1{font-size:30px;line-height:1.2}.note{padding:20px;background:white;border-left:4px solid #9d0038;line-height:1.6}.scroll{overflow-x:auto;background:white;margin-top:24px}table{border-collapse:collapse;width:100%;font-size:14px}th,td{padding:12px;text-align:left;border-bottom:1px solid #ddd;white-space:nowrap}th{background:#18202a;color:white}.error{background:#fff0f2}.state{color:#586270}footer{margin-top:24px;color:#586270}@media print{body{background:white}main{margin:0;max-width:none;padding:0}th{color:black;background:white}tr{break-inside:avoid}}</style></head><body><main><p class="state">INTEND / LOCAL EXPORT</p><h1>Reviewed benchmark samples</h1><p>${rows.length} observed sample rows</p><section class="note"><strong>Descriptive client observations only.</strong> Not production capacity, statistical regression proof or a deployment verdict. Status2xx/3xx is not business success. Warmup, dropped and unstarted slots are excluded. Values edited in the review are user supplied. Request names, URLs, headers, bodies and extra JSON fields are omitted.</section><section class="note" style="margin-top:24px"><h2>Reviewed outcome rates</h2><p>Denominators differ and failures may overlap. Do not add these percentages. Derived from edited samples,not an independent measurement.</p><dl>${rates.map(([label, row]) => `<dt>${esc(label)}</dt><dd>${row.count}/${row.denominator} (${row.percent === null ? 'n/a' : row.percent.toFixed(2) + '%'})</dd>`).join('')}</dl></section><div class="scroll"><table><caption>Reviewed sample fields, not verified deployment measurements</caption><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr${row[1] !== 'complete' || Number(row[2]) >= 400 ? ' class="error"' : ''}>${row.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><footer>Standalone report. No scripts, external resources, tracking or network requests. Use your browser print dialog for paper or PDF.</footer></main></body></html>`;
}
