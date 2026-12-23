import { it, expect } from 'vitest';
import { changeHotkey, defaultHotkeys, matchesHotkey } from '../src/lib/hotkeys';
it('validates bounded shortcuts and duplicate conflicts', () => {
  expect(changeHotkey(defaultHotkeys, 'newRequest', 'mod+alt+r').newRequest).toBe('mod+alt+r');
  expect(() => changeHotkey(defaultHotkeys, 'newRequest', 'mod+s')).toThrow('another');
  expect(() => changeHotkey(defaultHotkeys, 'save', 'alt+f4')).toThrow();
  expect(changeHotkey(defaultHotkeys, 'save', '').save).toBe('');
});
it('requires modifier, ignores repeats/shift and matches exactly', () => {
  const e = {
    metaKey: false,
    ctrlKey: true,
    altKey: false,
    shiftKey: false,
    key: 's',
    repeat: false,
  };
  expect(matchesHotkey(e, 'mod+s')).toBe(true);
  expect(matchesHotkey({ ...e, repeat: true }, 'mod+s')).toBe(false);
  expect(matchesHotkey({ ...e, ctrlKey: false }, 'mod+s')).toBe(false);
  expect(matchesHotkey({ ...e, altKey: true }, 'mod+s')).toBe(false);
});
