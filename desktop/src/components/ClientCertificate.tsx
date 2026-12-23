import { useState, useEffect, useRef } from 'react';
import { command } from '../lib/bridge';
import type { ApiRequest } from '../types';
export function ClientCertificate({
  request,
  onToggle,
  onReview,
}: {
  request: ApiRequest;
  onToggle: (b: boolean) => void;
  onReview: () => void;
}) {
  const [password, setPassword] = useState(''),
    [file, setFile] = useState<File | null>(null),
    [review, setReview] = useState<{ id: string } | null>(null),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      void command('decline_client_certificate').catch(() => {});
      void command('set_secret', { key: 'clientcert:password', value: '' }).catch(() => {});
    };
  }, []);
  return (
    <details className="info-box folder-variable-editor">
      <summary>Origin-bound TLS client certificate (session)</summary>
      <p>
        One PKCS12 private-key identity,1MB. HTTP protocol over literal HTTPS only,no proxy. Private
        file/password stay local and are not saved/exported/shared with AI. Default server trust and
        hostname validation retained. Explicit install binds request ID and exact
        scheme/host/port;path may vary. Saved opt-in without matching session identity refuses
        sends,never falls back. Clear session/project switch/restart removes identity. Not OS
        keychain or certificate enrollment. The remote server can see certificate identity in a
        later TLS handshake.
      </p>
      <label>
        PKCS12 file
        <input
          aria-label="TLS client PKCS12 file"
          type="file"
          accept=".p12,.pfx"
          disabled={busy}
          onChange={(e) => {
            setReview(null);
            setFile(e.target.files?.[0] || null);
            void command('decline_client_certificate');
          }}
        />
      </label>
      <label>
        PKCS12 password
        <input
          aria-label="TLS client PKCS12 password"
          type="password"
          autoComplete="off"
          disabled={busy}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setReview(null);
            void command('decline_client_certificate');
          }}
        />
      </label>
      <button
        disabled={busy || !file}
        onClick={async () => {
          setBusy(true);
          setReview(null);
          try {
            if (!file || file.size > 1024 * 1024) throw Error('PKCS12 bound1MB');
            const bytes = new Uint8Array(await file.arrayBuffer());
            let data = '';
            for (const b of bytes) data += String.fromCharCode(b);
            await command('set_secret', { key: 'clientcert:password', value: password });
            const r = await command<{ id: string }>('prepare_client_certificate', {
              request,
              data: btoa(data),
            });
            if (alive.current) {
              setReview(r);
              onReview();
              setPassword('');
              setNotice('Review identity/file digest and exact origin. Nothing installed or sent.');
            }
          } catch (e) {
            if (alive.current) setNotice(String(e));
          } finally {
            if (alive.current) setBusy(false);
          }
        }}
      >
        Review session client identity
      </button>
      {review && (
        <>
          <label>
            Exact identity binding
            <textarea
              aria-label="TLS client identity review"
              readOnly
              value={JSON.stringify(review, null, 2)}
            />
          </label>
          <button
            disabled={busy}
            onClick={async () => {
              try {
                await command('install_client_certificate', { id: review.id, approved: true });
                if (alive.current) {
                  setReview(null);
                  setNotice(
                    'Identity installed in project session. Opt in below before a later explicit Send. Nothing sent now.',
                  );
                }
              } catch (e) {
                if (alive.current) setNotice(String(e));
              }
            }}
          >
            Install reviewed session identity
          </button>
          <button
            onClick={() => {
              setReview(null);
              void command('decline_client_certificate');
            }}
          >
            Decline session identity
          </button>
        </>
      )}
      <label>
        <input
          aria-label="Use TLS client certificate"
          type="checkbox"
          checked={!!request.useClientCertificate}
          onChange={(e) => onToggle(e.target.checked)}
        />
        Use matching installed identity for future explicit sends (saved opt-in)
      </label>
      <button
        onClick={async () => {
          await command('remove_client_certificate', { requestId: request.id });
          if (alive.current) {
            setReview(null);
            setNotice(
              'Session identity removed. Saved opt-in unchanged,so sends will refuse until reinstalled or opt-in disabled.',
            );
          }
        }}
      >
        Remove session identity
      </button>
      <p role="status">{notice}</p>
    </details>
  );
}
