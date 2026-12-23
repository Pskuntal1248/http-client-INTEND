import { it, expect } from 'vitest';
import { fromPostman } from '../src/lib/importers';
import { portable } from '../src/types';
const input = (mode: string, rows: any[], extra = {}, header: any[] = []) =>
  JSON.stringify({
    info: { schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
    item: [
      {
        request: {
          method: 'POST',
          url: 'http://localhost/form',
          header,
          body: { mode, [mode]: rows, ...extra },
        },
      },
    ],
  });
it('migrates text multipart/encoded rows with duplicate Unicode and simple templates', () => {
  for (const mode of ['formdata', 'urlencoded']) {
    const w = fromPostman(
      input(mode, [
        { key: 'tag', value: '東京 +&' },
        { key: 'tag', value: '{{NAME}}', disabled: true },
        { key: 'password', value: 'PRIVATE' },
        { key: 'empty' },
      ]),
    );
    const r = w.requests[0];
    expect(r.form?.map((x) => x.key)).toEqual(['tag', 'tag', 'password', 'empty']);
    expect(r.form?.[1].enabled).toBe(false);
    expect(r.form?.[2].secret).toBe(true);
    expect(JSON.stringify(portable(w))).not.toContain('PRIVATE');
    expect(r.upload).toBeUndefined();
  }
});
it('refuses file/part MIME/custom/dynamic/mixed/framing options rather than changing their meaning', () => {
  for (const row of [
    { key: 'f', type: 'file', src: '/etc/private' },
    { key: 'f', value: 'x', contentType: 'text/html' },
    { key: 'f', type: 'text', src: null },
    { key: 'f', value: '{{$randomInt}}' },
    { key: 'f', value: '{{user.name}}' },
    { key: 'f', value: 'x', disabled: 'yes' },
    { key: 'x', value: 'y', unknown: 1 },
  ])
    expect(() => fromPostman(input('formdata', [row]))).toThrow();
  for (const extra of [{ raw: 'ignored' }, { options: { custom: 1 } }, { disabled: 'true' }])
    expect(() => fromPostman(input('urlencoded', [], extra))).toThrow();
  for (const key of ['Content-Length', 'Transfer-Encoding', 'Content-Type'])
    expect(() => fromPostman(input('formdata', [], {}, [{ key, value: 'value' }]))).toThrow();
  expect(() =>
    fromPostman(input('formdata', Array(1001).fill({ key: 'x', value: 'y' }))),
  ).toThrow();
});
