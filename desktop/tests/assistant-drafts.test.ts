import { it, expect } from 'vitest';
import { reviewedAssertions, reviewedAssistantDraft } from '../src/lib/assistant-drafts';
it('bounded declarative assertion review excludes scripts and invalid pointers', () => {
  expect(reviewedAssertions([{ target: '/id', operator: 'exists', expected: '' }])).toHaveLength(1);
  for (const bad of [
    [{ target: 'script', operator: 'equals', expected: '' }],
    [{ target: '/x~2', operator: 'equals', expected: '' }],
    [{ target: 'status', operator: 'eval', expected: '' }],
    [{ target: 'status', operator: 'equals', expected: '200', script: 'x' }],
    Array(101).fill({}),
  ])
    expect(() => reviewedAssertions(bad)).toThrow();
});
it('new HTTP draft has no hidden fields or credential destination', () => {
  const d = {
    name: 'Draft',
    method: 'POST',
    url: 'https://example.invalid/x',
    body: '{}',
    notes: '',
  };
  expect(reviewedAssistantDraft(d)).toEqual(d);
  for (const bad of [
    { ...d, auth: {} },
    { ...d, url: 'https://user:pass@example.invalid' },
    { ...d, url: 'https://example.invalid/?secret=x' },
    { ...d, url: 'file:///tmp/x' },
    { ...d, url: 'https://example.invalid/#' },
    { ...d, url: 'https://example.invalid/{id}' },
    { ...d, body: 'x'.repeat(65537) },
  ])
    expect(() => reviewedAssistantDraft(bad)).toThrow();
});
