import { it, expect } from 'vitest';
import { decodeImagePreview } from '../src/lib/media-preview';
const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aS9sAAAAASUVORK5CYII=';
it('decodes bounded PNG raw/data URI/JSON string without network or HTML', () => {
  expect(decodeImagePreview(png)).toMatchObject({ mime: 'image/png', width: 1, height: 1 });
  expect(decodeImagePreview('data:image/png;base64,' + png).width).toBe(1);
  expect(decodeImagePreview(JSON.stringify(png)).height).toBe(1);
});
it('rejects nonraster, mismatched type, huge dimensions and invalid input', () => {
  for (const x of [
    'https://example.com/image.png',
    'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    'data:image/jpeg;base64,' + png,
    '{}',
    'xxx',
  ])
    expect(() => decodeImagePreview(x)).toThrow();
  const b = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
  new DataView(b.buffer).setUint32(16, 50000);
  expect(() => decodeImagePreview(btoa(String.fromCharCode(...b)))).toThrow();
});
it('reads bounded JPEG SOF dimensions and rejects malformed segment lengths', () => {
  const b = Uint8Array.from([255, 216, 255, 192, 0, 11, 8, 0, 2, 0, 3, 1, 1, 17, 0, 255, 217]);
  expect(decodeImagePreview(btoa(String.fromCharCode(...b)))).toMatchObject({
    mime: 'image/jpeg',
    width: 3,
    height: 2,
  });
  b[4] = 255;
  expect(() => decodeImagePreview(btoa(String.fromCharCode(...b)))).toThrow();
});
