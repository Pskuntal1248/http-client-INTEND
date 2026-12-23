export type HotkeyAction = 'save' | 'newRequest' | 'findRequest';
export const defaultHotkeys: Record<HotkeyAction, string> = {
  save: 'mod+s',
  newRequest: 'mod+alt+n',
  findRequest: 'mod+alt+f',
};
const KEY = 'intend-keyboard-shortcuts';
export function validBinding(value: string) {
  return value === '' || value === 'mod+s' || /^mod\+alt\+[a-z0-9]$/.test(value);
}
export function loadHotkeys(): Record<HotkeyAction, string> {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || 'null');
    return {
      ...defaultHotkeys,
      ...Object.fromEntries(
        Object.entries(data || {}).filter(
          ([key, value]) =>
            key in defaultHotkeys && typeof value === 'string' && validBinding(value),
        ),
      ),
    };
  } catch {
    return { ...defaultHotkeys };
  }
}
export function changeHotkey(
  current: Record<HotkeyAction, string>,
  action: HotkeyAction,
  value: string,
) {
  value = value.trim().toLowerCase();
  if (!validBinding(value))
    throw Error(
      'Use mod+alt+letter/digit, mod+s, or blank to disable. mod means Command on Mac / Control elsewhere.',
    );
  if (
    value &&
    Object.entries(current).some(([key, binding]) => key !== action && binding === value)
  )
    throw Error('This shortcut already belongs to another action.');
  return { ...current, [action]: value };
}
export function saveHotkeys(value: Record<HotkeyAction, string>) {
  localStorage.setItem(KEY, JSON.stringify(value));
}
export function matchesHotkey(
  event: Pick<KeyboardEvent, 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'key' | 'repeat'>,
  binding: string,
) {
  if (!binding || event.repeat || event.shiftKey || !(event.metaKey || event.ctrlKey)) return false;
  return (
    event.altKey === binding.includes('+alt+') &&
    event.key.toLowerCase() === binding.split('+').at(-1)
  );
}
