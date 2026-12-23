import { invoke } from '@tauri-apps/api/core';
export const native = () =>
  Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);
export const developmentPreviewUrl = 'http://localhost:1420';
const legacyDevelopmentPreviewUrl = 'http://127.0.0.1:1420';
export const isDevelopmentPreviewOrigin = () =>
  [developmentPreviewUrl, legacyDevelopmentPreviewUrl].includes(window.location.origin);
let sessionToken: string | undefined;
let openedProjectId = 'default';
export const currentProjectId = () => openedProjectId;
let projectOpen: Promise<unknown> = Promise.resolve();
export async function command<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  if (name === 'load_workspace') {
    const next = projectOpen.then(() => dispatch<T>(name, args));
    projectOpen = next.catch(() => undefined);
    return next;
  }
  await projectOpen;
  return dispatch<T>(name, args);
}
async function dispatch<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const outgoing = sessionToken;
  let value: unknown;
  if (native()) value = await invoke('dispatch', { name, args, sessionToken: outgoing });
  else {
    const token = sessionStorage.getItem('intend-dev-token');
    if (!token)
      throw Error(
        'Browser preview has no backend. Start the local development gateway and connect a development token, or run the Tauri desktop app.',
      );
    const gatewayHost =
      window.location.origin === legacyDevelopmentPreviewUrl ? '127.0.0.1' : 'localhost';
    const res = await fetch(`http://${gatewayHost}:4319/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ command: name, args, sessionToken: outgoing }),
    });
    if (!res.ok) throw Error(await res.text());
    value = await res.json();
  }
  if (name === 'load_workspace') {
    const loaded = value as {
      sessionToken?: string;
      workspace?: unknown;
      projectId?: string;
      updateInProgress?: boolean;
    };
    if (!loaded.sessionToken || !loaded.workspace) throw Error('Invalid project session response');
    const requested = typeof args.projectId === 'string' ? args.projectId : undefined;
    if (loaded.projectId && requested && loaded.projectId !== requested)
      throw Error('Project mismatch. Workspace was not opened.');
    if (
      loaded.updateInProgress &&
      requested &&
      (!loaded.projectId || loaded.projectId !== requested)
    )
      throw Error('Update installation is active. Stay in the current project.');
    openedProjectId = loaded.projectId || requested || 'default';
    sessionToken = loaded.sessionToken;
    return loaded.workspace as T;
  }
  return value as T;
}
