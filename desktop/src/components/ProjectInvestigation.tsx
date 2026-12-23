import { useEffect, useRef, useState } from 'react';
import { command } from '../lib/bridge';
import { sourceRequestDraft, SourceRoute } from '../lib/source-draft';
type Investigation = {
  engine: string;
  sourceEngine: string;
  routes: (SourceRoute & {
    evidenceIndex: number;
    missingEvidence: string[];
    suggestedChecks: string[];
    reviewBeforeSend: string[];
    testDraft: { note: string };
  })[];
  selectionCoverage?: unknown;
  limits: string[];
};
export function ProjectInvestigation({
  report,
  onDraft,
}: {
  report: string;
  onDraft: (s: string) => void;
}) {
  const [result, setResult] = useState<Investigation>(),
    [base, setBase] = useState(''),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    generation = useRef(0);
  useEffect(() => {
    generation.current++;
    setResult(undefined);
    setNotice('');
  }, [report]);
  return (
    <section className="project-investigation">
      <h4>Python project investigation</h4>
      <p>
        Use this exact reviewed static report to connect route evidence,missing auth/input details
        and placeholder tests. No new files read,source execution,network,model or editor changes.
        Chat disclosure remains a separate checkbox and exact model payload review.
      </p>
      <button
        disabled={busy}
        onClick={async () => {
          const g = generation.current;
          setBusy(true);
          try {
            const r = await command<Investigation>('inspect_reviewed_project', { report });
            if (g === generation.current) {
              setResult(r);
              setNotice('Local Python investigation ready. No model call or request sent.');
            }
          } catch (e) {
            if (g === generation.current) setNotice(String(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        Investigate reviewed project locally
      </button>
      {result && (
        <>
          <p>
            {result.routes.length} static route candidates. Source engine: {result.sourceEngine}.
            Not complete project/deployed-route proof.
          </p>
          <label>
            Reviewed project investigation
            <textarea
              aria-label="Reviewed Python project investigation"
              readOnly
              value={JSON.stringify(result, null, 2)}
            />
          </label>
          <label>
            Explicit base URL for route draft
            <input
              aria-label="Project draft base URL"
              value={base}
              onChange={(e) => setBase(e.target.value)}
              placeholder="http://localhost:8000"
            />
          </label>
          {result.routes.map((r, i) => (
            <article key={i}>
              <strong>
                {r.method} {r.path}
              </strong>
              <p>
                {r.file || 'Reviewed snippet'}:{r.line} {r.function}
              </p>
              <small>{r.confidence}</small>
              <p>Missing evidence: {r.missingEvidence.join('; ')}</p>
              <details>
                <summary>Review before a request/test draft</summary>
                {r.reviewBeforeSend.map((s, j) => (
                  <p key={j}>{s}</p>
                ))}
                <p>Suggested checks,not generated expectations: {r.suggestedChecks.join('; ')}</p>
                <p>{r.testDraft.note}</p>
              </details>
              <button
                disabled={!base}
                onClick={() => {
                  try {
                    onDraft(JSON.stringify(sourceRequestDraft(r, base), null, 2));
                    setNotice(
                      'Route request and placeholder test prepared for separate exact editor review. Nothing applied,saved or sent.',
                    );
                  } catch (e) {
                    setNotice(String(e));
                  }
                }}
              >
                Prepare route and test draft {i + 1}
              </button>
            </article>
          ))}
        </>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
