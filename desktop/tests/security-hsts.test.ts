import { describe, it, expect } from 'vitest';
import { hstsSyntax } from '../src/lib/security-hsts';
import { responsePolicies } from '../src/lib/security-policy';
describe('bounded value-free HSTS hints', () => {
  it('recognizes disabled policies and preload configuration without state claims', () => {
    expect(hstsSyntax(['max-age=0;includeSubDomains']).codes).toEqual(['HSTS_DISABLE_DIRECTIVE']);
    expect(hstsSyntax(['MAX-AGE=31536000; Includesubdomains;preload']).codes).toEqual([]);
    expect(hstsSyntax(['max-age=12;preload']).codes).toContain(
      'HSTS_PRELOAD_REQUIREMENTS_UNOBSERVED',
    );
    expect(hstsSyntax(['max-age=31536000;preload']).codes).toContain(
      'HSTS_PRELOAD_REQUIREMENTS_UNOBSERVED',
    );
    expect(hstsSyntax([]).codes).toEqual([]);
  });
  it('duplicate malformed unknown quoted and numeric bounds never gain conformance', () => {
    expect(hstsSyntax(['max-age=1;max-age=0']).codes).toContain('HSTS_DUPLICATE_DIRECTIVE');
    expect(hstsSyntax(['max-age=1', 'max-age=0']).codes).toContain('HSTS_MULTIPLE_FIELDS');
    expect(hstsSyntax(['max-age="0"']).codes).toContain('HSTS_SYNTAX_UNRESOLVED');
    expect(hstsSyntax(['max-age=-1']).codes).toContain('HSTS_SYNTAX_UNRESOLVED');
    expect(hstsSyntax(['includeSubDomains']).codes).toContain('HSTS_MAX_AGE_MISSING');
    expect(hstsSyntax(['max-age=1; includeSubDomains=1']).codes).toContain(
      'HSTS_SYNTAX_UNRESOLVED',
    );
    expect(hstsSyntax(['max-age=1;new-extension=PRIVATE_MARKER']).state).toBe('incomplete');
    expect(JSON.stringify(hstsSyntax(['max-age=1;new-extension=PRIVATE_MARKER']))).not.toContain(
      'PRIVATE_MARKER',
    );
    expect(hstsSyntax(['max-age=' + '1'.repeat(21)]).state).toBe('incomplete');
    expect(hstsSyntax(['x;'.repeat(65)]).state).toBe('incomplete');
  });
  it('shares header bounds without leaking values', () => {
    const p = responsePolicies([
      { key: 'Strict-Transport-Security', value: 'max-age=0', enabled: true, secret: false },
      {
        key: 'Strict-Transport-Security',
        value: 'PRIVATE_MARKER'.repeat(6000),
        enabled: true,
        secret: false,
      },
    ]);
    expect(p.codes).toContain('HSTS_DISABLE_DIRECTIVE');
    expect(p.codes).not.toContain('HSTS_MULTIPLE_FIELDS');
    expect(p.coverage.state).toBe('bounded');
    expect(p.coverage.hstsObserved).toBe(true);
    expect(JSON.stringify(p)).not.toContain('PRIVATE_MARKER');
  });
});
