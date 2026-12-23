import { it, expect } from 'vitest';
import { scanExport, replaceExportFinding } from '../src/lib/export-safety';
import { emptyWorkspace, blankRequest } from '../src/types';
const workspace = () => ({ ...structuredClone(emptyWorkspace), requests: [blankRequest()] });
it('exact paths,candidate row secrets and shape findings never expose values', () => {
  const w = workspace();
  w.requests[0].headers = [
    { key: 'Authorization', value: 'Bearer UNIQUE_PRIVATE', enabled: true, secret: true },
  ];
  w.requests[0].url = 'https://user:pass@example.test/private?token=SECRET';
  const text = JSON.stringify(w),
    report = scanExport(text);
  expect(report.findings.some((x) => x.path === '/requests/0/headers/0/value')).toBe(true);
  expect(report.findings.some((x) => x.path === '/requests/0/url')).toBe(true);
  expect(JSON.stringify(report)).not.toContain('UNIQUE_PRIVATE');
  expect(JSON.stringify(report)).not.toContain('user:pass');
  const cleared = replaceExportFinding(text, '/requests/0/headers/0/value');
  expect(JSON.parse(cleared).requests[0].headers[0].value).toBe('');
  expect(w.requests[0].headers[0].value).toBe('Bearer UNIQUE_PRIVATE');
  expect(() => replaceExportFinding(cleared, '/requests/0/headers/0/value')).toThrow();
});
it('limits remain explicit and encoded/free-text privacy is not asserted', () => {
  const w = workspace();
  w.requests[0].notes = 'x'.repeat(65537);
  const report = scanExport(JSON.stringify(w));
  expect(report.state).toBe('limited');
  expect(report.limits.join(' ')).toContain('No decoding');
  w.requests[0].notes = btoa('password=PRIVATE');
  expect(scanExport(JSON.stringify(w)).findings).toEqual([]);
  expect(() => scanExport('bad')).toThrow();
  expect(() => scanExport('{}')).toThrow();
});
it('pointer escaping and invalid metadata replacement fail without changing input', () => {
  const w = workspace();
  w.folderValues = { 'a/b~c': [{ key: 'ordinary', value: 'Bearer PRIVATE' }] };
  let s = JSON.stringify(w),
    r = scanExport(s);
  expect(r.findings[0].path).toBe('/folderValues/a~1b~0c/0/value');
  expect(
    JSON.parse(replaceExportFinding(s, r.findings[0].path)).folderValues['a/b~c'][0].value,
  ).toBe('');
  w.requests[0].name = 'Bearer private';
  s = JSON.stringify(w);
  expect(() => replaceExportFinding(s, '/requests/0/name')).toThrow();
  expect(JSON.parse(s).requests[0].name).toBe('Bearer private');
});

it('finding cap never returns an all-clear', () => {
  const w = workspace();
  w.requests = Array.from({ length: 220 }, (_, i) => ({
    ...blankRequest(),
    id: 'r' + i,
    url: 'https://example.test/?review=1',
  }));
  const report = scanExport(JSON.stringify(w));
  expect(report.state).toBe('limited');
  expect(report.findings.length).toBe(200);
});
