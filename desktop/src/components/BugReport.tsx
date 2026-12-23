import { command } from '../lib/bridge';
import { privateReproductionScript } from '../lib/private-reproduction';
import type { PrivateReproduction } from '../lib/private-reproduction';
import type { Environment, Extension } from '../types';
import { useState, useEffect, useRef } from 'react';
import type { ApiRequest, Run } from '../types';
import { bugReport, reproductionScript } from '../lib/bug-report';
export function BugReport({
  request,
  run,
  environment,
  extensions,
}: {
  request: ApiRequest;
  run: Run;
  environment: Environment;
  extensions: Extension[];
}) {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const [privateSnapshot, setPrivateSnapshot] = useState<PrivateReproduction | null>(null),
    [reviewedPrivate, setReviewedPrivate] = useState(false),
    [busy, setBusy] = useState(false);
  const [script, setScript] = useState('');
  const [expected, setExpected] = useState(''),
    [steps, setSteps] = useState(''),
    [draft, setDraft] = useState(''),
    [notice, setNotice] = useState('');
  return (
    <details className="info-box bug-report">
      <summary>Prepare bug report</summary>
      <p>
        Local draft from this matching completed response. No model, send or save. Raw response,
        credentials and environment values are excluded. Names, paths and your notes may still be
        private. The redacted request template needs local re-entry before reproduction.
      </p>
      <label>
        Expected behavior
        <textarea
          aria-label="Bug expected behavior"
          maxLength={4000}
          value={expected}
          onChange={(e) => {
            setExpected(e.target.value);
            setDraft('');
          }}
        />
      </label>
      <label>
        Reproduction steps
        <textarea
          aria-label="Bug reproduction steps"
          maxLength={8000}
          value={steps}
          onChange={(e) => {
            setSteps(e.target.value);
            setDraft('');
          }}
        />
      </label>
      <button
        onClick={() => {
          try {
            setDraft(bugReport(request, run, expected, steps));
            setNotice('Review the entire report before downloading or sharing.');
          } catch (e) {
            setNotice(String(e));
          }
        }}
      >
        Prepare bug report draft
      </button>
      {draft && (
        <>
          <label>
            Review bug report
            <textarea
              aria-label="Review bug report"
              style={{ minHeight: 280 }}
              value={draft}
              maxLength={64000}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <button
            onClick={() => {
              const url = URL.createObjectURL(
                new Blob([draft], { type: 'text/markdown;charset=utf-8' }),
              );
              const a = document.createElement('a');
              a.href = url;
              a.download = 'api-bug-report.md';
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
              setNotice('Reviewed report downloaded. Nothing sent or saved to the workspace.');
            }}
          >
            Download reviewed bug report
          </button>
        </>
      )}
      <p>
        Optional Python3 companion is runnable only after local private URL/header/body re-entry. No
        traffic by generation/download; execution requires --send. Forms require local ordered
        resolved text rows in REPRO_FORM_FILE; no field values are embedded. No files,template
        expansion,redirects/retries/cookies/certificates/proxy reconstruction.
      </p>
      <button
        onClick={() => {
          try {
            setScript(reproductionScript(request, run));
            setNotice(
              'Review the complete Python companion. Private values must be entered locally, not embedded here.',
            );
          } catch (e) {
            setScript('');
            setNotice(String(e));
          }
        }}
      >
        Prepare runnable companion
      </button>
      {script && (
        <>
          <label>
            Review runnable companion
            <textarea
              aria-label="Review runnable companion"
              style={{ minHeight: 280 }}
              value={script}
              onChange={(e) => setScript(e.target.value)}
            />
          </label>
          <button
            onClick={() => {
              const url = URL.createObjectURL(
                new Blob([script], { type: 'text/x-python;charset=utf-8' }),
              );
              const a = document.createElement('a');
              a.href = url;
              a.download = 'reproduce-api.py';
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
          >
            Download reviewed runnable companion
          </button>
        </>
      )}
      <hr />
      <h3>Private exact-request reproduction</h3>
      <p>
        Opt in to retention before an explicit Send. Then review the retained resolved URL,
        credentials, headers and encoded body below. This is private data, not a redacted report. No
        response body or workspace is included. Application-level snapshot only, not full
        server/session/TLS state. Cookies, certificates, proxies, files and generated/challenge auth
        are unsupported. No automatic replay or upload.
      </p>
      <button
        disabled={busy}
        onClick={async () => {
          setPrivateSnapshot(null);
          setReviewedPrivate(false);
          setBusy(true);
          try {
            const snapshot = await command<PrivateReproduction>('prepare_reproduction', {
              id: run.id,
              request,
              environment,
              extensions,
            });
            if (!alive.current) return;
            setPrivateSnapshot(snapshot);
            setNotice('Private snapshot in memory only. Review decoded body and every field.');
          } catch (e) {
            setNotice(String(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        Review retained private reproduction
      </button>
      {privateSnapshot && (
        <>
          <label>
            Private request snapshot
            <textarea
              aria-label="Private request snapshot"
              readOnly
              style={{ minHeight: 280 }}
              value={JSON.stringify(privateSnapshot, null, 2)}
            />
          </label>
          <label>
            Decoded private request body
            <textarea
              aria-label="Decoded private request body"
              readOnly
              style={{ minHeight: 120 }}
              value={(() => {
                try {
                  return new TextDecoder('utf-8', { fatal: true }).decode(
                    Uint8Array.from(atob(privateSnapshot.bodyBase64), (c) => c.charCodeAt(0)),
                  );
                } catch {
                  return '[Binary body: review Base64 above. Do not approve if you cannot inspect it.]';
                }
              })()}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={reviewedPrivate}
              onChange={(e) => setReviewedPrivate(e.target.checked)}
            />
            I reviewed this exact private snapshot, including credentials and body. Save it locally,
            not for sharing.
          </label>
          <button
            disabled={!reviewedPrivate || busy}
            onClick={async () => {
              setBusy(true);
              try {
                const fresh = await command<PrivateReproduction>('prepare_reproduction', {
                  id: run.id,
                  request,
                  environment,
                  extensions,
                });
                if (!alive.current) return;
                if (JSON.stringify(fresh) !== JSON.stringify(privateSnapshot))
                  throw Error('Snapshot changed. Review again.');
                const url = URL.createObjectURL(
                  new Blob([privateReproductionScript(fresh)], {
                    type: 'text/x-python;charset=utf-8',
                  }),
                );
                const a = document.createElement('a');
                a.href = url;
                a.download = 'PRIVATE-reproduce-api.py';
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                setNotice(
                  'Private runnable file downloaded. Nothing sent. Python3 --send can change server data; credentials may expire.',
                );
              } catch (e) {
                setPrivateSnapshot(null);
                setNotice(String(e));
              } finally {
                setReviewedPrivate(false);
                setBusy(false);
              }
            }}
          >
            Download reviewed private reproduction
          </button>
          <button
            onClick={() => {
              setPrivateSnapshot(null);
              setReviewedPrivate(false);
            }}
          >
            Dismiss private preview
          </button>
          <button
            onClick={async () => {
              try {
                await command('discard_reproduction', { id: run.id });
                setPrivateSnapshot(null);
                setReviewedPrivate(false);
                setNotice(
                  'Retained private snapshot discarded. Downloaded files, if any, must be deleted separately.',
                );
              } catch (e) {
                setNotice(String(e));
              }
            }}
          >
            Discard retained private snapshot
          </button>
        </>
      )}
      <p role="status">{notice}</p>
    </details>
  );
}
