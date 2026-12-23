import { useState, useRef, useEffect } from 'react';
import { command } from '../lib/bridge';
type TypeDoc = {
  name: string;
  kind: string;
  description: string;
  fields: { name: string; signature: string; description: string }[];
};
export function GraphqlDocs({
  document,
  operationName,
  variables,
  response,
  onApply,
}: {
  document: string;
  operationName: string;
  variables: string;
  response?: string;
  onApply: (d: { body: string; operationName: string; variables: string }) => void;
}) {
  const alive = useRef(true),
    revision = useRef(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      revision.current++;
    };
  }, []);
  const [operations, setOperations] = useState<{ kind: string; field: string }[]>([]),
    [operation, setOperation] = useState(''),
    [draft, setDraft] = useState('');
  const [queryCheck, setQueryCheck] = useState('');
  const queryVersion = useRef(0);
  useEffect(() => {
    queryVersion.current++;
    setQueryCheck('');
    setDraft('');
  }, [document, operationName, variables, response]);
  const [source, setSource] = useState(''),
    [validation, setValidation] = useState<{
      valid: boolean;
      message: string;
      errors?: string[];
    } | null>(null);
  const [schema, setSchema] = useState<{ types: TypeDoc[]; message: string } | null>(null),
    [query, setQuery] = useState(''),
    [chosen, setChosen] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const selected = schema?.types.find((t) => t.name === chosen),
    matches =
      schema?.types.filter((t) =>
        (t.name + ' ' + t.kind).toLowerCase().includes(query.toLowerCase()),
      ) || [];
  return (
    <section className="graphql-docs" aria-label="Local GraphQL schema documentation">
      <h3>Local GraphQL schema</h3>
      <p className="muted">
        Load an SDL .graphql/.gql file for syntax and documentation inspection. Session only, up to
        1 MB. No server introspection, requests, remote imports or automatic query execution.
        Optional local structure validation is separate and never runs a query.
      </p>
      <label>
        Schema file
        <input
          aria-label="GraphQL schema file"
          type="file"
          accept=".graphql,.graphqls,.gql,.sdl"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const input = e.target,
              version = ++revision.current;
            setQueryCheck('');
            setDraft('');
            setOperations([]);
            setOperation('');
            queryVersion.current++;
            setSchema(null);
            setSource('');
            setValidation(null);
            setBusy(true);
            setNotice('');
            try {
              if (file.size > 1024 * 1024) throw Error('SDL exceeds 1 MB');
              const text = await file.text();
              const result = await command<{ types: TypeDoc[]; message: string }>(
                'inspect_graphql_schema',
                { text },
              );
              if (!alive.current || revision.current !== version) return;
              setSource(text);
              setSchema(result);
              setChosen(result.types[0]?.name || '');
              setNotice(file.name + ' loaded for this session.');
            } catch (error) {
              if (alive.current && revision.current === version) setNotice(String(error));
            } finally {
              if (alive.current && revision.current === version) setBusy(false);
              input.value = '';
            }
          }}
        />
      </label>
      <p role="status">{busy ? 'Inspecting local SDL...' : notice}</p>
      {schema && (
        <>
          <button
            disabled={busy}
            onClick={async () => {
              const version = revision.current;
              setBusy(true);
              setValidation(null);
              try {
                const result = await command<{
                  valid: boolean;
                  message: string;
                  errors?: string[];
                }>('inspect_graphql_schema', { text: source, validate: true });
                if (alive.current && revision.current === version) setValidation(result);
              } catch (error) {
                if (alive.current && revision.current === version) setNotice(String(error));
              } finally {
                if (alive.current && revision.current === version) setBusy(false);
              }
            }}
          >
            Validate local schema structure
          </button>
          <small>
            Up to 256 KB, 500 definitions and 2,500 fields. Requires a query root. No custom scalar
            behavior or server validation.
          </small>
          {validation && (
            <div className="schema-validation" role="status">
              <strong>
                {validation.valid ? 'Structure checks passed' : 'Structure problems found'}
              </strong>
              <p>{validation.message}</p>
              {validation.errors && (
                <ul>
                  {validation.errors.map((error, i) => (
                    <li key={i}>{error}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <button
            disabled={busy || !document.trim() || response === undefined}
            onClick={async () => {
              const v = revision.current,
                q = queryVersion.current;
              setBusy(true);
              setQueryCheck('');
              try {
                const report = await command('check_graphql_response', {
                  text: source,
                  query: document,
                  operationName,
                  response,
                  variables,
                });
                if (alive.current && v === revision.current && q === queryVersion.current)
                  setQueryCheck(JSON.stringify(report, null, 2));
              } catch (error) {
                if (alive.current && v === revision.current && q === queryVersion.current)
                  setNotice(String(error));
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            Check matching response offline
          </button>
          <p>
            Matching completed response only,against this session SDL/current query. Concrete
            fields/aliases/lists/nonnull/builtin scalar/enum subset. Concrete object selections
            support concrete/interface/union fragment conditions and compatible repeated-field
            merging. Literal/raw Boolean/default-Boolean @skip/@include evaluated without expansion.
            Missing/null/nonBoolean/template conditions and custom directives,abstract runtime type
            truth,custom types and errors/null bubbling incomplete. Abstract object shapes checked
            conditionally only with direct selected __typename (aliases allowed),not runtime type
            proof;no field-based guessing. Paths may be private;values/errors omitted. No
            request,server introspection or security/live compatibility assurance.
          </p>
          <button
            disabled={busy || !document.trim()}
            onClick={async () => {
              const v = revision.current,
                q = queryVersion.current;
              setBusy(true);
              setQueryCheck('');
              try {
                const result = await command('check_graphql_query', {
                  text: source,
                  query: document,
                  operationName,
                });
                if (alive.current && v === revision.current && q === queryVersion.current)
                  setQueryCheck(JSON.stringify(result, null, 2));
              } catch (error) {
                if (alive.current && v === revision.current && q === queryVersion.current)
                  setNotice(String(error));
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            Check current query offline
          </button>
          <button
            disabled={busy || !document.trim()}
            onClick={async () => {
              const v = revision.current,
                q = queryVersion.current;
              setBusy(true);
              setQueryCheck('');
              try {
                const report = await command('check_graphql_variables', {
                  text: source,
                  query: document,
                  operationName,
                  variables,
                });
                if (alive.current && v === revision.current && q === queryVersion.current)
                  setQueryCheck(JSON.stringify(report, null, 2));
              } catch (error) {
                if (alive.current && v === revision.current && q === queryVersion.current)
                  setNotice(String(error));
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            Check current variable values offline
          </button>
          <p>
            Selected operation only: builtin scalar/enum/list/input-object/non-null subset. No
            environment expansion/custom scalar execution/resolver/network. Template values/custom
            scalars incomplete. Variable names/paths may be private;values omitted. Does not block
            Send or prove live compatibility.
          </p>
          <p className="muted">
            Static whole-document check against this session SDL. Does not execute or block Send.
            64KB query/100definitions/100issues. Variables values/custom scalar
            semantics/auth/cost/live schema compatibility not checked. Error types and line/column
            only, no source literals in report. Changing query/operation/file clears result. Leaving
            Docs discards the loaded SDL;reload it before another check.
          </p>
          {queryCheck && (
            <textarea
              aria-label="GraphQL query check result"
              readOnly
              className="code-editor"
              value={queryCheck}
            />
          )}
          <details className="info-box graphql-draft">
            <summary>Create query / mutation draft</summary>
            <p>
              Local schema-root draft only. Required variables have no invented values: fill them
              yourself in the editable draft before Send. Optional arguments omitted.
              Objects/interfaces/unions select __typename only. Mutations can change server
              data/incur costs. Applying replaces current body/variables/operation only, not
              URL/auth, and does not send/save. Review full before and after. SDL may differ from
              live server.
            </p>
            <button
              disabled={busy}
              onClick={async () => {
                const v = revision.current;
                setBusy(true);
                setDraft('');
                try {
                  const result = await command<{ operations: { kind: string; field: string }[] }>(
                    'graphql_root_operations',
                    { text: source },
                  );
                  if (alive.current && v === revision.current) {
                    setOperations(result.operations);
                    setOperation(result.operations.length ? '0' : '');
                  }
                } catch (error) {
                  if (alive.current) setNotice(String(error));
                } finally {
                  if (alive.current) setBusy(false);
                }
              }}
            >
              List local root operations
            </button>
            {operations.length > 0 && (
              <>
                <label>
                  Root field
                  <select
                    aria-label="GraphQL draft root field"
                    value={operation}
                    disabled={busy}
                    onChange={(e) => {
                      setOperation(e.target.value);
                      setDraft('');
                    }}
                  >
                    {operations.map((o, i) => (
                      <option key={o.kind + o.field} value={i}>
                        {o.kind + ' / ' + o.field}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  disabled={busy || !operation}
                  onClick={async () => {
                    const v = revision.current,
                      q = queryVersion.current,
                      picked = operations[Number(operation)];
                    if (!picked) return;
                    setBusy(true);
                    setDraft('');
                    try {
                      const result = await command('graphql_operation_draft', {
                        text: source,
                        ...picked,
                      });
                      if (alive.current && v === revision.current && q === queryVersion.current)
                        setDraft(JSON.stringify(result, null, 2));
                    } catch (error) {
                      if (alive.current) setNotice(String(error));
                    } finally {
                      if (alive.current) setBusy(false);
                    }
                  }}
                >
                  Prepare local GraphQL operation draft
                </button>
              </>
            )}
            {draft && (
              <>
                <label>
                  Current operation fields (before)
                  <textarea
                    aria-label="GraphQL draft before"
                    readOnly
                    value={JSON.stringify({ body: document, operationName, variables }, null, 2)}
                  />
                </label>
                <label>
                  Review operation draft (after)
                  <textarea
                    aria-label="GraphQL operation draft"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                </label>
                <button
                  onClick={() => {
                    try {
                      const d = JSON.parse(draft);
                      if (
                        typeof d.body !== 'string' ||
                        !d.body.trim() ||
                        typeof d.operationName !== 'string' ||
                        typeof d.variables !== 'string' ||
                        new TextEncoder().encode(d.body).length > 65536 ||
                        d.operationName.length > 200 ||
                        new TextEncoder().encode(d.variables).length > 65536
                      )
                        throw Error('Use bounded body/operationName/variables strings');
                      const vars = JSON.parse(d.variables);
                      if (!vars || typeof vars !== 'object' || Array.isArray(vars))
                        throw Error('Variables must be a JSON object');
                      onApply({
                        body: d.body,
                        operationName: d.operationName,
                        variables: d.variables,
                      });
                      setDraft('');
                      setNotice(
                        'Reviewed operation replaced current editor fields. Nothing sent or saved. Fill required variables before Send.',
                      );
                    } catch (error) {
                      setNotice(String(error));
                    }
                  }}
                >
                  Apply reviewed GraphQL operation
                </button>
              </>
            )}
          </details>
          <input
            aria-label="Filter schema types"
            placeholder="Find a type"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <p className="muted">
            {schema.types.length} named definitions. Showing up to 100 matches.
          </p>
          <div className="schema-type-list">
            {matches.slice(0, 100).map((t, i) => (
              <button
                key={t.name + i}
                aria-pressed={chosen === t.name}
                onClick={() => setChosen(t.name)}
              >
                {t.name}
                <small>{t.kind}</small>
              </button>
            ))}
          </div>
          {selected && (
            <article className="schema-type-doc">
              <h3>{selected.name}</h3>
              <p>{selected.description}</p>
              {selected.fields.slice(0, 200).map((f, i) => (
                <div key={i}>
                  <code>{f.signature}</code>
                  {f.description && <p>{f.description}</p>}
                </div>
              ))}
              {selected.fields.length > 200 && (
                <p>Showing first 200 fields. Inspect original file for remaining fields.</p>
              )}
            </article>
          )}
        </>
      )}
    </section>
  );
}
