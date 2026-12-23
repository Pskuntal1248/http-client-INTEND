import { ApiRequest, pair, sensitive } from '../types';
/** Declarative text rows only. No script, file access or Postman dynamic variable execution. */
export function postmanForm(r: ApiRequest, body: Record<string, any>): void {
  const multipart = body.mode === 'formdata',
    rows = body[body.mode];
  if (!Array.isArray(rows) || rows.length > 1000)
    throw Error('Postman form needs at most1000explicit text rows;manual migration required');
  if (
    Object.keys(body).some((k) => !['mode', body.mode, 'disabled', 'options'].includes(k)) ||
    (body.options && Object.keys(body.options).length)
  )
    throw Error('Postman mixed form body/options need manual migration');
  const text = (value: string) => {
    if (
      value.includes('{%') ||
      value.replace(/\{\{[A-Za-z_][A-Za-z0-9_]*\}\}/g, '').match(/\{\{|\}\}/)
    )
      throw Error(
        'Postman form supports simple identifier variable references only;dynamic/nested expressions need manual migration',
      );
    return value;
  };
  r.form = rows.map((row: any) => {
    if (
      !row ||
      typeof row !== 'object' ||
      Array.isArray(row) ||
      Object.keys(row).some(
        (k) =>
          !['key', 'value', 'disabled', 'description', ...(multipart ? ['type'] : [])].includes(k),
      ) ||
      typeof row.key !== 'string' ||
      (row.value !== undefined && typeof row.value !== 'string') ||
      (row.disabled !== undefined && typeof row.disabled !== 'boolean') ||
      (multipart && row.type !== undefined && row.type !== 'text') ||
      row.key.length > 500 ||
      (row.value ?? '').length > 65536
    )
      throw Error(
        'Postman form supports bounded text rows only;files,part MIME and custom options need manual migration',
      );
    return {
      ...pair(),
      key: text(row.key),
      value: text(row.value ?? ''),
      enabled: row.disabled !== true,
      secret: sensitive(row.key),
    };
  });
  const active = r.headers.filter((h) => h.enabled);
  if (active.some((h) => /^(content-length|transfer-encoding)$/i.test(h.key)))
    throw Error('Postman form transport framing headers need manual migration');
  if (
    active.some(
      (h) =>
        h.key.toLowerCase() === 'content-type' &&
        (multipart || h.value.toLowerCase() !== 'application/x-www-form-urlencoded'),
    )
  )
    throw Error(
      'Postman form Content-Type conflicts with generated form encoding/boundary;manual migration required',
    );
  r.bodyMode = multipart ? 'multipart' : 'urlencoded';
  r.body = '';
}
