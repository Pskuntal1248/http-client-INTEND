import { useState } from 'react';
import { X, Plus, File, ChevronDown, ChevronRight, AlertCircle, Check } from 'lucide-react';
// Isolated design examples. Does not compose, send or persist real requests.
export function WorkflowPreview({ onClose }: { onClose: () => void }) {
  const [page, setPage] = useState('request'),
    [mode, setMode] = useState('Form data'),
    [rows, setRows] = useState(3),
    [source, setSource] = useState(false),
    [tree, setTree] = useState(true),
    [compare, setCompare] = useState(false);
  return (
    <div className="modal-backdrop workflow-backdrop">
      <section
        className="workflow-preview"
        role="dialog"
        aria-label="Request and response design preview"
      >
        <header>
          <div>
            <span className="eyebrow">DESIGN PREVIEW · NONPRIVATE FIXTURE · NO REQUESTS SENT</span>
            <h2>Build clearly. Inspect precisely.</h2>
          </div>
          <button title="Close workflow preview" className="icon" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="workflow-switch tabs">
          <button className={page === 'request' ? 'active' : ''} onClick={() => setPage('request')}>
            Request building
          </button>
          <button
            className={page === 'response' ? 'active' : ''}
            onClick={() => setPage('response')}
          >
            Response inspection
          </button>
          <span>PROPOSED WORKFLOW</span>
        </div>
        <div className="workflow-url">
          <strong>{page === 'request' ? 'POST' : 'GET'}</strong>
          <code>{page === 'request' ? '{{BASE_URL}}/assets' : '{{BASE_URL}}/projects'}</code>
          <span>Local fixture · not connected</span>
        </div>
        {page === 'request' ? (
          <>
            <div className="workflow-options tabs">
              <button>Params</button>
              <button>
                Headers <small>2</small>
              </button>
              <button className="active">Body</button>
              <button>Auth</button>
              <button>Tests</button>
              <button>Captures</button>
              <button>Docs</button>
            </div>
            <div className="workflow-body-grid">
              <main>
                <div className="workflow-toolbar">
                  <div className="mode-switch">
                    {['Raw JSON', 'URL encoded', 'Form data'].map((m) => (
                      <button
                        className={mode === m ? 'selected' : ''}
                        key={m}
                        onClick={() => setMode(m)}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <small>EXAMPLE COPY ONLY</small>
                </div>
                {mode === 'Form data' ? (
                  <>
                    <div className="form-head">
                      <span>FIELD</span>
                      <span>TYPE</span>
                      <span>VALUE</span>
                      <span />
                    </div>
                    {Array.from({ length: rows }, (_, i) => (
                      <div className="form-line" key={i}>
                        <input
                          aria-label={`Fixture field ${i + 1}`}
                          defaultValue={['title', 'attachment', 'account_id'][i] || ''}
                          placeholder="Field name"
                        />
                        <button>
                          {i === 1 ? 'File' : 'Text'}
                          <ChevronDown size={11} />
                        </button>
                        {i === 1 ? (
                          <div className="fixture-file">
                            <File size={14} />
                            <span>
                              demo-spec.pdf <small>24 KB · fixture</small>
                            </span>
                          </div>
                        ) : (
                          <input
                            aria-label={`Fixture value ${i + 1}`}
                            defaultValue={['API reference', '', '{{ACCOUNT_ID}}'][i] || ''}
                            placeholder="Value or {{VARIABLE}}"
                          />
                        )}
                        <button
                          title={`Remove example row ${i + 1}`}
                          className="icon"
                          onClick={() => setRows(Math.max(0, rows - 1))}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                    <button className="text-button" onClick={() => setRows(rows + 1)}>
                      <Plus size={13} />
                      Add example field
                    </button>
                    <p className="workflow-note">
                      Let the engine generate the multipart boundary. File bytes stay local until an
                      explicit send.
                    </p>
                  </>
                ) : mode === 'Raw JSON' ? (
                  <pre className="workflow-json">
                    {'{\n  "title": "API reference",\n  "account_id": "{{ACCOUNT_ID}}"\n}'}
                  </pre>
                ) : (
                  <>
                    <div className="form-head">
                      <span>FIELD</span>
                      <span>TYPE</span>
                      <span>VALUE</span>
                    </div>
                    <div className="encoded-line">
                      <span>title</span>
                      <span>Text</span>
                      <code>API reference</code>
                    </div>
                    <div className="encoded-line">
                      <span>account_id</span>
                      <span>Text</span>
                      <code>{'{{ACCOUNT_ID}}'}</code>
                    </div>
                    <p className="workflow-note">
                      Encoded preview: title=API%20reference&amp;account_id=demo-account-042
                    </p>
                  </>
                )}
              </main>
              <aside>
                <h3>Before sending</h3>
                <div className="resolved-header">
                  <Check size={13} />
                  <span>2 variables resolved</span>
                </div>
                <button className="variable-source" onClick={() => setSource(!source)}>
                  <div>
                    <code>BASE_URL</code>
                    <small>Environment · Development</small>
                  </div>
                  {source ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </button>
                {source && (
                  <p className="source-detail">
                    https://api.example.test
                    <br />
                    Workspace default overridden by Development.
                  </p>
                )}
                <div className="variable-source">
                  <div>
                    <code>ACCOUNT_ID</code>
                    <small>Environment · Development</small>
                  </div>
                </div>
                <div className="unresolved-example">
                  <AlertCircle size={14} />
                  <div>
                    <strong>Unresolved variable state</strong>
                    <p>
                      If a referenced variable is missing, identify its field and block send. Never
                      substitute an empty value silently.
                    </p>
                  </div>
                </div>
                <small>
                  Planned: resolved URL, headers and body must come from the same engine serializer
                  as Send.
                </small>
              </aside>
            </div>
          </>
        ) : (
          <>
            <div className="fixture-response-meta">
              <strong>200 OK</strong>
              <span>48 ms</span>
              <span>482 B</span>
              <span>Example run · Today 10:42</span>
            </div>
            <div className="workflow-options tabs">
              <button className="active">Body</button>
              <button>Headers</button>
              <button>
                Tests <small>3/3</small>
              </button>
              <button>Timeline</button>
              <button>Assistant</button>
            </div>
            <div className="response-design-toolbar">
              <div className="mode-switch">
                <button className={!compare ? 'selected' : ''} onClick={() => setCompare(false)}>
                  Tree
                </button>
                <button className={compare ? 'selected' : ''} onClick={() => setCompare(true)}>
                  Compare runs
                </button>
              </div>
              <label>
                JSONPath{' '}
                <input aria-label="Fixture JSONPath expression" readOnly value="$.data[*].status" />
              </label>
              <span>2 matches · example</span>
            </div>
            <div className="response-design-layout">
              <main>
                {compare ? (
                  <>
                    <div className="comparison-head">
                      <span>Previous · 10:36</span>
                      <span>Current · 10:42</span>
                    </div>
                    <div className="comparison-row">
                      <code>data[1].status</code>
                      <div>
                        <span>"pending"</span>
                        <ChevronRight size={14} />
                        <strong>"active"</strong>
                      </div>
                    </div>
                    <p className="workflow-note">
                      1 changed value. Same request and environment. This is a fixture diff, not a
                      live run comparison.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="json-breadcrumb">
                      $ <ChevronRight size={11} /> data <ChevronRight size={11} /> [1]{' '}
                      <ChevronRight size={11} /> status
                    </div>
                    <div className="json-tree">
                      <button onClick={() => setTree(!tree)}>
                        {tree ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        <strong>data</strong>
                        <small>Array · 2 items</small>
                      </button>
                      {tree && (
                        <>
                          <div className="tree-object">
                            <span>[0]</span>
                            <code>id: "prj_001"</code>
                            <code>name: "INTEND Workspace"</code>
                            <code>status: "active"</code>
                          </div>
                          <div className="tree-object">
                            <span>[1]</span>
                            <code>id: "prj_002"</code>
                            <code>name: "Payments Sandbox"</code>
                            <code className="selected-json">status: "active"</code>
                          </div>
                        </>
                      )}
                    </div>
                  </>
                )}
              </main>
              <aside>
                <h3>Inspect a value</h3>
                <span className="eyebrow">PATH</span>
                <code>$.data[1].status</code>
                <span className="eyebrow">VALUE · STRING</span>
                <strong>"active"</strong>
                <small>Proposed actions</small>
                <button disabled>Copy path</button>
                <button disabled>Add assertion</button>
                <button disabled>Capture to session variable</button>
                <p className="workflow-note">
                  XPath appears for XML only. Binary or truncated responses must not pretend to
                  support structured filtering.
                </p>
              </aside>
            </div>
          </>
        )}
        <footer>
          <p>
            {page === 'request'
              ? 'Editable fixture rows and mode previews. Files are not read, and no request is composed or sent.'
              : 'Interactive example tree and comparison. JSONPath is illustrative, not an implemented query engine.'}
          </p>
          <span>Frontend proposal · Java integration pending</span>
        </footer>
      </section>
    </div>
  );
}
