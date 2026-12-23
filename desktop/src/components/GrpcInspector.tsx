import { useState, useEffect, useRef } from 'react';
import { command } from '../lib/bridge';
import { GrpcReflection } from './GrpcReflection';
type Method = {
  name: string;
  input: string;
  output: string;
  clientStreaming: boolean;
  serverStreaming: boolean;
};
type Review = {
  id: string;
  expiresAt: number;
  endpoint: string;
  method: string;
  message: string;
  descriptorBytes: number;
  effect: string;
};
export function GrpcInspector({ onReview }: { onReview?: () => void }) {
  const [useBearer, setUseBearer] = useState(false),
    [bearer, setBearer] = useState('');
  const [documentation, setDocumentation] = useState(''),
    [descriptor, setDescriptor] = useState(''),
    [methods, setMethods] = useState<Method[]>([]),
    [method, setMethod] = useState(''),
    [endpoint, setEndpoint] = useState('http://127.0.0.1:50051'),
    [message, setMessage] = useState('{}'),
    [review, setReview] = useState<Review | null>(null),
    [approved, setApproved] = useState(false),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState('');
  const revision = useRef(0),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      void command('grpc_cancel').catch(() => {});
      void command('grpc_decline').catch(() => {});
      void command('set_secret', { key: 'grpc:bearer', value: '' }).catch(() => {});
    };
  }, []);
  const changed = () => {
    revision.current++;
    setReview(null);
    setApproved(false);
    setResult('');
    void command('grpc_decline').catch(() => {});
  };
  return (
    <section className="info-box grpc-inspector">
      <h3>gRPC descriptor-set inspector</h3>
      <p>
        Load a local binary FileDescriptorSet with all imports included (1MB/100files/500methods).
        No protoc/source execution. Optional explicitly selected reflection protocol below uses
        separate exact review. Unary/server streams or reviewed client/bidi message batches,15s
        deadline/100messages/2MBaggregateJSON,remote TLS required. Optional session bearer auth
        only;no custom metadata/proxy/retries/workspace persistence. Client/bidi accepts a JSON
        array of1..100objects (64KBaggregate input), sends the reviewed batch then half-closes;not
        interactive. Completed server streams only;cancel/limit/error discards partial results.
        Descriptor parsed locally;server receives only selected protobuf message. Response may be
        private and is not shared with AI.
      </p>
      <label>
        Local descriptor set
        <input
          aria-label="gRPC descriptor file"
          type="file"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            changed();
            setDocumentation('');
            setDescriptor('');
            setMethods([]);
            const v = revision.current;
            setBusy(true);
            try {
              if (file.size > 1024 * 1024) throw Error('Descriptor exceeds1MB');
              const bytes = new Uint8Array(await file.arrayBuffer());
              let binary = '';
              for (const byte of bytes) binary += String.fromCharCode(byte);
              const base64 = btoa(binary);
              const data = await command<{ methods: Method[] }>('grpc_inspect', {
                descriptor: base64,
              });
              if (alive.current && v === revision.current) {
                setDescriptor(base64);
                setMethods(data.methods);
                setMethod(data.methods[0]?.name || '');
                setResult(file.name + ' loaded locally. Nothing sent.');
              }
            } catch (error) {
              if (alive.current) setResult(String(error));
            } finally {
              if (alive.current) setBusy(false);
              e.target.value = '';
            }
          }}
        />
      </label>
      <label>
        Endpoint
        <input
          aria-label="gRPC endpoint"
          value={endpoint}
          disabled={busy}
          onChange={(e) => {
            changed();
            setEndpoint(e.target.value);
          }}
        />
      </label>
      <label>
        <input
          aria-label="Use gRPC bearer"
          type="checkbox"
          disabled={busy}
          checked={useBearer}
          onChange={(e) => {
            changed();
            setUseBearer(e.target.checked);
          }}
        />
        Send session bearer to reviewed endpoint
      </label>
      <label>
        Bearer token (session)
        <input
          aria-label="gRPC bearer token"
          type="password"
          autoComplete="off"
          disabled={busy || !useBearer}
          value={bearer}
          onChange={(e) => {
            changed();
            setBearer(e.target.value);
          }}
        />
      </label>
      <GrpcReflection
        endpoint={endpoint}
        useBearer={useBearer}
        bearer={bearer}
        disabled={busy}
        onReview={() => {
          setReview(null);
          setApproved(false);
          onReview?.();
        }}
        onLoad={(data, rows) => {
          changed();
          setDocumentation('');
          setDescriptor(data);
          setMethods(rows);
          setMethod(rows[0]?.name || '');
        }}
      />
      <label>
        Method
        <select
          aria-label="gRPC method"
          value={method}
          disabled={busy}
          onChange={(e) => {
            changed();
            setDocumentation('');
            setMethod(e.target.value);
          }}
        >
          {methods.map((m) => (
            <option key={m.name} value={m.name}>
              {m.name}
              {m.clientStreaming
                ? m.serverStreaming
                  ? ' (bidi batch)'
                  : ' (client stream batch)'
                : m.serverStreaming
                  ? ' (server stream)'
                  : ' (unary)'}
            </option>
          ))}
        </select>
      </label>
      <button
        disabled={busy || !descriptor || !method}
        onClick={async () => {
          const v = revision.current;
          setBusy(true);
          setDocumentation('');
          try {
            const data = await command('grpc_method_docs', { descriptor, method });
            if (alive.current && v === revision.current)
              setDocumentation(JSON.stringify(data, null, 2));
          } catch (error) {
            if (alive.current && v === revision.current) setResult(String(error));
          } finally {
            if (alive.current) setBusy(false);
          }
        }}
      >
        Inspect selected method fields offline
      </button>
      <p>
        Reachable descriptor fields and enum names only,not server reflection or a generated
        request. Names may be private; defaults, comments and options omitted. Up to 100 messages,
        2500 fields, 100 enum types and 1000 values each. Not full ProtoJSON/presence/Any/extensions
        validation. No request is sent or replaced.
      </p>
      {documentation && (
        <label>
          Local selected method documentation
          <textarea aria-label="gRPC method documentation" readOnly value={documentation} />
        </label>
      )}
      <label>
        Protobuf JSON request
        <textarea
          aria-label="gRPC request JSON"
          value={message}
          disabled={busy}
          onChange={(e) => {
            changed();
            setMessage(e.target.value);
          }}
        />
      </label>
      <button
        disabled={busy || !descriptor || !method}
        onClick={async () => {
          const v = ++revision.current;
          setReview(null);
          setApproved(false);
          setBusy(true);
          try {
            await command('set_secret', { key: 'grpc:bearer', value: bearer });
            const data = await command<Review>('grpc_prepare', {
              descriptor,
              endpoint,
              method,
              message,
              useBearer,
            });
            if (alive.current && v === revision.current) {
              setReview(data);
              onReview?.();
            }
          } catch (error) {
            if (alive.current) setResult(String(error));
          } finally {
            if (alive.current) setBusy(false);
          }
        }}
      >
        Review exact gRPC call
      </button>
      {review && (
        <>
          <label>
            Exact gRPC disclosure
            <textarea aria-label="gRPC review" readOnly value={JSON.stringify(review, null, 2)} />
          </label>
          <label>
            <input
              aria-label="Approve gRPC call"
              type="checkbox"
              disabled={busy}
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
            />
            I approve this exact call,its disclosure/effects/server costs.
          </label>
          <button
            disabled={busy || !approved}
            onClick={async () => {
              const id = review.id;
              setReview(null);
              setApproved(false);
              setBusy(true);
              try {
                const data = await command('grpc_send', { id, approved: true });
                if (alive.current) setResult(JSON.stringify(data, null, 2));
              } catch (error) {
                if (alive.current) setResult(String(error));
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            Send reviewed gRPC call
          </button>
          <button disabled={busy} onClick={changed}>
            Decline gRPC call
          </button>
        </>
      )}
      {busy && (
        <button onClick={() => command('grpc_cancel').catch(() => {})}>Cancel gRPC call</button>
      )}
      {result && <textarea aria-label="gRPC result" readOnly value={result} />}
    </section>
  );
}
