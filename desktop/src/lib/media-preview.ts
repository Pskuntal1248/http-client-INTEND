/** Rendering only: no HTML/SVG, remote URLs, file reads or executable content. */
export function decodeImagePreview(input: string): {
  bytes: Uint8Array;
  mime: string;
  width: number;
  height: number;
} {
  let text = input.trim();
  if (text.length > 2 * 1024 * 1024) throw Error('Preview input exceeds 2 MB');
  if (text.startsWith('"')) {
    const value = JSON.parse(text);
    if (typeof value !== 'string') throw Error('Choose a base64 image string, not a JSON object');
    text = value;
  }
  let declared = '';
  const data = text.match(/^data:([^;,]+);base64,([\s\S]+)$/);
  if (data) {
    declared = data[1].toLowerCase();
    text = data[2];
  }
  text = text.replace(/[\r\n\t ]/g, '');
  if (!text.length || text.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(text))
    throw Error('Expected standard padded base64 PNG or JPEG');
  const decoded = atob(text);
  if (decoded.length > 1024 * 1024) throw Error('Decoded image exceeds 1 MB');
  const bytes = Uint8Array.from(decoded, (c) => c.charCodeAt(0));
  let mime = '',
    width = 0,
    height = 0;
  const view = new DataView(bytes.buffer);
  if (
    bytes.length >= 24 &&
    [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v) &&
    String.fromCharCode(...bytes.slice(12, 16)) === 'IHDR'
  ) {
    mime = 'image/png';
    width = view.getUint32(16);
    height = view.getUint32(20);
  } else if (bytes.length > 4 && bytes[0] === 255 && bytes[1] === 216) {
    mime = 'image/jpeg';
    let at = 2;
    while (at + 3 < bytes.length) {
      if (bytes[at++] !== 255) throw Error('Invalid JPEG segment');
      while (bytes[at] === 255) at++;
      const marker = bytes[at++];
      if (marker === 217 || marker === 218) break;
      if (marker === 1 || (marker >= 208 && marker <= 215)) continue;
      if (at + 2 > bytes.length) break;
      const size = view.getUint16(at);
      if (size < 2 || at + size > bytes.length) throw Error('Invalid JPEG length');
      if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(marker)) {
        if (size < 8) throw Error('Invalid JPEG dimensions');
        height = view.getUint16(at + 3);
        width = view.getUint16(at + 5);
        break;
      }
      at += size;
    }
  }
  if (!mime || (declared && declared !== mime))
    throw Error(
      'Only matching PNG or JPEG images are supported. SVG/HTML and remote sources never render.',
    );
  if (!width || !height || width > 4096 || height > 4096 || width * height > 8_000_000)
    throw Error('Preview image exceeds 4096 px or 8 million pixels');
  return { bytes, mime, width, height };
}
