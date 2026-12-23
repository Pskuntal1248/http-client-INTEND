import { it, expect } from 'vitest';
import { privateReproductionScript } from '../src/lib/private-reproduction';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
it('private data cannot inject Python and default execution sends nothing', () => {
  const temp = mkdtempSync(join(tmpdir(), 'repro-'));
  try {
    const data = {
      version: 1,
      url: "http://127.0.0.1:9/雪?x='\n__import__('os').system('false')",
      method: 'POST',
      headers: { Authorization: 'Bearer fixture' },
      bodyBase64: btoa('private'),
      observedStatus: 201,
    };
    const script = privateReproductionScript(data);
    expect(script).not.toContain(data.url);
    const path = join(temp, 'reproduce.py');
    writeFileSync(path, script);
    expect(execFileSync('python3', [path], { encoding: 'utf8' })).toContain('No traffic');
    expect(execFileSync('python3', [path, '--unexpected'], { encoding: 'utf8' })).toContain(
      'No traffic',
    );
    expect(() =>
      execFileSync('python3', [path, '--send'], { encoding: 'utf8', stdio: 'pipe' }),
    ).toThrow();
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
