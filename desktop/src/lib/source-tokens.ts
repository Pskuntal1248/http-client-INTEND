export type SourceToken = {
  text: string;
  kind: 'plain' | 'comment' | 'string' | 'keyword' | 'number';
};
const keywords = new Set(
  'abstract async await boolean break case catch class const continue def delete do else enum export extends false final finally for from function if implements import in instanceof interface let new None null package pass private protected public raise return self static String super switch this throw throws true try type typeof var void while with yield False True'.split(
    ' ',
  ),
);
/** Local lexical hints only. Never parses/runs source or emits HTML. */
export function sourceTokens(text: string, name: string): SourceToken[] {
  if (text.length > 65536) return [{ text, kind: 'plain' }];
  const ext = name.split('.').pop()?.toLowerCase() || '';
  if (
    ![
      'py',
      'java',
      'js',
      'jsx',
      'ts',
      'tsx',
      'json',
      'rs',
      'go',
      'c',
      'cpp',
      'h',
      'css',
      'sh',
      'rb',
      'yaml',
      'yml',
      'toml',
    ].includes(ext)
  )
    return [{ text, kind: 'plain' }];
  const hash = ['py', 'sh', 'rb', 'yaml', 'yml', 'toml'].includes(ext),
    out: SourceToken[] = [];
  let i = 0;
  const add = (end: number, kind: SourceToken['kind']) => {
    const value = text.slice(i, end);
    if (out.length && out[out.length - 1].kind === kind) out[out.length - 1].text += value;
    else out.push({ text: value, kind });
    i = end;
  };
  while (i < text.length) {
    const ch = text[i],
      next = text[i + 1];
    if ((hash && ch === '#') || (!hash && ch === '/' && next === '/')) {
      let end = text.indexOf('\n', i);
      add(end < 0 ? text.length : end, 'comment');
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      add(end < 0 ? text.length : end + 2, 'comment');
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      const triple = ext === 'py' && text.slice(i, i + 3) === ch.repeat(3),
        delimiter = triple ? ch.repeat(3) : ch;
      let end = i + delimiter.length;
      while (end < text.length) {
        if (text[end] === '\\') {
          end = Math.min(text.length, end + 2);
          continue;
        }
        if (text.slice(end, end + delimiter.length) === delimiter) {
          end += delimiter.length;
          break;
        }
        end++;
      }
      add(end, 'string');
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let end = i + 1;
      while (end < text.length && /[A-Za-z0-9_$]/.test(text[end])) end++;
      add(end, keywords.has(text.slice(i, end)) ? 'keyword' : 'plain');
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let end = i + 1;
      while (end < text.length && /[0-9a-fA-FxX_.]/.test(text[end])) end++;
      add(end, 'number');
      continue;
    }
    add(i + 1, 'plain');
  }
  return out;
}
