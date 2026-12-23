/** Local, value-free heuristics. No decoding, entropy claim or remote validation. */
export type ContentReview = {
  source: 'request' | 'response';
  state: 'checked' | 'limited';
  fieldsChecked: number;
  jsonChecked: boolean;
  codes: string[];
};
const MAX = 262144,
  MAX_FIELDS = 2000,
  MAX_NODES = 10000;
const credentialName =
  /^(?:password|passwd|pwd|secret|client_secret|api[_-]?key|access[_-]?token|refresh[_-]?token|authorization|private[_-]?key|session[_-]?(?:id|token))$/i;
const personalName =
  /^(?:ssn|social[_-]?security[_-]?(?:number)?|credit[_-]?card|card[_-]?number|cvv|cvc|date[_-]?of[_-]?birth|dob)$/i;
export function reviewContent(
  source: ContentReview['source'],
  body: string,
  fields: { key: string; value: string; enabled: boolean }[],
): ContentReview {
  const codes = new Set<string>();
  let limited = false,
    fieldsChecked = 0,
    budget = MAX;
  const bounded = (s: string) => {
    if (s.length > budget) {
      limited = true;
      return null;
    }
    const bytes = new TextEncoder().encode(s).length;
    if (bytes > budget) {
      limited = true;
      return null;
    }
    budget -= bytes;
    return s;
  };
  const text = (s: string) => {
    if (/-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/.test(s))
      codes.add('PRIVATE_KEY_MARKER');
    if (
      /\beyJ[A-Za-z0-9_-]{5,2048}\.[A-Za-z0-9_-]{2,4096}\.[A-Za-z0-9_-]{2,4096}(?![A-Za-z0-9_-])/.test(
        s,
      )
    )
      codes.add('JWT_SHAPE');
    if (/\bAKIA[A-Z0-9]{16}\b/.test(s)) codes.add('ACCESS_KEY_SHAPE');
  };
  const named = (k: string, v: unknown) => {
    if (v === null || v === undefined || v === '' || v === false) return;
    if (credentialName.test(k)) codes.add('CREDENTIAL_FIELD');
    if (personalName.test(k)) codes.add('SENSITIVE_FIELD');
  };
  for (const f of fields) {
    if (!f.enabled) continue;
    if (fieldsChecked >= MAX_FIELDS) {
      limited = true;
      break;
    }
    const key = bounded(f.key),
      value = bounded(f.value);
    if (key === null || value === null) continue;
    fieldsChecked++;
    named(key, value);
    text(value);
  }
  let jsonChecked = false;
  const b = bounded(body);
  if (b !== null) {
    text(b);
    if (/^\s*[\[{]/.test(b))
      try {
        const root: unknown = JSON.parse(b);
        let nodes = 0;
        const visit = (v: unknown, depth: number) => {
          if (++nodes > MAX_NODES || depth > 32) {
            limited = true;
            return;
          }
          if (Array.isArray(v)) {
            for (const x of v) {
              if (nodes >= MAX_NODES) {
                limited = true;
                break;
              }
              visit(x, depth + 1);
            }
          } else if (v && typeof v === 'object')
            for (const [k, x] of Object.entries(v)) {
              if (nodes >= MAX_NODES) {
                limited = true;
                break;
              }
              named(k, x);
              visit(x, depth + 1);
            }
        };
        visit(root, 0);
        jsonChecked = true;
      } catch {
        limited = true;
      }
  }
  return {
    source,
    state: limited ? 'limited' : 'checked',
    fieldsChecked,
    jsonChecked,
    codes: [...codes].sort(),
  };
}
