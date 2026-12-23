/** Validate JSON, then change only whitespace outside strings. */
export function formatJsonBody(text: string): string {
  JSON.parse(text);
  const tokens = text.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/gs);
  const output: string[] = [];
  let depth = 0;
  let previous = '';
  let addedWhitespace = 0;
  const limit = 2 * 1024 * 1024;
  const line = () => {
    addedWhitespace += 1 + 2 * depth;
    if (addedWhitespace > limit) throw Error('Formatted body would exceed 2 MB.');
    return '\n' + '  '.repeat(depth);
  };
  for (const [token] of tokens) {
    if (token === '}' || token === ']') {
      depth--;
      if (previous !== '{' && previous !== '[') output.push(line());
    } else if (previous === '{' || previous === '[' || previous === ',') {
      output.push(line());
    }
    output.push(token);
    if (token === '{' || token === '[') depth++;
    if (token === ':') output.push(' ');
    previous = token;
  }
  const formatted = output.join('');
  if (new TextEncoder().encode(formatted).byteLength > limit)
    throw Error('Formatted body would exceed 2 MB.');
  return formatted;
}
