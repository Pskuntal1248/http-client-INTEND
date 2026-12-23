import { RequestMark } from './WorkspaceMarks';
import { useMemo, useState, useEffect, useRef } from 'react';
import { Folder, ChevronDown, ChevronRight, Ellipsis, Pencil, Trash2 } from 'lucide-react';
import { ApiRequest } from '../types';
import { CollectionNode, collectionTree } from '../lib/collections';
type Props = {
  requests: ApiRequest[];
  selected: string;
  collapsed: Set<string>;
  toggle: (path: string) => void;
  select: (id: string) => void;
  add?: (path: string) => void;
  edit: (path: string, operation: 'rename' | 'delete') => void;
  renameRequest: (id: string, name: string) => void;
  deleteRequest: (request: ApiRequest) => void;
  filter: string;
  search: string;
  dirty: boolean;
  clearFilters: () => void;
  runIds: Record<string, string>;
};
type MenuTarget = { kind: 'collection'; path: string } | { kind: 'request'; id: string };

export function CollectionTree(props: Props) {
  const [rename, setRename] = useState<{ id: string; name: string }>();
  const renameInput = useRef<HTMLInputElement>(null);
  const renameCancelled = useRef(false);
  const renamingId = rename?.id;
  useEffect(() => {
    if (renamingId) {
      renameInput.current?.focus();
      renameInput.current?.select();
    }
  }, [renamingId]);
  const [menu, setMenu] = useState<{ target: MenuTarget; x: number; y: number } | null>(null),
    menuRef = useRef<HTMLDivElement>(null),
    menuTrigger = useRef<HTMLElement | null>(null);
  const closeMenu = (restore = false) => {
    setMenu(null);
    if (restore) menuTrigger.current?.focus();
  };
  const openMenu = (target: MenuTarget, x: number, y: number, trigger: HTMLElement) => {
    menuTrigger.current = trigger;
    setMenu({
      target,
      x: Math.max(8, Math.min(x, window.innerWidth - 220)),
      y: Math.max(8, Math.min(y, window.innerHeight - 156)),
    });
  };
  useEffect(() => {
    if (!menu) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const close = (e: MouseEvent) => {
      if (
        !menuRef.current?.contains(e.target as Node) &&
        !menuTrigger.current?.contains(e.target as Node)
      )
        closeMenu();
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menu]);
  const [limit, setLimit] = useState(200);
  useEffect(() => setLimit(200), [props.search, props.filter]);
  const roots = useMemo(() => collectionTree(props.requests), [props.requests]);
  let displayed = 0,
    total = 0;
  const matches = (r: ApiRequest) =>
    (props.filter === 'all' || r.protocol === props.filter) &&
    `${r.name} ${r.url} ${r.collection}`.toLowerCase().includes(props.search.toLowerCase());
  const visible = (node: CollectionNode): boolean =>
    node.requests.some(matches) || node.children.some(visible);
  const render = (node: CollectionNode, depth: number) =>
    !visible(node) ? null : (
      <div
        key={node.path}
        className="collection"
        style={{ '--folder-depth': Math.min(depth, 6) } as React.CSSProperties}
      >
        <div
          className="collection-heading"
          onContextMenu={(e) => {
            e.preventDefault();
            openMenu(
              { kind: 'collection', path: node.path },
              e.clientX,
              e.clientY,
              e.currentTarget.querySelector('button')!,
            );
          }}
          onKeyDown={(e) => {
            if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
              e.preventDefault();
              const r = e.currentTarget.getBoundingClientRect();
              openMenu(
                { kind: 'collection', path: node.path },
                r.left + 24,
                r.bottom,
                e.target as HTMLElement,
              );
            }
          }}
          style={{ paddingLeft: 8 + depth * 12 }}
        >
          <button
            className="icon"
            title={`Toggle ${node.path}`}
            aria-expanded={!props.collapsed.has(node.path)}
            onClick={() => props.toggle(node.path)}
          >
            {props.collapsed.has(node.path) ? (
              <ChevronRight size={13} />
            ) : (
              <ChevronDown size={13} />
            )}
          </button>
          <Folder size={14} />
          <span title={node.path}>{node.name}</span>
          <button
            className="icon"
            aria-label={`New request in ${node.path}`}
            title={`New request in ${node.path}`}
            onClick={() => props.add?.(node.path)}
          >
            +
          </button>
          <button
            className="icon"
            aria-label={`Actions for ${node.path}`}
            aria-haspopup="menu"
            aria-expanded={menu?.target.kind === 'collection' && menu.target.path === node.path}
            onClick={(event) => {
              if (menu?.target.kind === 'collection' && menu.target.path === node.path) {
                closeMenu(true);
                return;
              }
              const bounds = event.currentTarget.getBoundingClientRect();
              openMenu(
                { kind: 'collection', path: node.path },
                bounds.left,
                bounds.bottom,
                event.currentTarget,
              );
            }}
          >
            <Ellipsis size={15} />
          </button>
        </div>
        {!props.collapsed.has(node.path) && (
          <>
            {node.requests
              .filter(matches)
              .filter((r) => {
                total++;
                return displayed++ < limit || r.id === props.selected;
              })
              .map((r) => {
                const requestMenuOpen = menu?.target.kind === 'request' && menu.target.id === r.id;
                const target = { kind: 'request', id: r.id } as const;
                const editing = rename?.id === r.id;
                const finishRename = () => {
                  if (!editing) return;
                  const name = rename.name.trim();
                  setRename(undefined);
                  if (!renameCancelled.current && name && name !== r.name)
                    props.renameRequest(r.id, name);
                };
                return (
                  <div
                    key={r.id}
                    className="tree-request-row"
                    onContextMenu={(event) => {
                      if (editing) return;
                      event.preventDefault();
                      const trigger =
                        event.currentTarget.querySelector<HTMLButtonElement>('.tree-request');
                      if (trigger) openMenu(target, event.clientX, event.clientY, trigger);
                    }}
                    onKeyDown={(event) => {
                      if (
                        editing ||
                        !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
                      )
                        return;
                      event.preventDefault();
                      const bounds = event.currentTarget.getBoundingClientRect();
                      openMenu(
                        target,
                        bounds.left + 24,
                        bounds.bottom,
                        event.target as HTMLElement,
                      );
                    }}
                  >
                    {editing ? (
                      <div className="tree-request-rename" style={{ paddingLeft: 14 + depth * 12 }}>
                        <RequestMark request={r} />
                        <input
                          ref={renameInput}
                          aria-label="Request name"
                          value={rename.name}
                          maxLength={500}
                          onChange={(event) => setRename({ id: r.id, name: event.target.value })}
                          onBlur={finishRename}
                          onKeyDown={(event) => {
                            if (
                              event.nativeEvent.isComposing ||
                              !['Enter', 'Escape'].includes(event.key)
                            )
                              return;
                            event.preventDefault();
                            event.stopPropagation();
                            const row = event.currentTarget.closest('.tree-request-row');
                            renameCancelled.current = event.key === 'Escape';
                            finishRename();
                            requestAnimationFrame(() =>
                              row?.querySelector<HTMLButtonElement>('.tree-request')?.focus(),
                            );
                          }}
                        />
                      </div>
                    ) : (
                      <>
                        <button
                          className={`tree-request ${r.id === props.selected ? 'current' : ''}`}
                          style={{ paddingLeft: 14 + depth * 12 }}
                          onClick={() => props.select(r.id)}
                        >
                          <RequestMark request={r} />
                          <span title={r.name}>{r.name}</span>
                          {props.dirty && r.id === props.selected && (
                            <span
                              className="request-dirty-indicator"
                              title="Workspace has unsaved edits"
                            >
                              •
                            </span>
                          )}
                          {props.runIds[r.id] && <span className="live-dot" />}
                        </button>
                        <button
                          type="button"
                          className="tree-request-menu"
                          aria-label={`Actions for request ${r.name}`}
                          title="Request actions"
                          aria-haspopup="menu"
                          aria-expanded={requestMenuOpen}
                          onClick={(event) => {
                            if (requestMenuOpen) return closeMenu(true);
                            const bounds = event.currentTarget.getBoundingClientRect();
                            openMenu(target, bounds.left, bounds.bottom, event.currentTarget);
                          }}
                        >
                          <Ellipsis size={14} aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
            {node.children.map((c) => render(c, depth + 1))}
          </>
        )}
      </div>
    );
  const content = roots.map((n) => render(n, 0));
  const target = menu?.target;
  const selectedRequest =
    target?.kind === 'request'
      ? props.requests.find((request) => request.id === target.id)
      : undefined;
  return (
    <>
      {menu && (
        <div
          ref={menuRef}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              closeMenu(true);
            } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
              e.preventDefault();
              const items = Array.from(
                menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') || [],
              );
              const current = items.findIndex((item) => item === document.activeElement);
              const next =
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? items.length - 1
                    : (current + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
              items[next]?.focus();
            } else if (e.key === 'Tab') {
              closeMenu();
            }
          }}
          role="menu"
          aria-label={target?.kind === 'request' ? 'Request actions' : 'Collection actions'}
          className="collection-context-menu"
          style={{ position: 'fixed', left: menu.x, top: menu.y, zIndex: 1000 }}
          onClick={(e) => e.stopPropagation()}
        >
          {target?.kind === 'collection' && (
            <>
              <strong>{target.path}</strong>
              {props.add && (
                <button
                  role="menuitem"
                  onClick={() => {
                    closeMenu(true);
                    props.add?.(target.path);
                  }}
                >
                  New request…
                </button>
              )}
              <button
                role="menuitem"
                onClick={() => {
                  closeMenu(true);
                  props.edit(target.path, 'rename');
                }}
              >
                Rename collection
              </button>
              <button
                role="menuitem"
                onClick={() => {
                  closeMenu(true);
                  props.edit(target.path, 'delete');
                }}
              >
                Delete collection
              </button>
            </>
          )}
          {selectedRequest && (
            <>
              <strong>{selectedRequest.name}</strong>
              <button
                role="menuitem"
                onClick={() => {
                  closeMenu();
                  renameCancelled.current = false;
                  setRename({ id: selectedRequest.id, name: selectedRequest.name });
                }}
              >
                <Pencil size={14} aria-hidden="true" /> Rename request
              </button>
              <button
                role="menuitem"
                className="request-delete-action"
                onClick={() => {
                  closeMenu(true);
                  props.deleteRequest(selectedRequest);
                }}
              >
                <Trash2 size={14} aria-hidden="true" /> Delete request
              </button>
            </>
          )}
        </div>
      )}
      {props.requests.some(matches) ? (
        content
      ) : (
        <div className="collection-filter-empty" role="status">
          <strong>No matching requests</strong>
          <p>Try another name or URL, or clear the search and protocol filter.</p>
          <button onClick={props.clearFilters}>Clear filters</button>
        </div>
      )}
      {total > limit && (
        <button className="new-request" onClick={() => setLimit((n) => n + 200)}>
          Show 200 more ({Math.min(limit, total)} of {total} visible matches)
        </button>
      )}
    </>
  );
}
