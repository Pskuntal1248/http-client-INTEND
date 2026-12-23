import { RequestMark } from './WorkspaceMarks';
import { ArrowDownToLine, ArrowRight, Folder, Plus } from 'lucide-react';
import type { ApiRequest } from '../types';
export function WorkspaceHome({
  requests,
  onNew,
  onImport,
  onSource,
  onSelect,
  onHistory,
  onWorkflows,
}: {
  requests: ApiRequest[];
  onNew: () => void;
  onImport: () => void;
  onSource: () => void;
  onSelect: (id: string) => void;
  onHistory: () => void;
  onWorkflows: () => void;
}) {
  const collections = [...new Set(requests.map((r) => r.collection))];
  return (
    <section className="workspace-home">
      <h1>Workspace home</h1>
      <div className="home-actions">
        <button className="primary" onClick={onNew}>
          <Plus size={15} /> New request
        </button>
        <button onClick={onImport}><ArrowDownToLine size={15} /> Import collection</button>
        <button onClick={onSource}><Folder size={15} /> Open source folder</button>
      </div>
      <div className="home-section-heading">
        <h3>Your requests</h3>
        <button onClick={onHistory}>View history <ArrowRight size={13} /></button>
      </div>
      {requests.length ? (
        <div className="home-recent">
          {requests.slice(0, 4).map((r) => (
            <button key={r.id} onClick={() => onSelect(r.id)}>
              <RequestMark request={r} />
              <span>
                {r.name}
                <small>{r.collection}</small>
              </span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : (
        <div className="home-empty">
          <h3>No requests yet</h3>
          <p>Requests you create or import will appear here.</p>
        </div>
      )}
      <div className="home-columns">
        <section>
          <h3>Your collections</h3>
          {collections.length ? (
            collections.slice(0, 4).map((c) => (
              <button
                className="home-collection"
                key={c}
                onClick={() => onSelect(requests.find((r) => r.collection === c)!.id)}
              >
                <span><Folder size={14} aria-hidden="true" /> {c}</span>
                <small>{requests.filter((r) => r.collection === c).length} requests</small>
              </button>
            ))
          ) : (
            <p>No collections yet. Your first request starts one.</p>
          )}
        </section>
        <section>
          <h3>Workflows</h3>
          <div className="home-workflow">
            <strong>Connect your requests</strong>
            <p>Build, review and run multi-step API workflows.</p>
            <button onClick={onWorkflows}>Open workflows</button>
          </div>
        </section>
      </div>
    </section>
  );
}
