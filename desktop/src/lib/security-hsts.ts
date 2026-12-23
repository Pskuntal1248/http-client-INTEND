/** Narrow HSTS header grammar hints. No browser,transport,preload-list or certificate claims. */
export function hstsSyntax(values: string[]) {
  const codes = new Set<string>();
  if (values.length > 1) codes.add('HSTS_MULTIPLE_FIELDS');
  let unknown = false;
  for (const value of values) {
    const parts = value.split(';');
    if (parts.length > 64) {
      codes.add('HSTS_SYNTAX_INCOMPLETE');
      unknown = true;
      continue;
    }
    const seen = new Set<string>();
    let age: string | undefined,
      sub = false,
      preload = false,
      valid = true;
    for (const raw of parts) {
      const text = raw.trim();
      if (!text) continue;
      const match = /^([!#$%&'*+.^_`|~0-9A-Za-z-]+)(?:\s*=\s*(.*))?$/.exec(text);
      if (!match) {
        valid = false;
        continue;
      }
      const key = match[1].toLowerCase(),
        arg = match[2];
      if (seen.has(key)) {
        codes.add('HSTS_DUPLICATE_DIRECTIVE');
        valid = false;
      }
      seen.add(key);
      if (key === 'max-age') {
        if (arg === undefined || !/^\d{1,20}$/.test(arg)) {
          valid = false;
          if (arg && /^\d+$/.test(arg)) {
            codes.add('HSTS_SYNTAX_INCOMPLETE');
            unknown = true;
          }
        } else age = arg;
      } else if (key === 'includesubdomains' || key === 'preload') {
        if (arg !== undefined) valid = false;
        else if (key === 'includesubdomains') sub = true;
        else preload = true;
      } else {
        codes.add('HSTS_EXTENSION_UNCHECKED');
        unknown = true;
      }
    }
    if (!seen.has('max-age')) codes.add('HSTS_MAX_AGE_MISSING');
    if (!valid) codes.add('HSTS_SYNTAX_UNRESOLVED');
    if (valid && age !== undefined) {
      const seconds = BigInt(age);
      if (seconds === 0n) codes.add('HSTS_DISABLE_DIRECTIVE');
      if (preload && (!sub || seconds < 31536000n))
        codes.add('HSTS_PRELOAD_REQUIREMENTS_UNOBSERVED');
    }
  }
  return { codes: [...codes], state: unknown ? 'incomplete' : 'checked' };
}
