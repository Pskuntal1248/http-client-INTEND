import { describe, it, expect } from 'vitest';
import { parseSsePreview } from '../src/components/SseEvents';
describe('SSE preview grouping', () => {
  it('groups fields,multiline payloads and IDs without losing raw chunks', () => {
    expect(
      parseSsePreview([
        'id: 9\n',
        'event: update\n',
        'data: one\n',
        'data: two\n',
        '\n',
        'data: three\n',
        '\n',
      ]),
    ).toEqual([
      { type: 'update', id: '9', data: 'one\ntwo', complete: true },
      { type: 'message', id: '9', data: 'three', complete: true },
    ]);
  });
  it('omits comments and preserves incomplete tail', () => {
    expect(parseSsePreview([': heartbeat\n\n', 'data: pending'])).toEqual([
      { type: 'message', id: '', data: 'pending', complete: false },
    ]);
  });
  it('does not call a single trailing line ending a complete event', () => {
    expect(parseSsePreview(['data: waiting\n'])[0].complete).toBe(false);
  });
  it('handles empty data,CRLF and invalid ID', () => {
    expect(parseSsePreview(['id: nope\0\r\ndata:\r\n\r\n'])).toEqual([
      { type: 'message', id: '', data: '', complete: true },
    ]);
  });
});
