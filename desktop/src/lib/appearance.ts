export type Appearance = {
  enabled: boolean;
  background: string;
  surface: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
  font: 'system' | 'mono' | 'serif';
  codeFont: 'system-mono' | 'consolas' | 'courier';
};
export const defaultAppearance: Appearance = {
  enabled: false,
  background: '#090909',
  surface: '#141414',
  text: '#e2e2e2',
  muted: '#a1a1aa',
  border: '#454545',
  accent: '#800020',
  font: 'system',
  codeFont: 'system-mono',
};
const colors = ['background', 'surface', 'text', 'muted', 'border', 'accent'] as const;
function luminance(hex: string) {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
}
export function contrast(a: string, b: string) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export function parseAppearance(raw: unknown): Appearance {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw Error('Appearance must be object');
  const a = raw as Appearance;
  if (Object.keys(a).sort().join(',') !== Object.keys(defaultAppearance).sort().join(','))
    throw Error('Exact palette fields required');
  if (
    typeof a.enabled !== 'boolean' ||
    !['system', 'mono', 'serif'].includes(a.font) ||
    !['system-mono', 'consolas', 'courier'].includes(a.codeFont)
  )
    throw Error('Unsupported font or enabled flag');
  for (const k of colors)
    if (typeof a[k] !== 'string' || !/^#[0-9a-f]{6}$/i.test(a[k]))
      throw Error('Six-digit hex colors required');
  for (const bg of [a.background, a.surface]) {
    if (contrast(a.text, bg) < 4.5 || contrast(a.muted, bg) < 4.5)
      throw Error('Text and muted text need4.5:1 contrast on both backgrounds');
    if (contrast(a.border, bg) < 1.5) throw Error('Border needs1.5:1 contrast on both backgrounds');
  }
  if (contrast('#ffffff', a.accent) < 4.5)
    throw Error('Accent needs4.5:1 contrast with white button text');
  return { ...a };
}
export function parseAppearanceFile(text: string) {
  if (new TextEncoder().encode(text).length > 16384) throw Error('Appearance JSON bound16KB');
  return parseAppearance(JSON.parse(text));
}
export function loadAppearance() {
  try {
    return parseAppearanceFile(localStorage.getItem('intend-appearance') || 'null');
  } catch {
    return { ...defaultAppearance };
  }
}
export function applyAppearance(a: Appearance) {
  const root = document.documentElement;
  root.dataset.customAppearance = String(a.enabled);
  for (const k of colors) root.style.setProperty('--custom-' + k, a[k]);
  root.style.setProperty(
    '--custom-font',
    a.font === 'mono'
      ? 'Consolas,monospace'
      : a.font === 'serif'
        ? 'Georgia,serif'
        : 'Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
  );
  root.style.setProperty(
    '--custom-code-font',
    a.codeFont === 'courier'
      ? '"Courier New",monospace'
      : a.codeFont === 'consolas'
        ? 'Consolas,monospace'
        : '"SFMono-Regular",Consolas,monospace',
  );
}
