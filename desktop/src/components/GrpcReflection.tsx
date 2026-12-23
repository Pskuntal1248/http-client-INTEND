import { useState, useRef, useEffect } from 'react';
import { command } from '../lib/bridge';
type Method = {
  name: string;
  input: string;
  output: string;
  clientStreaming: boolean;
  serverStreaming: boolean;
};
export function GrpcReflection({
  endpoint,
  useBearer,
  bearer,
  disabled,
  onLoad,
  onReview,
}: {
  endpoint: string;
  useBearer: boolean;
  bearer: string;
  disabled: boolean;
  onLoad: (descriptor: string, methods: Method[]) => void;
  onReview?: () => void;
}) {
  const [version, setVersion] = useState('v1'),
    [service, setService] = useState(''),
    [review, setReview] = useState<{ id: string } | null>(null),
    [approved, setApproved] = useState(false),
    [busy, setBusy] = useState(false),
    [names, setNames] = useState<string[]>([]),
    [result, setResult] = useState('');
  const revision = useRef(0),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      void command('grpc_cancel').catch(() => {});
      void command('grpc_decline').catch(() => {});
    };
  }, []);
  useEffect(() => {
    revision.current++;
    setReview(null);
    setApproved(false);
    setNames([]);
    setService('');
    setResult('');
    void command('grpc_decline').catch(() => {});
  }, [endpoint, useBearer, bearer]);
  const changed = () => {
    revision.current++;
    setReview(null);
    setApproved(false);
    setResult('');
    void command('grpc_decline').catch(() => {});
  };
  return (
    <details className="grpc-reflection">
      <summary>Server reflection (explicit network review)</summary>
      <p>
        List services or fetch one literal service descriptor using the explicitly selected
        reflection protocol at the endpoint above. v1 is preferred; v1alpha is deprecated for older
        servers only. Server must enable reflection. One reviewed query,15s/one response/500
        services/100 files/1MB. Session bearer above only. No v1alpha fallback,automatic
        dependencies,retry,application call,save or AI sharing. Server names/schema may be private
        and are untrusted data. Fetching a descriptor replaces the inspector method list only,never
        the request body. Review application calls separately.
      </p>
      <label>
        Reflection protocol
        <select
          aria-label="gRPC reflection protocol"
          value={version}
          disabled={busy || disabled}
          onChange={(e) => {
            changed();
            setNames([]);
            setService('');
            setVersion(e.target.value);
          }}
        >
          <option value="v1">v1 (default)</option>
          <option value="v1alpha">v1alpha (deprecated, explicit only)</option>
        </select>
      </label>
      <label>
        Reflection service (empty lists services)
        <input
          aria-label="gRPC reflection service"
          disabled={busy || disabled}
          value={service}
          onChange={(e) => {
            changed();
            setService(e.target.value);
          }}
          list="grpc-reflected-services"
        />
      </label>
      <datalist id="grpc-reflected-services">
        {names.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {names.length > 0 && (
        <label>
          Reflected services
          <select
            aria-label="gRPC reflected services"
            value={service}
            disabled={busy || disabled}
            onChange={(e) => {
              changed();
              setService(e.target.value);
            }}
          >
            <option value="">Choose service or list again</option>
            {names.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        disabled={busy || disabled}
        onClick={async () => {
          const v = ++revision.current;
          setReview(null);
          setApproved(false);
          setResult('');
          setBusy(true);
          try {
            await command('set_secret', { key: 'grpc:bearer', value: bearer });
            const next = await command<{ id: string }>('grpc_reflect_prepare', {
              endpoint,
              service,
              useBearer,
              version,
            });
            if (alive.current && revision.current === v) {
              setReview(next);
              onReview?.();
            }
          } catch (error) {
            if (alive.current && revision.current === v) setResult(String(error));
          } finally {
            if (alive.current) setBusy(false);
          }
        }}
      >
        Review exact reflection query
      </button>
      {review && (
        <>
          <label>
            Reflection disclosure
            <textarea
              aria-label="gRPC reflection review"
              readOnly
              value={JSON.stringify(review, null, 2)}
            />
          </label>
          <label>
            <input
              type="checkbox"
              aria-label="Approve gRPC reflection"
              checked={approved}
              disabled={busy}
              onChange={(e) => setApproved(e.target.checked)}
            />
            I approve this exact reflection query,credential disclosure and server effects/costs.
          </label>
          <button
            disabled={busy || !approved || disabled}
            onClick={async () => {
              const v = revision.current,
                id = review.id;
              setReview(null);
              setApproved(false);
              setBusy(true);
              try {
                const data = await command<{
                  state: string;
                  services?: string[];
                  descriptor?: string;
                  methods?: Method[];
                }>('grpc_reflect_send', { id, approved: true });
                if (alive.current && revision.current === v) {
                  if (data.state === 'completed' && data.services) {
                    setNames(data.services);
                    setService('');
                  }
                  if (data.state === 'completed' && data.descriptor && data.methods)
                    onLoad(data.descriptor, data.methods);
                  setResult(
                    JSON.stringify(
                      {
                        ...data,
                        descriptor: data.descriptor
                          ? 'Loaded locally;binary descriptor omitted from this preview.'
                          : undefined,
                      },
                      null,
                      2,
                    ),
                  );
                }
              } catch (error) {
                if (alive.current && revision.current === v) setResult(String(error));
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            Send reviewed reflection query
          </button>
          <button disabled={busy} onClick={changed}>
            Decline reflection query
          </button>
        </>
      )}
      {busy && (
        <button onClick={() => command('grpc_cancel').catch(() => {})}>
          Cancel reflection query
        </button>
      )}
      {result && (
        <label>
          Reflection result
          <textarea aria-label="gRPC reflection result" readOnly value={result} />
        </label>
      )}
    </details>
  );
}
