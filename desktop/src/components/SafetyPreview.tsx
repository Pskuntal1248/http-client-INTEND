import { useState } from 'react';
import { X, Check, AlertCircle, ChevronRight } from 'lucide-react';

// Design-only fixture. Deliberately isolated from model, export and workspace paths.
export function SafetyPreview({
  kind,
  onClose,
}: {
  kind: 'context' | 'export';
  onClose: () => void;
}) {
  const [tab, setTab] = useState('payload'),
    [redacted, setRedacted] = useState(false),
    [reviewed, setReviewed] = useState(false),
    [ready, setReady] = useState(false);
  const context = kind === 'context';
  const payload = JSON.stringify(
    context
      ? {
          destination: 'api.openai.com/v1/chat/completions',
          model: 'your-selected-model',
          prompt: 'Explain this 401 response.',
          request: {
            method: 'GET',
            url: 'https://api.example.test/projects/[redacted]',
            headers: { Accept: 'application/json', Authorization: '[omitted]' },
            body: '[not included]',
          },
          response: {
            status: 401,
            body: { error: 'Token expired', account: redacted ? '[redacted]' : 'demo-account-042' },
          },
          tools: {
            allowed: ['reviewed request summary', 'reviewed response summary'],
            networkRequests: false,
            workspaceSearch: false,
          },
        }
      : {
          version: 1,
          name: 'Demo project',
          requests: [
            {
              name: 'List projects',
              url: redacted
                ? 'https://api.example.test/projects/{{ACCOUNT_ID}}'
                : 'https://api.example.test/projects/demo-account-042',
              headers: [
                {
                  key: 'X-Demo-Credential',
                  value: redacted ? '{{DEMO_CREDENTIAL}}' : 'fixture-token-not-a-real-secret',
                },
              ],
              body: '[excluded by export policy]',
            },
          ],
          savedResponses: '[not included]',
          environment: { ACCOUNT_ID: '', DEMO_CREDENTIAL: '' },
        },
    null,
    2,
  );
  return (
    <div className="modal-backdrop safety-backdrop">
      <section
        className="safety-preview"
        role="dialog"
        aria-modal="true"
        aria-label={context ? 'AI context design preview' : 'Export check design preview'}
      >
        <header>
          <div>
            <span className="eyebrow">DESIGN PREVIEW · NONPRIVATE FIXTURE</span>
            <h2>{context ? 'Review what leaves your machine' : 'Review before you export'}</h2>
          </div>
          <button className="icon" title="Close safety preview" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <p className="safety-lede">
          {context
            ? 'Proposed flow: inspect the destination, prompt and every context field before a model call.'
            : 'Proposed flow: check the exact export copy, resolve candidate credentials, then review the file.'}
        </p>
        <div className="safety-steps">
          <span className="complete">
            <Check size={12} /> Prepare copy
          </span>
          <ChevronRight size={12} />
          <span className="current">Review {context ? 'context' : 'findings'}</span>
          <ChevronRight size={12} />
          <span>{context ? 'Approve this snapshot' : 'Download locally'}</span>
        </div>
        <div className="safety-grid">
          <aside>
            <div className="safety-summary">
              <span className="eyebrow">{context ? 'DESTINATION' : 'EXPORT SCOPE'}</span>
              <strong>{context ? 'OpenAI · selected by you' : 'intend-workspace.json'}</strong>
              <p>
                {context ? 'api.openai.com · HTTPS' : 'Local file only. No upload or Git push.'}
              </p>
              <small>
                {context
                  ? 'Model: your-selected-model\nUp to 4 calls. Provider pricing applies.'
                  : '1 request · 1 environment\nSaved responses excluded'}
              </small>
            </div>
            <h3>{context ? 'Included in this snapshot' : 'Candidate findings'}</h3>
            {context ? (
              <>
                <p className="scope-row">
                  <Check size={13} /> Prompt and request summary
                </p>
                <p className="scope-row">
                  <Check size={13} /> Completed JSON response
                </p>
                <p className="scope-row muted">
                  Not included: auth, request body, environment values, other requests.
                </p>
                <div className="candidate">
                  <AlertCircle size={15} />
                  <div>
                    <strong>One ordinary field needs a look</strong>
                    <p>Response · account</p>
                    <small>Not a detected credential. It may still be private.</small>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="candidate">
                  <AlertCircle size={15} />
                  <div>
                    <strong>{redacted ? 'Replaced in export copy' : 'Possible credential'}</strong>
                    <p>Request → headers → X-Demo-Credential</p>
                    <small>Matched a credential-like field name. Not confirmed.</small>
                  </div>
                </div>
                <div className="candidate">
                  <AlertCircle size={15} />
                  <div>
                    <strong>
                      {redacted ? 'Replaced in export copy' : 'Possible private identifier'}
                    </strong>
                    <p>Request → URL path</p>
                    <small>Review manually. A path can identify an account.</small>
                  </div>
                </div>
              </>
            )}
            <button
              className="safety-redact"
              disabled={redacted}
              onClick={() => {
                setRedacted(true);
                setReviewed(false);
                setTab('changes');
              }}
            >
              {redacted
                ? 'Changes added to preview'
                : context
                  ? 'Redact account field'
                  : 'Replace candidates with variables'}
            </button>
            <small className="copy-only">
              Changes affect this example copy only. Original request stays unchanged.
            </small>
          </aside>
          <main>
            <nav className="tabs safety-tabs">
              <button
                className={tab === 'payload' ? 'active' : ''}
                onClick={() => setTab('payload')}
              >
                {context ? 'Outbound payload' : 'Export file'}
              </button>
              <button
                className={tab === 'changes' ? 'active' : ''}
                onClick={() => setTab('changes')}
              >
                Changes {redacted ? (context ? '1' : '2') : ''}
              </button>
              <span>{context ? 'READ ONLY' : 'LOCAL COPY'}</span>
            </nav>
            {tab === 'payload' ? (
              <pre className="safety-code">{payload}</pre>
            ) : (
              <div className="safety-diff">
                <h3>{redacted ? 'Review proposed replacements' : 'No manual replacements yet'}</h3>
                {redacted ? (
                  <>
                    <div className="diff-old">
                      −{' '}
                      {context
                        ? 'response.body.account: demo-account-042'
                        : 'URL path: demo-account-042\nX-Demo-Credential: fixture-token-not-a-real-secret'}
                    </div>
                    <div className="diff-new">
                      +{' '}
                      {context
                        ? 'response.body.account: [redacted]'
                        : 'URL path: {{ACCOUNT_ID}}\nX-Demo-Credential: {{DEMO_CREDENTIAL}}'}
                    </div>
                    <p>
                      {context
                        ? 'Only the reviewed payload changes. The response on your machine stays unchanged.'
                        : 'Variable values remain empty in the export.'}
                    </p>
                  </>
                ) : (
                  <p>Inspect the payload, or choose a replacement from the findings.</p>
                )}
              </div>
            )}
          </main>
        </div>
        <div className="safety-limits">
          <AlertCircle size={15} />
          <p>
            {context
              ? 'Review is not a guarantee of privacy. Free-text prompts, paths and ordinary values can contain private data. Any context or provider change must invalidate approval.'
              : 'Candidate checks can miss secrets or flag harmless values. This example covers URLs, headers and bodies; saved responses are excluded, not scanned. Binary files, archives and encoded values need separate review.'}
          </p>
        </div>
        <footer>
          <div>
            <label>
              <input
                type="checkbox"
                checked={reviewed}
                onChange={(e) => setReviewed(e.target.checked)}
              />
              I reviewed this example{' '}
              {context ? 'payload and destination' : 'export copy and detector limits'}.
            </label>
            <small>
              {ready
                ? 'Example approved. Nothing was sent or downloaded.'
                : 'Prototype only. No scanner, model call or download runs here.'}
            </small>
          </div>
          <button
            disabled={!reviewed}
            onClick={() => {
              setReady(true);
              setTab('payload');
            }}
          >
            {context ? 'Preview approval state' : 'Preview ready-to-download state'}
          </button>
        </footer>
      </section>
    </div>
  );
}
