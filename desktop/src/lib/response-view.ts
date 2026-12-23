import type { ApiRequest, Run } from '../types';

export type ResponseView = 'json' | 'html' | 'image' | 'sse' | 'stream' | 'text' | 'raw';

export function automaticResponseView(run: Run, protocol: ApiRequest['protocol']): ResponseView {
  if (protocol === 'sse') return 'sse';
  if (run.imagePreview) return 'image';
  if (run.events.length) return 'stream';
  const contentType = run.headers.find(
    (header) => header.key.toLowerCase() === 'content-type',
  )?.value;
  const mime = contentType?.split(';', 1)[0]?.trim().toLowerCase() || '';
  if (mime === 'application/json' || mime.endsWith('+json')) return 'json';
  if (mime === 'text/html' || mime === 'application/xhtml+xml') return 'html';
  if (run.body.length <= 256 * 1024 && /^[\s]*[\[{]/.test(run.body)) {
    try {
      JSON.parse(run.body);
      return 'json';
    } catch {
      // Preserve the exact source when the payload is malformed.
    }
  }
  return 'text';
}
