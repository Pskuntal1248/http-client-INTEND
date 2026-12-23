import { it, expect } from 'vitest';
import {
  parseAppearance,
  parseAppearanceFile,
  defaultAppearance,
  contrast,
} from '../src/lib/appearance';
it('validates exact local palette and contrast', () => {
  expect(parseAppearance(defaultAppearance)).toEqual(defaultAppearance);
  expect(contrast('#ffffff', '#000000')).toBe(21);
  for (const a of [
    null,
    [],
    { ...defaultAppearance, text: '#141414' },
    { ...defaultAppearance, accent: '#ffffff' },
    { ...defaultAppearance, font: 'https://invalid/font' },
    { ...defaultAppearance, css: 'body{}' },
    { ...defaultAppearance, background: '#000' },
    { ...defaultAppearance, enabled: 'yes' },
  ])
    expect(() => parseAppearance(a)).toThrow();
});
it('bounded JSON roundtrip excludes executable fields', () => {
  expect(parseAppearanceFile(JSON.stringify(defaultAppearance))).toEqual(defaultAppearance);
  for (const a of ['{', 'null', ' '.repeat(16385)]) expect(() => parseAppearanceFile(a)).toThrow();
});
