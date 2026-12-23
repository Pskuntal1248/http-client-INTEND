import { useState } from 'react';
import { Extension, validateExtensions } from '../types';
export function ExtensionsEditor({
  value,
  onChange,
  disabled,
}: {
  value: Extension[];
  onChange: (v: Extension[]) => void;
  disabled: boolean;
}) {
  const [draft, setDraft] = useState(JSON.stringify(value, null, 2)),
    [message, setMessage] = useState('');
  return (
    <details className="info-box folder-defaults-editor">
      <summary>Declarative extension packs</summary>
      <p>
        Bounded data-only extensions, not executable plugins. No JavaScript/JAR loading,
        file/network/process access, scripts, timers or plugin marketplace. Packs define
        uuid/timestamp/sha256 template tags and literal auth-header templates. Values are saved
        plaintext; never paste credentials. Auth headers require {'{{authSecret}}'}, supplied by the
        request's session Secret. Other placeholders use environment/session values. Auth only for
        HTTP/GraphQL. Review every header and input before applying.
      </p>
      <p>
        Tag syntax: {'{{plugin.pack_id.tag_name}}'}. Example:{' '}
        {JSON.stringify([
          {
            id: 'custom',
            name: 'Custom headers',
            tags: [{ name: 'nonce', kind: 'uuid' }],
            authHeaders: [{ name: 'X-Custom-Auth', value: 'Token {{authSecret}}' }],
          },
        ])}
      </p>
      <label>
        Extension packs JSON
        <textarea
          aria-label="Extension packs JSON"
          className="code-editor"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
      </label>
      <button
        disabled={disabled}
        onClick={() => {
          try {
            if (new TextEncoder().encode(draft).length > 65536)
              throw Error('Extensions exceed64 KB');
            const parsed = JSON.parse(draft);
            validateExtensions(parsed);
            if (
              !window.confirm(
                'Apply these reviewed data-only extensions? Auth templates can send session credentials in the defined headers when selected. sha256 tag inputs may use environment/session values. No request runs now. Save workspace to keep packs.',
              )
            )
              return;
            onChange(parsed);
            setMessage(
              'Extension packs applied to editor. No request sent. Save workspace to keep them.',
            );
          } catch (e) {
            setMessage(String(e));
          }
        }}
      >
        Apply reviewed extension packs
      </button>
      {disabled && <p>Stop requests, runner and assistant before changing extensions.</p>}
      {message && <p role="status">{message}</p>}
    </details>
  );
}
