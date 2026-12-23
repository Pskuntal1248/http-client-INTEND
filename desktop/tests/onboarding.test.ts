import { describe, expect, it } from 'vitest';
import {
  completeOnboarding,
  hasCompletedOnboarding,
  ONBOARDING_STORAGE_KEY,
  sampleWorkspace,
} from '../src/lib/onboarding';
import { emptyWorkspace, parseWorkspace } from '../src/types';

function storage(initial: string | null = null) {
  const values = new Map<string, string>();
  if (initial !== null) values.set(ONBOARDING_STORAGE_KEY, initial);
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

describe('device-local onboarding preference', () => {
  it('shows onboarding for new, invalid, or unknown-version preferences', () => {
    for (const initial of [
      null,
      'bad json',
      '{}',
      'null',
      'true',
      '{"version":2,"completed":true}',
    ]) {
      expect(hasCompletedOnboarding(storage(initial))).toBe(false);
    }
  });

  it('remembers completion without storing account or workspace data', () => {
    const local = storage();
    expect(completeOnboarding(local)).toBe(true);
    expect(hasCompletedOnboarding(local)).toBe(true);
    expect(JSON.parse(local.getItem(ONBOARDING_STORAGE_KEY)!)).toEqual({
      version: 1,
      completed: true,
    });
  });

  it('does not block local access when storage is unavailable', () => {
    const unavailable = {
      getItem: () => {
        throw new Error('Storage denied');
      },
      setItem: () => {
        throw new Error('Storage denied');
      },
    };
    expect(hasCompletedOnboarding(unavailable)).toBe(false);
    expect(completeOnboarding(unavailable)).toBe(false);
  });
});

describe('isolated sample project drafts', () => {
  it('produces a valid workspace with localhost configuration and no credentials', () => {
    const sample = sampleWorkspace();
    expect(parseWorkspace(JSON.stringify(sample))).toEqual(sample);
    expect(sample.requests.map((request) => request.method)).toEqual(['GET', 'POST']);
    expect(sample.environments[0].values).toEqual([
      { key: 'BASE_URL', value: 'http://localhost:8080', enabled: true, secret: false },
    ]);
    for (const request of sample.requests) {
      expect(request.environmentId).toBe(sample.selectedEnvironment);
      expect(request.auth).toEqual({ kind: 'none', username: '', secret: '' });
      expect(request.notes).toMatch(/Sample draft/);
    }
  });

  it('uses independent IDs and never modifies the existing workspace', () => {
    const before = structuredClone(emptyWorkspace);
    const first = sampleWorkspace();
    const second = sampleWorkspace();
    const ids = [...first.requests, ...second.requests].map((request) => request.id);
    expect(new Set(ids).size).toBe(4);
    expect(first.selectedEnvironment).not.toBe(second.selectedEnvironment);
    first.environments[0].values[0].value = 'http://localhost:9999';
    expect(second.environments[0].values[0].value).toBe('http://localhost:8080');
    expect(emptyWorkspace).toEqual(before);
  });
});
