import { automaticResponseView } from './lib/response-view';
import { oauthPresets, OAuthPresetLabel } from './components/OAuthPreset';
import { ImportStart } from './components/ImportStart';
import { ImportMark, ProtocolMark, RequestMark, ResponseMark, type ImportFormat } from './components/WorkspaceMarks';
import { GrpcRequestMethod, requestObject, SubscriptionSetup } from './components/ProtocolSetup';
import { aiProvider, aiProviderIds, localAiEndpoint, ProviderLabel } from './components/AiProvider';
import { formatJsonBody } from './lib/format-json-body';
import { VariableField, VariableHints, type VariableHint } from './components/VariableField';
import { collectionContains } from './lib/collections';
import { WorkspaceHome } from './components/WorkspaceHome';
import {
  Onboarding,
  FirstRequestGuide,
  GettingStartedTips,
  type OnboardingAction,
} from './components/Onboarding';
import {
  completeOnboarding,
  firstRequestDraft,
  hasCompletedOnboarding,
  sampleWorkspace,
} from './lib/onboarding';
import { SseEvents } from './components/SseEvents';
import { ProjectInvestigation } from './components/ProjectInvestigation';
import { AccountPanel } from './components/AccountPanel';
import { ExportSafety } from './components/ExportSafety';
import { PrivateCollectionImport } from './components/PrivateCollectionImport';
import { GraphScenario } from './components/GraphScenario';
import { GitMerge } from './components/GitMerge';
import { GitConflicts } from './components/GitConflicts';
import { BranchEnvironment } from './components/BranchEnvironment';
import { BugReport } from './components/BugReport';
import { WorkspacePacksEditor } from './components/WorkspacePacksEditor';
import { mergeWorkspacePacks } from './lib/extension-pack';
import { ExtensionsEditor } from './components/ExtensionsEditor';
import { KeychainAuthPanel } from './components/KeychainAuthPanel';
import { loadAppearance, applyAppearance } from './lib/appearance';
import { reviewedAssertions, reviewedAssistantDraft } from './lib/assistant-drafts';
import { SocketIoInspector } from './components/SocketIoInspector';
import { GrpcInspector } from './components/GrpcInspector';
import { ResponseActions } from './components/ResponseActions';
import { PkceOAuth } from './components/PkceOAuth';
import { DeviceOAuth } from './components/DeviceOAuth';
import { MqttSubscribe } from './components/MqttSubscribe';
import { MqttInspector } from './components/MqttInspector';
import { ClientCertificate } from './components/ClientCertificate';
import { HistoryWorkspace } from './components/HistoryWorkspace';
import { ExtensionPack } from './components/ExtensionPack';
import { FolderVariables } from './components/FolderVariables';
import { SessionCookies } from './components/SessionCookies';
import { BenchmarkPanel } from './components/BenchmarkPanel';
import { PythonInspection } from './components/PythonInspection';
import { McpInspector } from './components/McpInspector';
import { sourceTokens } from './lib/source-tokens';
import { passiveSecurity } from './lib/passive-security';
import { sourceRequestDraft, reviewedSourceDraft, SourceRoute } from './lib/source-draft';
import { OpenApiDocs } from './components/OpenApiDocs';
import { runnerData, dataEnvironment, runnerHtml } from './lib/runner-data';
import React, { useEffect, useMemo, useRef, useState, useId, lazy, Suspense } from 'react';
const AppearanceEditor = lazy(() =>
  import('./components/AppearanceEditor').then((m) => ({ default: m.AppearanceEditor })),
);
const SafetyPreview = lazy(() =>
  import('./components/SafetyPreview').then((m) => ({ default: m.SafetyPreview })),
);
const WorkflowPreview = lazy(() =>
  import('./components/WorkflowPreview').then((m) => ({ default: m.WorkflowPreview })),
);
const ImportFieldReview = lazy(() =>
  import('./components/ImportFieldReview').then((m) => ({ default: m.ImportFieldReview })),
);
import type { fieldReview } from './components/ImportFieldReview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import {
  Plus,
  Play,
  Square,
  Folder,
  Clock,
  Globe,
  Settings,
  Sun,
  Moon,
  SlidersHorizontal,
  ListFilter,
  ChevronsUpDown,
  Shield,
  Search,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Ellipsis,
  ArrowDownToLine,
  ArrowUpFromLine,
  Trash2,
  Copy,
  Save,
  Sparkles,
  X,
  Braces,
  Check,
  AlertCircle,
  Terminal,
  PanelRightClose,
  PanelRightOpen,
  Workflow,
  FileCode2,
  PanelLeftClose,
  PanelLeftOpen,
  Activity,
  Cable,
  CircleHelp,
  ClipboardCheck,
  FileText,
  GitBranch,
  List,
  LockKeyhole,
  Layers,
  Layers2,
  KeyRound,
  MessageSquare,
  Paperclip,
  Radio,
  SendHorizontal,
  Upload,
} from 'lucide-react';
import {
  ApiRequest,
  AgentResult,
  Environment,
  Pair,
  Run,
  Workspace,
  RunnerDataRow,
  FolderValues,
  blankRequest,
  emptyWorkspace,
  pair,
  portable,
  parseWorkspace,
  sensitive,
  localLint,
  folderValuesIn,
  withFolderValues,
} from './types';
import { requestTabLabel } from './lib/request-label';
import {
  command,
  native,
  currentProjectId,
  developmentPreviewUrl,
  isDevelopmentPreviewOrigin,
} from './lib/bridge';
import './styles/style.css';
import './styles/themes.css';
import './styles/workspace-panels.css';
import './styles/request-workbench.css';
import { queryHistory, rememberQuery, clearQueryHistory } from './lib/response-history';
import { HistoryEntry, rememberRun, historyGroup, retainResponse } from './lib/run-history';
import { environmentColors, moveEnvironment, renameEnvironment } from './lib/environments';
import {
  loadHotkeys,
  changeHotkey,
  saveHotkeys,
  matchesHotkey,
  defaultHotkeys,
  HotkeyAction,
} from './lib/hotkeys';
import { GraphqlDocs } from './components/GraphqlDocs';
import { MediaPreview } from './components/MediaPreview';
import { JsonInspector } from './components/JsonInspector';
import { curlSnippet } from './lib/snippets';
import { CollectionTree } from './components/CollectionTree';
import {
  collectionEdit,
  displayBody,
  occurrences,
  RunnerRow,
  runnerRow,
  runFailed,
  runnerReport,
  runnerSelection,
  runnerBudget,
  runnerCondition,
  RunnerCondition,
  validateRunnerPlan,
  RunnerPlan,
} from './lib/workflows';

function tabKeys(event: React.KeyboardEvent<HTMLDivElement>) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const current = tabs.indexOf(event.target as HTMLButtonElement);
  if (current < 0) return;
  event.preventDefault();
  const index =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? tabs.length - 1
        : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
  tabs[index]?.focus();
  tabs[index]?.click();
}

// Transitions.dev Tabs sliding: adapted to INTEND's single active underline.
function MotionTabs({
  children,
  className,
  label,
}: {
  children: React.ReactNode;
  className: string;
  label: string;
}) {
  const bar = useRef<HTMLDivElement>(null),
    pill = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    const position = (animate: boolean) => {
      const tab = bar.current?.querySelector<HTMLButtonElement>(
          '[role="tab"][aria-selected="true"]',
        ),
        p = pill.current;
      if (!tab || !p) return;
      if (!animate) p.style.transition = 'none';
      p.style.transform = `translateX(${tab.offsetLeft}px)`;
      p.style.width = `${tab.offsetWidth}px`;
      if (!animate) {
        void p.offsetWidth;
        p.style.transition = '';
      }
    };
    position(false);
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => position(true));
    });
    observer.observe(bar.current!, {
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-selected'],
      childList: true,
    });
    const resize = new ResizeObserver(() => position(false));
    resize.observe(bar.current!);
    return () => {
      observer.disconnect();
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div
      className={className + ' resource-motion-tabs'}
      role="tablist"
      aria-label={label}
      onKeyDown={tabKeys}
      ref={bar}
    >
      <span ref={pill} className="resource-tab-indicator" aria-hidden="true" />
      {children}
    </div>
  );
}

function IntendSelect({
  children,
  onChange,
  value,
  className,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  const menuId = useId();
  const options = React.Children.toArray(children)
    .filter(React.isValidElement)
    .map((x) => {
      const p = (x as React.ReactElement<{
        value?: string;
        children: React.ReactNode;
        'data-method'?: string;
      }>).props;
      return { value: String(p.value ?? p.children), label: p.children, method: p['data-method'] };
    });
  const [open, setOpen] = useState(false),
    [index, setIndex] = useState(0),
    [pos, setPos] = useState({ top: 0, left: 0, width: 160 });
  const ref = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  const selected = options.findIndex((o) => o.value === String(value));
  const close = () => {
    setOpen(false);
    ref.current?.focus();
  };
  const choose = (i: number) => {
    if (!options[i]) return;
    onChange?.({
      target: { value: options[i].value },
      currentTarget: { value: options[i].value },
    } as React.ChangeEvent<HTMLSelectElement>);
    close();
  };
  const show = () => {
    const r = ref.current!.getBoundingClientRect();
    setPos({
      top: Math.min(
        r.bottom + 5,
        Math.max(8, window.innerHeight - Math.min(options.length * 38 + 12, 280) - 8),
      ),
      left: Math.max(8, Math.min(r.left, window.innerWidth - Math.max(r.width, 180) - 8)),
      width: Math.min(Math.max(r.width, 180), window.innerWidth - 16),
    });
    setIndex(Math.max(0, selected));
    setOpen(true);
  };
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node))
        setOpen(false);
    };
    const hide = (e: Event) => {
      if (e.type === 'scroll' && menu.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', hide);
    window.addEventListener('scroll', hide, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', hide);
      window.removeEventListener('scroll', hide, true);
    };
  }, [open]);
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={`intend-select ${className || ''}`}
        aria-label={props['aria-label']}
        aria-haspopup="listbox"
        aria-controls={open ? menuId : undefined}
        aria-activedescendant={open ? `${menuId}-${index}` : undefined}
        aria-expanded={open}
        disabled={props.disabled}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (
            ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' ', 'Escape', 'Tab'].includes(e.key)
          ) {
            if (e.key === 'Tab') {
              setOpen(false);
              return;
            }
            e.preventDefault();
            if (e.key === 'Escape') {
              close();
              return;
            }
            if (!open) {
              show();
              return;
            }
            if (e.key === 'Enter' || e.key === ' ') {
              choose(index);
              return;
            }
            setIndex(
              e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? options.length - 1
                  : (index + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length,
            );
          }
        }}
      >
        <span data-method={options[selected >= 0 ? selected : 0]?.method}>
          {options[selected]?.label || options[0]?.label}
        </span>
        <ChevronDown size={13} />
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            id={menuId}
            className="intend-select-menu resource-dropdown"
            data-origin="top-left"
            role="listbox"
            aria-label={`${props['aria-label'] || 'Select'} options`}
            style={pos}
          >
            {options.map((o, i) => (
              <button
                type="button"
                role="option"
                id={`${menuId}-${i}`}
                aria-selected={i === selected}
                key={o.value}
                className={`${i === index ? 'focused' : ''} ${i === selected ? 'chosen' : ''}`}
                onPointerMove={() => setIndex(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(i)}
              >
                <span data-method={o.method}>{o.label}</span>
                {i === selected && <Check size={14} />}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

type Project = { id: string; name: string; description: string };
function CodePreview({
  text,
  query = '',
  sourceName = '',
  wrap = false,
  activeMatch = -1,
}: {
  text: string;
  query?: string;
  sourceName?: string;
  wrap?: boolean;
  activeMatch?: number;
}) {
  return (
    <div className={wrap ? "code-preview code-preview-wrap" : "code-preview"}>
      {!wrap && <div aria-hidden="true" className="line-numbers">
        {text.split('\n').map((_, i) => (
          <span key={i}>{i + 1}</span>
        ))}
      </div>}
      <pre>
        {sourceName && !query ? (
          sourceTokens(text, sourceName).map((token, index) => (
            <span className={'source-token-' + token.kind} key={index}>
              {token.text}
            </span>
          ))
        ) : (
          <HighlightText text={text} query={query} activeMatch={activeMatch} />
        )}
      </pre>
    </div>
  );
}
function HighlightText({ text, query, activeMatch = -1 }: { text: string; query: string; activeMatch?: number }) {
  if (!query) return <>{text}</>;
  const nodes: React.ReactNode[] = [];
  let at = 0,
    index = 0;
  const lower = text.toLowerCase(),
    needle = query.toLowerCase();
  while ((index = lower.indexOf(needle, at)) !== -1) {
    nodes.push(text.slice(at, index));
    nodes.push(
      <mark key={index} data-current-match={nodes.length === activeMatch * 2 + 1 || undefined}>
        {text.slice(index, index + query.length)}
      </mark>,
    );
    at = index + query.length;
    if (nodes.length >= 2000) {
      nodes.push(text.slice(at));
      return <>{nodes}</>;
    }
  }
  nodes.push(text.slice(at));
  return <>{nodes}</>;
}
function ToolSurface({ host, children }: { host: HTMLElement | null; children: React.ReactNode }) {
  return host ? createPortal(children, host) : children;
}
const defaultRequestHeight = 112;
const requestTabIcons = {
  Params: List,
  Headers: FileText,
  Body: Braces,
  Auth: LockKeyhole,
  Tests: ClipboardCheck,
};

const protocolEditors = {
  http: { label: 'HTTP', title: 'Request payload', icon: FileCode2, language: 'Raw', example: '' },
  graphql: { label: 'GraphQL', title: 'Operation', icon: GitBranch, language: 'GraphQL', example: 'query { __typename }' },
  grpc: { label: 'gRPC', title: 'RPC configuration', icon: Cable, language: 'JSON', example: '{\n  "service": "example.Greeter",\n  "method": "SayHello",\n  "message": {}\n}' },
  ai: { label: 'AI', title: 'Model and prompts', icon: Sparkles, language: '', example: '' },
  websocket: { label: 'WebSocket', title: 'Outgoing message', icon: MessageSquare, language: 'Text', example: 'Hello' },
  sse: { label: 'SSE', title: 'Event stream', icon: Activity, language: '', example: '' },
  socketio: { label: 'Socket.IO', title: 'Event subscriptions', icon: Cable, language: 'JSON', example: '{\n  "path": "/socket.io/",\n  "events": ["message"]\n}' },
  mqtt: { label: 'MQTT', title: 'Topic subscriptions', icon: Radio, language: 'JSON', example: '{\n  "subscriptions": [{ "topic": "example/events", "qos": 0 }]\n}' },
};

function aiCatalogDestination(value: string) {
  try {
    const url = new URL(value);
    const remote = !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (!['http:', 'https:'].includes(url.protocol) || (remote && url.protocol !== 'https:'))
      return 'Use HTTPS for remote AI endpoints.';
    if (url.search || url.hash || url.username || url.password)
      return 'Enter a base URL without query parameters, fragments, or credentials.';
    return { url, remote };
  } catch {
    return 'Enter a valid AI base URL.';
  }
}

function defaultRequestTab(protocol?: ApiRequest['protocol']) {
  return protocol && protocol !== 'http' ? 'Body' : 'Params';
}

function requestTabHeight(tab: string, protocol?: ApiRequest['protocol']) {
  if (tab !== 'Body' && tab !== 'Tests') return defaultRequestHeight;
  const preferred = protocol === 'ai' ? 420 : tab === 'Tests' || protocol === 'sse' ? 220 : 340;
  return Math.min(preferred, Math.max(214, window.innerHeight - 340));
}

function RequestSectionTitle({ icon: Icon, children }: {
  icon: typeof Braces;
  children: React.ReactNode;
}) {
  return <h3 className="request-section-title"><Icon size={15} aria-hidden="true" />{children}</h3>;
}

function RequestReference({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="request-reference">
      <summary><CircleHelp size={14} aria-hidden="true" />{title}<ChevronDown size={14} aria-hidden="true" /></summary>
      <div className="request-reference-content">{children}</div>
    </details>
  );
}
function storedPaneSize(key: string, fallback: number, min: number, max: number) {
  const raw = localStorage.getItem(key);
  const value = Number(raw);
  return raw && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

const requestKinds = [
                  { id: 'http', name: 'HTTP', description: 'Requests and responses' },
                  { id: 'graphql', name: 'GraphQL', description: 'Queries and mutations' },
                  {
                    id: 'sse',
                    name: 'Server-sent events',
                    description: 'Receive a live event stream',
                  },
                  { id: 'websocket', name: 'WebSocket', description: 'Send and receive messages' },
                  { id: 'grpc', name: 'gRPC', description: 'Services and streams' },
                  { id: 'socketio', name: 'Socket.IO', description: 'Named events and rooms' },
                  { id: 'mqtt', name: 'MQTT', description: 'Publish and subscribe' },
                  { id: 'ai', name: 'AI', description: 'Review a model request' },
                ] as const;

function App() {
  const [sourceSelectionReview, setSourceSelectionReview] = useState<{
    data: string;
    resolve: (approved: boolean) => void;
  } | null>(null);

  const [dockWidth, setDockWidth] = useState(() => {
    try {
      const n = Number(localStorage.getItem('intend-assistant-width'));
      return Number.isFinite(n) && n >= 300 && n <= 600 ? n : 324;
    } catch {
      return 324;
    }
  });
  const dockDrag = useRef<{ x: number; width: number } | null>(null);
  useEffect(() => {
    try {
      localStorage.setItem('intend-assistant-width', String(dockWidth));
    } catch {}
  }, [dockWidth]);

  const [aiStreamPreview, setAiStreamPreview] = useState('');
  const [comparison, setComparison] = useState<{
      beforeId: string;
      afterId: string;
      summary: unknown;
      requireMatchingConfiguration: boolean;
      requestId: string;
      fingerprint: string;
    } | null>(null),
    [includeComparison, setIncludeComparison] = useState(false);
  const [aiTask, setAiTask] = useState('investigate');
  const [assistantStream, setAssistantStream] = useState(false);

  const [followups, setFollowups] = useState(false),
    [conversation, setConversation] = useState<{ role: 'user' | 'assistant'; content: string }[]>(
      [],
    );
  const conversationContext = useRef('');

  const [answerPrompt, setAnswerPrompt] = useState('');
  const [recordDraft, setRecordDraft] = useState(''),
    [records, setRecords] = useState<{ id: string; title: string; savedAt: number }[]>([]),
    [viewRecord, setViewRecord] = useState<{
      id: string;
      title: string;
      prompt: string;
      answer: string;
    } | null>(null);

  const [sourceBase, setSourceBase] = useState(''),
    [sourceDraft, setSourceDraft] = useState('');

  const sourceAnalysisRevision = useRef(0);
  const [sourceSnippet, setSourceSnippet] = useState(''),
    [sourceAnalysis, setSourceAnalysis] = useState(''),
    [shareSource, setShareSource] = useState(false);
  const [sourceTreeAnalysis, setSourceTreeAnalysis] = useState(''),
    [shareSourceTree, setShareSourceTree] = useState(false);

  const [modelReview, setModelReview] = useState<{
      waiting: boolean;
      id: string;
      endpoint: string;
      provider: string;
      expiresAt: number;
      credential: string;
      payload: unknown;
      kind?: string;
      transport?: string;
      httpMethod?: string;
      sessionHeader?: string;
      sessionPhase?: string;
      transportNote?: string;
    } | null>(null),
    [modelReviewConsent, setModelReviewConsent] = useState(false);

  const [assistantOpen, setAssistantOpen] = useState(false),
    [sourcePath, setSourcePath] = useState(''),
    [gitUrl, setGitUrl] = useState(''),
    [gitColPath, setGitColPath] = useState(''),
    [gitCol, setGitCol] = useState<{
      rootId: string;
      path: string;
      repository: boolean;
      branch: string;
    } | null>(null),
    [gitColHistory, setGitColHistory] = useState<
      { commit: string; author: string; email: string; date: string; subject: string }[]
    >([]),
    [gitColAuthor, setGitColAuthor] = useState(''),
    [gitColEmail, setGitColEmail] = useState(''),
    [gitColBusy, setGitColBusy] = useState(false),
    [gitColReview, setGitColReview] = useState<{
      revision: string;
      requests: number;
      branch: string;
      changes: { path: string; kind: string }[];
      changesTotal: number;
      collisions: { path: string; reason: string }[];
      collisionsTotal: number;
      privacy: string;
    } | null>(null),
    [gitColMsg, setGitColMsg] = useState(''),
    [gitBranches, setGitBranches] = useState<{ name: string; head: string }[]>([]),
    [gitBranchName, setGitBranchName] = useState(''),
    [gitBranchTarget, setGitBranchTarget] = useState(''),
    [gitBranchReview, setGitBranchReview] = useState<{
      ticket: string;
      action: string;
      target: string;
      current: string;
      notice: string;
    } | null>(null),
    [gitDiffBefore, setGitDiffBefore] = useState(''),
    [gitDiffAfter, setGitDiffAfter] = useState(''),
    [gitDiff, setGitDiff] = useState<{
      before: string;
      after: string;
      diff: string;
      notice: string;
    } | null>(null),
    [sourceRoot, setSourceRoot] = useState<{
      rootId: string;
      name: string;
      files: { id: string; name: string; bytes: number }[];
      bounded: boolean;
      importedFrom?: string;
      commit?: string;
      managedImport?: boolean;
    } | null>(null),
    [sourceTabs, setSourceTabs] = useState<{ id: string; name: string; text: string }[]>([]),
    [sourceSelected, setSourceSelected] = useState(''),
    [sourceBusy, setSourceBusy] = useState(false);
  const sourceRevision = useRef(0);
  const closeSource = async () => {
    setSourceSnippet('');
    setSourceAnalysis('');
    setSourceDraft('');
    setShareSource(false);
    sourceRevision.current++;
    setSourceRoot(null);
    setSourceTabs([]);
    setSourceSelected('');
    await command('close_source_folder').catch(() => {});
  };
  const sourceOpen = async () => {
    setSourceSnippet('');
    setSourceAnalysis('');
    setSourceDraft('');
    setShareSource(false);
    setSourceTreeAnalysis('');
    setShareSourceTree(false);
    const v = ++sourceRevision.current;
    setSourceBusy(true);
    setSourceRoot(null);
    setSourceTabs([]);
    setSourceSelected('');
    try {
      const root = await command<{
        rootId: string;
        name: string;
        files: { id: string; name: string; bytes: number }[];
        bounded: boolean;
      }>('open_source_folder', { path: sourcePath });
      if (v === sourceRevision.current) setSourceRoot(root);
    } catch (e) {
      if (v === sourceRevision.current) setNotice(String(e));
    } finally {
      setSourceBusy(false);
    }
  };
  const gitImport = async () => {
    setSourceSnippet('');
    setSourceAnalysis('');
    setSourceDraft('');
    setShareSource(false);
    setSourceTreeAnalysis('');
    setShareSourceTree(false);
    const v = ++sourceRevision.current;
    setSourceBusy(true);
    setSourceRoot(null);
    setSourceTabs([]);
    setSourceSelected('');
    try {
      const root = await command<{
        rootId: string;
        name: string;
        files: { id: string; name: string; bytes: number }[];
        bounded: boolean;
        importedFrom: string;
        commit: string;
        managedImport: boolean;
      }>('import_git_source', { url: gitUrl });
      if (v === sourceRevision.current) setSourceRoot(root);
    } catch (e) {
      if (v === sourceRevision.current) setNotice(String(e));
    } finally {
      setSourceBusy(false);
    }
  };
  const gitBranchRefresh = async () => {
    if (!gitCol) return;
    setGitColBusy(true);
    try {
      const r = await command<{ current: string; branches: { name: string; head: string }[] }>(
        'git_branch_list',
        { rootId: gitCol.rootId },
      );
      setGitBranches(r.branches);
      setGitCol({ ...gitCol, branch: r.current });
    } catch (e) {
      setNotice(String(e));
    } finally {
      setGitColBusy(false);
    }
  };
  const gitBranchPrepare = async (action: string, target: string) => {
    if (!gitCol) return;
    setGitColBusy(true);
    try {
      setGitBranchReview(
        await command<{
          ticket: string;
          action: string;
          target: string;
          current: string;
          notice: string;
        }>('git_branch_review', { rootId: gitCol.rootId, action, target }),
      );
    } catch (e) {
      setNotice(String(e));
    } finally {
      setGitColBusy(false);
    }
  };
  const gitBranchApply = async () => {
    if (!gitCol || !gitBranchReview) return;
    setGitColBusy(true);
    try {
      const r = await command<{ current: string; branches: { name: string; head: string }[] }>(
        'git_branch_apply',
        { rootId: gitCol.rootId, ...gitBranchReview },
      );
      setGitCol({ ...gitCol, branch: r.current });
      setGitBranches(r.branches);
      setGitBranchReview(null);
      setGitDiff(null);
      setGitDiffBefore('');
      setGitDiffAfter('');
      await gitColRefresh(gitCol.rootId);
      setNotice('Local branch operation completed. Active INTEND workspace unchanged.');
    } catch (e) {
      setGitBranchReview(null);
      setNotice(String(e));
    } finally {
      setGitColBusy(false);
    }
  };
  const gitColCompare = async () => {
    if (!gitCol) return;
    setGitColBusy(true);
    setGitDiff(null);
    try {
      setGitDiff(
        await command<{ before: string; after: string; diff: string; notice: string }>(
          'git_workspace_compare',
          { rootId: gitCol.rootId, before: gitDiffBefore, after: gitDiffAfter },
        ),
      );
    } catch (e) {
      setNotice(String(e));
    } finally {
      setGitColBusy(false);
    }
  };
  const gitColRefresh = async (id: string) => {
    const st = await command<{ repository: boolean; branch: string }>('git_workspace_status', {
      rootId: id,
    });
    if (st.repository) {
      const h = await command<{
        commits: { commit: string; author: string; email: string; date: string; subject: string }[];
      }>('git_workspace_history', { rootId: id });
      setGitColHistory(h.commits);
    }
  };
  const gitColLink = async () => {
    setGitBranches([]);
    setGitBranchReview(null);
    setGitBranchTarget('');
    setGitDiff(null);
    setGitDiffBefore('');
    setGitDiffAfter('');
    setGitColBusy(true);
    try {
      const r = await command<{
        rootId: string;
        path: string;
        repository: boolean;
        branch: string;
      }>('git_workspace_link', { path: gitColPath });
      setGitCol(r);
      setGitColHistory([]);
      await gitColRefresh(r.rootId);
    } catch (e) {
      setNotice(String(e));
    } finally {
      setGitColBusy(false);
    }
  };
  const gitColInit = async () => {
    if (!gitCol) return;
    setGitColBusy(true);
    try {
      const r = await command<{ repository: boolean; branch: string }>('git_workspace_init', {
        rootId: gitCol.rootId,
      });
      setGitCol({ ...gitCol, repository: true, branch: r.branch });
      setNotice('Initialized an empty local Git repository on branch ' + r.branch + '.');
    } catch (e) {
      setNotice(String(e));
    } finally {
      setGitColBusy(false);
    }
  };
  const gitColOpenReview = async () => {
    if (!gitCol) return;
    setGitColBusy(true);
    try {
      const prev = await command<{
        revision: string;
        requests: number;
        branch: string;
        changes: { path: string; kind: string }[];
        changesTotal: number;
        collisions: { path: string; reason: string }[];
        collisionsTotal: number;
        privacy: string;
      }>('git_workspace_preview', { rootId: gitCol.rootId, workspace });
      setGitColReview(prev);
      setGitColMsg('Update ' + (workspace.name || 'collection'));
    } catch (e) {
      setNotice(String(e));
    } finally {
      setGitColBusy(false);
    }
  };
  const gitColCommit = async () => {
    if (!gitCol || !gitColReview) return;
    setGitColBusy(true);
    try {
      const c = await command<{ commit: string }>('git_workspace_commit', {
        rootId: gitCol.rootId,
        workspace,
        message: gitColMsg,
        authorName: gitColAuthor,
        authorEmail: gitColEmail,
        revision: gitColReview.revision,
      });
      setNotice('Committed ' + c.commit.slice(0, 10) + ' locally on ' + gitColReview.branch + '.');
      setGitColReview(null);
      await gitColRefresh(gitCol.rootId);
    } catch (e) {
      setNotice(String(e));
    } finally {
      setGitColBusy(false);
    }
  };

  const sourceRead = async (id: string) => {
    if (!sourceRoot) return;
    const root = sourceRoot,
      v = sourceRevision.current;
    try {
      const file = await command<{ id: string; name: string; text: string }>('read_source_file', {
        rootId: root.rootId,
        id,
      });
      if (v !== sourceRevision.current) return;
      setSourceTabs((t) => (t.some((f) => f.id === id) ? t : [...t.slice(-11), file]));
      setSourceSelected(id);
    } catch (e) {
      if (v === sourceRevision.current) setNotice(String(e));
    }
  };

  const querySnapshot = useRef<{ runId: string; expression: string } | null>(null);
  const [runnerPlanReview, setRunnerPlanReview] = useState('');
  const [runnerConditions, setRunnerConditions] = useState<Record<string, RunnerCondition>>({});
  const [runnerRepeats, setRunnerRepeats] = useState(1),
    [runnerDelay, setRunnerDelay] = useState(0);
  const [historySelectedRun, setHistorySelectedRun] = useState<Run | null>(null);
  const [runnerView, setRunnerView] = useState<'collection' | 'workflow'>('collection');
  const [runnerMode, setRunnerMode] = useState<'collection' | 'selected'>('collection'),
    [runnerPicks, setRunnerPicks] = useState<string[]>([]);
  const [dataRows, setDataRows] = useState<RunnerDataRow[]>([]),
    [dataName, setDataName] = useState('');
  const dataReadRevision = useRef(0);
  const [fieldRows, setFieldRows] = useState<ReturnType<typeof fieldReview>['rows']>([]),
    [fieldChoices, setFieldChoices] = useState<Record<string, string[]>>({});
  const fieldReviewAnchor = useRef('');
  const collectionOps = useRef<
    { source: string; target: string; operation: 'rename' | 'delete' }[]
  >([]);
  const [workspaceReview, setWorkspaceReview] = useState<{
    title: string;
    description: string;
    action: string;
    input?: string;
    inputLabel?: string;
    resolve: (value: string | null) => void;
  } | null>(null);
  const reviewDialog = useRef<HTMLDialogElement>(null);
  const reviewPending = useRef(false);
  const [undoRemoval, setUndoRemoval] = useState<(() => void) | null>(null);
  useEffect(() => {
    if (workspaceReview && reviewDialog.current && !reviewDialog.current.open)
      reviewDialog.current.showModal();
  }, [workspaceReview]);
  const reviewWorkspace = async (review: Omit<NonNullable<typeof workspaceReview>, 'resolve'>) => {
    if (reviewPending.current) return null;
    reviewPending.current = true;
    try {
      return await new Promise<string | null>((resolve) =>
        setWorkspaceReview({ ...review, resolve }),
      );
    } finally {
      reviewPending.current = false;
      setWorkspaceReview(null);
    }
  };
  const [collectionToDelete, setCollectionToDelete] = useState<string | null>(null);
  const [collectionDeleteError, setCollectionDeleteError] = useState('');
  const collectionDeleteDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = collectionDeleteDialog.current;
    if (collectionToDelete && dialog && !dialog.open) {
      dialog.showModal();
      dialog.querySelector('button')?.focus();
    }
  }, [collectionToDelete]);
  const folderOpOpen = useRef(false);
  const [mergeImport, setMergeImport] = useState(false),
    [includeFolderValues, setIncludeFolderValues] = useState(false),
    [folderMerge, setFolderMerge] = useState<{
      added: number;
      replaced: number;
      unchanged: number;
      existingFolders: number;
      revision: string;
      anchor: string;
    } | null>(null),
    [folderOpReview, setFolderOpReview] = useState<{
      source: string;
      target: string;
      operation: string;
      affectedFolders: number;
      revision: string;
      snapshot: unknown;
    } | null>(null),
    [mergeReview, setMergeReview] = useState(''),
    [mergeChanges, setMergeChanges] = useState('');
  const [hotkeys, setHotkeys] = useState(loadHotkeys);
  const [hotkeyNotice, setHotkeyNotice] = useState('');
  const directoryInput = useRef<HTMLInputElement>(null);
  const [reviewedImportFormat, setReviewedImportFormat] = useState<ImportFormat>();
  const [reviewedCurl, setReviewedCurl] = useState<{ source: string; request: ApiRequest }>();
  const dragDepth = useRef(0);
  const [fileDrag, setFileDrag] = useState(false);
  const [awsSessionToken, setAwsSessionToken] = useState('');
  const [oauthAuthorization, setOauthAuthorization] = useState<{ requestId: string; url: string }>();
  const [oauthClientSecret, setOauthClientSecret] = useState(''),
    [oauthBusy, setOauthBusy] = useState(false),
    [oauthTokenReady, setOauthTokenReady] = useState(false),
    [oauthCanRefresh, setOauthCanRefresh] = useState(false);
  const [encryptionPassword, setEncryptionPassword] = useState(''),
    [encryptionBusy, setEncryptionBusy] = useState(false),
    [unlockedSnapshot, setUnlockedSnapshot] = useState(false);
  const [directoryPath, setDirectoryPath] = useState(''),
    [directoryReview, setDirectoryReview] = useState<{
      path: string;
      revision: string;
      requests: number;
      privacy: string;
    } | null>(null),
    [directoryBusy, setDirectoryBusy] = useState(false);
  const [recentQueries, setRecentQueries] = useState(queryHistory);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const visibleHistory = history.filter((run) =>
    [run.name, run.status, run.state]
      .join(' ')
      .toLowerCase()
      .includes(historySearch.trim().toLowerCase()),
  );
  const [browseJson, setBrowseJson] = useState(false),
    [previewImage, setPreviewImage] = useState(false);
  const [queryKind, setQueryKind] = useState('jsonpath'),
    [queryExpression, setQueryExpression] = useState(''),
    [queryResult, setQueryResult] = useState<{
      count: number;
      output: string;
      language: string;
    } | null>(null),
    [queryBusy, setQueryBusy] = useState(false);
  const [appearance, setAppearance] = useState(loadAppearance);
  useEffect(() => {
    applyAppearance(appearance);
  }, [appearance]);
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('intend-theme') === 'light' ? 'light' : 'dark',
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('intend-theme', theme);
  }, [theme]);
  const [workflowPreview, setWorkflowPreview] = useState(false);
  const [safetyPreview, setSafetyPreview] = useState<'context' | 'export' | null>(null);
  const [settingsSection, setSettingsSection] = useState('General');
  const [explorerWidth, setExplorerWidth] = useState(252),
    [protocolFilter, setProtocolFilter] = useState('all');
  const [requestHeight, setRequestHeight] = useState(() => storedPaneSize('intend-request-height', defaultRequestHeight, 80, 420)),
    [resizing, setResizing] = useState(false),
    [saveBusy, setSaveBusy] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [preferSideBySide, setPreferSideBySide] = useState(() => localStorage.getItem('intend-side-by-side') === 'true');
  const [splitPercent, setSplitPercent] = useState(() => storedPaneSize('intend-split-percent', 50, 35, 65));
  const [workbenchWidth, setWorkbenchWidth] = useState(0);
  const editorWorkspace = useRef<HTMLElement>(null);
  useEffect(() => {
    const surface = editorWorkspace.current;
    if (!surface) return;
    const observer = new ResizeObserver(([entry]) => setWorkbenchWidth(entry.contentRect.width));
    observer.observe(surface);
    return () => observer.disconnect();
  }, []);
  const sideBySide = preferSideBySide && workbenchWidth >= 720;
  function resizeWorkbench(size: number) {
    if (sideBySide) {
      const next = Math.max(35, Math.min(65, size));
      setSplitPercent(next);
      localStorage.setItem('intend-split-percent', String(next));
    } else {
      const next = Math.max(80, Math.min(420, window.innerHeight - 340, size));
      setRequestHeight(next);
      localStorage.setItem('intend-request-height', String(next));
    }
  }

  const [homeOpen, setHomeOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(() => !hasCompletedOnboarding());
  const [gettingStarted, setGettingStarted] = useState<'request' | 'import' | 'sample' | null>(
    null,
  );
  const [firstRequestId, setFirstRequestId] = useState<string | null>(null);
  const pendingSampleProject = useRef<string | null>(null);
  const [rightToolHost, setRightToolHost] = useState<HTMLDivElement | null>(null);
  const [rightTool, setRightTool] = useState('AI'),
    [quickOpen, setQuickOpen] = useState(false),
    [quickQuery, setQuickQuery] = useState('');
  const [updateState, setUpdateState] = useState<{
      configured?: boolean;
      available?: boolean;
      version?: string;
      notes?: string;
      message: string;
    }>({ message: 'Updates are checked only when you ask. No account required.' }),
    [updateBusy, setUpdateBusy] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set()),
    [bodyMode, setBodyMode] = useState<'pretty' | 'raw'>('pretty'),
    [responseSearch, setResponseSearch] = useState(''),
    [responseMatch, setResponseMatch] = useState(0),
    [wrapResponse, setWrapResponse] = useState(() => localStorage.getItem('intend-wrap-response') === 'true'),
    [stopOnFailure, setStopOnFailure] = useState(true),
    [runnerRows, setRunnerRows] = useState<RunnerRow[]>([]),
    [runnerDone, setRunnerDone] = useState(false);
  const runnerActive = useRef(false);
  const [switching, setSwitching] = useState(false);
  const projectTransition = useRef(false);
  const sessionGeneration = useRef(0);
  const [projects, setProjects] = useState<Project[]>([]),
    [projectId, setProjectId] = useState('default'),
    [projectMenu, setProjectMenu] = useState(false),
    [projectName, setProjectName] = useState(''),
    [projectDescription, setProjectDescription] = useState('');
  useEffect(() => {
    setComparison(null);
    setIncludeComparison(false);
  }, [projectId]);
  const [workspace, setWorkspace] = useState<Workspace>(emptyWorkspace),
    [selected, setSelected] = useState(''),
    [opened, setOpened] = useState<string[]>([]),
    [loaded, setLoaded] = useState(false),
    [loadError, setLoadError] = useState(false),
    [dirty, setDirty] = useState(false);
  const [retainReproduction, setRetainReproduction] = useState(false);
  const [bodyFeedback, setBodyFeedback] = useState<{ requestId: string; body: string; message: string }>();
  const [setupCollapsed, setSetupCollapsed] = useState(false),
    [newProtocol, setNewProtocol] = useState<ApiRequest['protocol']>('http');
  const [panel, setPanel] = useState('Collections'),
    [search, setSearch] = useState(''),
    [editor, setEditor] = useState('Params'),
    [responseTab, setResponseTab] = useState('Body'),
    [runs, setRuns] = useState<Record<string, Run>>({}),
    [runIds, setRunIds] = useState<Record<string, string>>({}),
    [notice, setNotice] = useState(''),
    [agent, setAgent] = useState<AgentResult | null>(null),
    [agentBusy, setAgentBusy] = useState(false);
  const [assistantIssue, setAssistantIssue] = useState('');
  const assistantSubmit = useRef<HTMLButtonElement>(null);
  const approvedSnapshot = useRef('');
  const assistantPromptInput = useRef<HTMLTextAreaElement>(null);
  const fillAssistantPrompt = (text: string) => {
    setPrompt(text);
    setAssistantIssue('');
    setApprove(false);
    assistantPromptInput.current?.focus();
  };
  const uploadInput = useRef<HTMLInputElement>(null);
  const uploadRevision = useRef(0);
  const descriptorRevision = useRef(0);
  const [providerId, setProviderId] = useState('custom'),
    [models, setModels] = useState<string[]>([]),
    [modelsBusy, setModelsBusy] = useState(false),
    [modelsNote, setModelsNote] = useState(
      'Load your provider catalog explicitly. No inference runs while selecting.',
    );
  const chooseProvider = (id: string) => {
    setProviderId(id);
    setProvider(aiProvider(id).endpoint || localAiEndpoint);
    setModel('');
    setModels([]);
    setAiKey('');
    setMcpSnippet('');
    setShareMcp(false);
    setApprove(false);
    setAgent(null);
    void secret('ai:provider', '', false).catch(() => {});
    setModelsNote('Enter the selected provider key, then load models. No request context is sent.');
  };
  const [mcpTool, setMcpTool] = useState<{
      endpoint: string;
      transport: string;
      name: string;
      description: string;
      inputSchema: Record<string, unknown>;
    } | null>(null),
    [enableMcpTool, setEnableMcpTool] = useState(false);
  const [mcpSnippet, setMcpSnippet] = useState(''),
    [shareMcp, setShareMcp] = useState(false);
  const [pythonTools, setPythonTools] = useState(false);
  const [agentLayer, setAgentLayer] = useState(false);
  const [prompt, setPrompt] = useState(''),
    [provider, setProvider] = useState('http://localhost:11434/v1'),
    [model, setModel] = useState(''),
    [aiKey, setAiKey] = useState(''),
    [requestCredential, setRequestCredential] = useState<{ scope: string; key: string }>(),
    [requestCatalog, setRequestCatalog] = useState<{ scope: string; models: string[]; note: string }>(),
    [requestAiIssue, setRequestAiIssue] = useState<{ id: string; field: 'url' | 'model' | 'prompt'; message: string }>(),
    [includeBody, setIncludeBody] = useState(false),
    [includeResponse, setIncludeResponse] = useState(false),
    [approve, setApprove] = useState(false),
    [socketDrafts, setSocketDrafts] = useState<Record<string, string>>({}),
    [modal, setModal] = useState<
      | 'export'
      | 'import'
      | 'importStart'
      | 'legacy'
      | 'settings'
      | 'patch'
      | 'curl'
      | 'projects'
      | 'report'
      | 'snippet'
      | 'aiDraft'
      | 'new'
      | null
    >(null),
    [modalText, setModalText] = useState(''),
    [runner, setRunner] = useState(false),
    [runnerLog, setRunnerLog] = useState<string[]>([]);
  const shouldConfirmClose = useRef(false);
  shouldConfirmClose.current = dirty || Object.keys(runIds).length > 0 || agentBusy;
  useEffect(() => {
    if (!native()) return;
    const closeListener = getCurrentWindow().onCloseRequested((event) => {
      if (
        (shouldConfirmClose.current || runnerActive.current) &&
        !window.confirm('Close INTEND? Unsaved changes or active work may be lost.')
      )
        event.preventDefault();
    });
    void closeListener.catch((error) => setNotice(String(error)));
    return () => {
      void closeListener.then((unlisten) => unlisten(), () => {});
    };
  }, []);
  const importInput = useRef<HTMLInputElement>(null);
  const sendButton = useRef<HTMLButtonElement>(null);
  const requestUrl = useRef<HTMLInputElement>(null);
  const focusRequestUrl = useRef(false);
  const openImport = () => {
    if (!loaded || loadError || projectTransition.current) return;
    setReviewedImportFormat(undefined);
    setModal('importStart');
  };
  const onboardingActive = onboardingOpen && loaded && !loadError && !modal;
  const pollIds = useRef<Record<string, string>>({});
  const cancelRunner = useRef(false);
  const workspaceRevision = useRef(0);
  const savePending = useRef(false);
  const sending = useRef(new Set<string>());
  const requestTabStrip = useRef<HTMLDivElement>(null);
  const noticeRunId = useRef<string | undefined>(undefined);
  const runFingerprints = useRef<Record<string, string>>({});
  const latestRequest = useRef<ApiRequest | undefined>(undefined);
  const latestEnvironment = useRef<Environment | undefined>(undefined);
  const agentFingerprint = useRef('');
  const historyReadRevision = useRef(0);
  useEffect(() => setAwsSessionToken(''), [selected, projectId]);
  const request = workspace.requests.find((r) => r.id === selected),
    result = runs[selected];
  const selectedOAuthPreset = oauthPresets.find((preset) => preset.token === request?.auth.tokenUrl);
  const oauthAuthorizationEndpoint = oauthAuthorization?.requestId === selected
    ? oauthAuthorization.url
    : selectedOAuthPreset?.authorization || '';
  const requestProvider = aiProvider(request?.ai?.provider);
  const requestEndpoint = requestProvider.endpoint || request?.url || '';
  const requestModel = request?.ai?.model || '';
  const aiScope = JSON.stringify([projectId, selected, request?.ai?.provider, requestEndpoint]);
  const requestAiKey = requestCredential?.scope === aiScope ? requestCredential.key : '';
  const catalog = requestCatalog?.scope === aiScope ? requestCatalog : undefined;
  const requestModelIds = [...new Set([...requestProvider.models, ...(catalog?.models || [])])];
  const aiIssue = requestAiIssue?.id === selected ? requestAiIssue : undefined;
  const customAiUrls = useRef<Record<string, string>>({});
  const socketDraftKey = projectId + '/' + selected;
  const socketMessage = socketDrafts[socketDraftKey] || '';
  const setSocketMessage = (message: string) =>
    setSocketDrafts((drafts) => ({ ...drafts, [socketDraftKey]: message }));
  useEffect(() => {
    const strip = requestTabStrip.current;
    const active = strip?.querySelector('.request-tab.active');
    if (!strip || !active) return;
    const bounds = strip.getBoundingClientRect();
    const tab = active.getBoundingClientRect();
    if (tab.left < bounds.left) strip.scrollLeft += tab.left - bounds.left;
    if (tab.right > bounds.right) strip.scrollLeft += tab.right - bounds.right;
  }, [selected, sourceSelected, opened, sourceTabs, workbenchWidth]);
  const environment = workspace.environments.find(
    (e) =>
      e.id ===
      (panel === 'Environments'
        ? workspace.selectedEnvironment
        : request?.environmentId || workspace.selectedEnvironment),
  ) ||
    workspace.environments[0] || { id: 'local', name: 'Local', values: [] };
  const [folderVariableNames, setFolderVariableNames] = useState<{ folder: string; project: string; names: string[] }>();
  const requestFolder = request?.collection;
  useEffect(() => {
    if (!loaded || loadError || !requestFolder) return;
    let current = true;
    void command<Record<string, string>>('effective_folder_variables', { path: requestFolder })
      .then((values) => {
        if (current) setFolderVariableNames({ folder: requestFolder, project: projectId, names: Object.keys(values) });
      })
      .catch(() => {
        if (current) setFolderVariableNames(undefined);
      });
    return () => { current = false; };
  }, [loaded, loadError, requestFolder, projectId, editor, dirty]);
  const requestVariables = useMemo(() => {
    const hints = new Map<string, VariableHint>();
    for (const name of ['uuid', 'timestamp', 'timestampMs', 'isoTimestamp', 'randomInt'])
      hints.set(name, { name, source: 'Built in' });
    for (const item of workspace.requests)
      for (const row of item.captures)
        if (row.enabled && row.key) hints.set(row.key, { name: row.key, source: 'Session capture' });
    if (folderVariableNames?.folder === requestFolder && folderVariableNames?.project === projectId) {
      for (const name of folderVariableNames.names) hints.set(name, { name, source: 'Folder' });
    }
    for (const row of environment.values)
      if (row.enabled && row.key) hints.set(row.key, { name: row.key, source: environment.name, secret: row.secret || sensitive(row.key) });
    for (const extension of workspace.extensions || [])
      for (const tag of extension.tags) hints.set(tag.name, { name: tag.name, source: extension.name });
    return [...hints.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [environment, folderVariableNames, requestFolder, projectId, workspace.requests, workspace.extensions]);
  const unmatchedUrlVariables = useMemo(() => {
    const known = new Set(requestVariables.map((hint) => hint.name));
    return [...new Set(
      Array.from((request?.url ?? '').matchAll(/\{\{([^{}]+)\}\}/g), (match) => match[1])
        .filter((name) => !known.has(name)),
    )];
  }, [request?.url, requestVariables]);
  useEffect(() => {
    latestRequest.current = request;
    latestEnvironment.current = environment;
  }, [request, environment]);
  useEffect(() => {
    command<Project[]>('list_projects')
      .then(setProjects)
      .catch((e) => setNotice(String(e)));
    command<Workspace>('load_workspace')
      .then((w) => {
        setWorkspace(w);
        setProjectId(currentProjectId());
        if (w.requests[0]) {
          setSelected(w.requests[0].id);
          setOpened([w.requests[0].id]);
          const tab = defaultRequestTab(w.requests[0].protocol);
          setEditor(tab);
          setRequestHeight((height) => Math.max(height, requestTabHeight(tab, w.requests[0].protocol)));
        }
        setLoaded(true);
      })
      .catch((e) => {
        setNotice(String(e));
        setLoadError(true);
        setLoaded(true);
      });
  }, []);
  useEffect(() => {
    pollIds.current = runIds;
  }, [runIds]);
  useEffect(() => {
    const timer = setInterval(() => {
      for (const [requestId, id] of Object.entries(pollIds.current)) {
        const generation = sessionGeneration.current;
        command<Run>('poll_run', { id })
          .then((run) => {
            if (generation !== sessionGeneration.current || pollIds.current[requestId] !== id)
              return;
            setRuns((prev) => retainResponse(prev, run));
            setHistory((prev) => rememberRun(prev, run, 'Request'));
            if (!['running', 'connecting'].includes(run.state)) {
              if (noticeRunId.current === id) {
                noticeRunId.current = undefined;
                const message =
                  run.state === 'cancelled'
                    ? 'Request canceled.'
                    : run.state === 'complete'
                      ? 'Request completed.'
                      : 'Request failed. See the response for details.';
                setNotice((previous) => (previous === 'Request started.' ? message : previous));
              }
              setRunIds((prev) => {
                if (prev[requestId] !== id) return prev;
                const copy = { ...prev };
                delete copy[requestId];
                delete pollIds.current[requestId];
                return copy;
              });
            }
          })
          .catch((e) => setNotice(String(e)));
      }
    }, 500);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (native()) return;
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [dirty]);
  const change = (update: (w: Workspace) => Workspace) => {
    if (projectTransition.current || !loaded || loadError) return;
    workspaceRevision.current += 1;
    setWorkspace(update);
    setDirty(true);
  };
  const update = (patch: Partial<ApiRequest>) => {
    if (!request) return;
    change((w) => ({
      ...w,
      requests: w.requests.map((r) => (r.id === request.id ? { ...r, ...patch } : r)),
    }));
    setAgent(null);
    setApprove(false);
    setRuns((prev) => {
      const next = { ...prev };
      delete next[selected];
      return next;
    });
  };
  const editorPositions = useRef<
    Record<string, { editor: string; responseTab: string; height: number; collapsed: boolean }>
  >({});
  const select = (id: string) => {
    setHomeOpen(false);
    if (selected)
      editorPositions.current[selected] = {
        editor,
        responseTab,
        height: requestHeight,
        collapsed: setupCollapsed,
      };
    const position = editorPositions.current[id];
    const target = workspace.requests.find((r) => r.id === id);
    const tab = position?.editor || defaultRequestTab(target?.protocol);
    setEditor(tab);
    setResponseTab(position?.responseTab || 'Body');
    setRequestHeight(position?.height ?? Math.max(
      storedPaneSize('intend-request-height', defaultRequestHeight, 80, 420),
      requestTabHeight(tab, target?.protocol),
    ));
    setSetupCollapsed(position?.collapsed || false);
    historyReadRevision.current++;
    setSelected(id);
    setOpened((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setAgent(null);
    setApprove(false);
  };
  const add = (collection = 'My collection') => {
    setNewCollection(collection);
    setNewProtocol('http');
    setModal('new');
  };
  const [newCollection, setNewCollection] = useState('My collection');
  const createRequest = (protocol: ApiRequest['protocol'], collection = newCollection) => {
    if (projectTransition.current || !loaded || loadError) {
      setNotice(
        'The workspace is not available. Connect the development gateway or resolve the workspace load error before creating a request.',
      );
      return;
    }
    const r = {
      ...blankRequest(collection),
      protocol,
      ...(protocol === 'ai'
        ? { url: localAiEndpoint, ai: { provider: 'custom', model: '', system: '', maxOutputTokens: 1200 } }
        : {}),
    };
    change((w) => ({ ...w, requests: [...w.requests, r] }));
    setPanel('Collections');
    setSourceSelected('');
    setSearch('');
    setProtocolFilter('all');
    setCollapsed(previous => {
      const next = new Set(previous);
      next.delete(collection);
      return next;
    });
    select(r.id);
    focusRequestUrl.current = true;
    const tab = defaultRequestTab(protocol);
    setEditor(tab);
    setRequestHeight((height) => Math.max(height, requestTabHeight(tab, protocol)));
    setSetupCollapsed(false);
    setModal(null);
  };
  const processCollectionOps = async () => {
    if (folderOpOpen.current) return;
    while (collectionOps.current.length) {
      const op = collectionOps.current[0];
      try {
        const preview = await command<{
          source: string;
          target: string;
          operation: string;
          affectedFolders: number;
          revision: string;
          snapshot: unknown;
        }>('preview_folder_subtree', {
          source: op.source,
          target: op.target,
          operation: op.operation,
        });
        folderOpOpen.current = true;
        setFolderOpReview(preview);
        return;
      } catch (e) {
        collectionOps.current.shift();
        if (!String(e).includes('No saved folder records'))
          setNotice(`Saved folder values did not follow the collection ${op.operation}: ${e}`);
      }
    }
  };
  const resolveFolderOp = async (apply: boolean) => {
    const current = folderOpReview;
    if (!current) return;
    if (apply) {
      try {
        await command('import_folder_snapshot', {
          snapshot: current.snapshot,
          revision: current.revision,
        });
        setNotice(
          'Saved folder values now follow the collection change. Future explicit sends use them.',
        );
      } catch (e) {
        setNotice(`Saved folder values were not changed: ${e}`);
      }
    } else setNotice('Saved folder values kept unchanged at the previous path.');
    collectionOps.current.shift();
    folderOpOpen.current = false;
    setFolderOpReview(null);
    await processCollectionOps();
  };
  const reviewFolderMerge = async () => {
    try {
      const records = folderValuesIn(modalText);
      if (!records) throw Error('This import has no folderValues records.');
      const preview = await command<{
        added: number;
        replaced: number;
        unchanged: number;
        existingFolders: number;
        revision: string;
      }>('preview_folder_merge', { records });
      setFolderMerge({ ...preview, anchor: modalText });
      setNotice(
        `Folder values merge reviewed: ${preview.added} added, ${preview.replaced} replaced, ${preview.unchanged} unchanged. Nothing applied yet.`,
      );
    } catch (e) {
      setFolderMerge(null);
      setNotice(String(e));
    }
  };
  const save = async () => {
    if (projectTransition.current) {
      setNotice('Wait for the project to finish opening.');
      return;
    }
    if (savePending.current) {
      setNotice('A save is already running.');
      return;
    }
    try {
      if (loadError)
        throw Error(
          'Workspace load failed. Saving is disabled to protect existing data. Fix the load error and restart first.',
        );
      savePending.current = true;
      setSaveBusy(true);
      const revision = workspaceRevision.current;
      await command('save_workspace', { workspace, projectId });
      setUndoRemoval(null);
      if (workspaceRevision.current === revision) {
        setDirty(false);
        setNotice(
          'Workspace saved locally. Secrets are excluded from this file. Optional encrypted snapshots are managed in Settings.',
        );
        await processCollectionOps();
      } else {
        setDirty(true);
        setNotice('Earlier snapshot saved. Your newer changes are still unsaved.');
      }
    } catch (e) {
      setNotice(`Save failed: ${e}`);
    } finally {
      savePending.current = false;
      setSaveBusy(false);
    }
  };
  const switchProject = async (id: string): Promise<boolean> => {
    if (projectTransition.current) return false;
    if (id === projectId) {
      setModal(null);
      setProjectMenu(false);
      return true;
    }
    if (
      savePending.current ||
      sending.current.size ||
      runnerActive.current ||
      agentBusy ||
      oauthBusy
    ) {
      setNotice(
        'Wait for the save, request start, collection runner or assistant to finish before switching projects.',
      );
      return false;
    }
    if (dirty && !window.confirm('Discard unsaved changes before switching projects?'))
      return false;
    if (
      Object.keys(runIds).length &&
      !window.confirm('Stop all current sessions before switching projects?')
    )
      return false;
    projectTransition.current = true;
    setSwitching(true);
    try {
      await closeSource();
      setMcpTool(null);
      setEnableMcpTool(false);
      setMcpSnippet('');
      setShareMcp(false);
      setConversation([]);
      conversationContext.current = '';
      setRecordDraft('');
      setRecords([]);
      setViewRecord(null);
      await command('clear_session');
      sessionGeneration.current += 1;
      pollIds.current = {};
      setAiKey('');
      setRequestCredential(undefined);
      setRequestCatalog(undefined);
      setRequestAiIssue(undefined);
      customAiUrls.current = {};
      setAwsSessionToken('');
      setOauthClientSecret('');
      setOauthAuthorization(undefined);
      setOauthTokenReady(false);
      setOauthCanRefresh(false);
      setUnlockedSnapshot(false);
      setEncryptionPassword('');
      setDirectoryReview(null);
      collectionOps.current = [];
      setUndoRemoval(null);
      folderOpOpen.current = false;
      setFolderOpReview(null);
      setFolderMerge(null);
      setModels([]);
      setModel('');
      setHistory([]);
      setHistorySearch('');
      setRuns({});
      setRetainReproduction(false);
      setRunIds({});
      setAgent(null);
      setApprove(false);
      setRunnerRows([]);
      setRunnerLog([]);
      setRunnerDone(false);
      setDataRows([]);
      setDataName('');
      setRunnerPicks([]);
      setRunnerConditions({});
      setRunnerPlanReview('');
      setRunnerMode('collection');
      dataReadRevision.current++;
      setResponseSearch('');
      clearQueryHistory();
      setRecentQueries([]);
      setCollapsed(new Set());
      const w = await command<Workspace>('load_workspace', { projectId: id });
      setWorkspace(w);
      setProjectId(currentProjectId());
      setDirty(false);
      setLoadError(false);
      workspaceRevision.current += 1;
      setOpened(w.requests[0] ? [w.requests[0].id] : []);
      setSelected(w.requests[0]?.id || '');
      const tab = defaultRequestTab(w.requests[0]?.protocol);
      setEditor(tab);
      setSetupCollapsed(false);
      setRequestHeight(Math.max(
        storedPaneSize('intend-request-height', defaultRequestHeight, 80, 420),
        requestTabHeight(tab, w.requests[0]?.protocol),
      ));
      setProjectMenu(false);
      setModal(null);
      setNotice('Switched local project. No background sync.');
      return true;
    } catch (e) {
      setNotice(String(e));
      return false;
    } finally {
      projectTransition.current = false;
      setSwitching(false);
    }
  };
  const createProject = async () => {
    if (projectTransition.current) return;
    try {
      const p = await command<Project>('create_project', {
        name: projectName,
        description: projectDescription,
      });
      setProjects((prev) => [...prev, p]);
      await switchProject(p.id);
      setProjectName('');
      setProjectDescription('');
    } catch (e) {
      setNotice(String(e));
    }
  };
  const finishOnboarding = () => {
    setOnboardingOpen(false);
    if (!completeOnboarding()) {
      setNotice(
        'Device storage is unavailable. You can continue, but getting started may appear again next time.',
      );
    }
  };
  const dismissOnboarding = () => {
    finishOnboarding();
    requestAnimationFrame(() =>
      document.querySelector<HTMLButtonElement>('[aria-label="Getting started"]')?.focus(),
    );
  };
  const openGettingStarted = () => {
    setModal(null);
    setQuickOpen(false);
    setGettingStarted(null);
    setFirstRequestId(null);
    setOnboardingOpen(true);
  };
  const chooseOnboardingTask = async (action: OnboardingAction) => {
    if (!loaded || loadError || projectTransition.current) {
      throw Error('Wait for your workspace to finish opening before choosing a starting point.');
    }
    if (action === 'example') {
      const draft = firstRequestDraft();
      change((previous) => ({ ...previous, requests: [...previous.requests, draft] }));
      setPanel('Collections');
      setSourceSelected('');
      setCollapsed((previous) => {
        const next = new Set(previous);
        next.delete(draft.collection);
        return next;
      });
      setSearch('');
      setProtocolFilter('all');
      select(draft.id);
      setFirstRequestId(draft.id);
    } else if (action === 'sample') {
      if (
        savePending.current ||
        sending.current.size ||
        runnerActive.current ||
        agentBusy ||
        oauthBusy ||
        Object.keys(runIds).length
      ) {
        throw Error('Finish or stop active work before opening a separate sample project.');
      }
      if (!pendingSampleProject.current) {
        const project = await command<Project>('create_project', {
          name: 'INTEND sample',
          description:
            'Learning project: unsent drafts for your own localhost API. No server is bundled.',
        });
        pendingSampleProject.current = project.id;
        setProjects((previous) => [...previous, project]);
      }
      if (!(await switchProject(pendingSampleProject.current))) {
        throw Error(
          'The sample project was created but not opened. Your current workspace was not replaced. Save your changes or finish active work, then retry.',
        );
      }
      const sample = sampleWorkspace();
      workspaceRevision.current += 1;
      setWorkspace(sample);
      setDirty(true);
      setSelected(sample.requests[0].id);
      setOpened(sample.requests.map((request) => request.id));
      setPanel('Collections');
      setSourceSelected('');
      setHomeOpen(false);
      setEditor('Params');
      setSetupCollapsed(false);
      setSearch('');
      setProtocolFilter('all');
      setGettingStarted('sample');
      pendingSampleProject.current = null;
      setNotice(
        'Separate sample project opened with unsaved drafts. Configure your own localhost API. Nothing sent. Save this workspace if you want to keep the sample requests.',
      );
    } else if (action === 'request') {
      setPanel('Collections');
      setSourceSelected('');
      setSearch('');
      setProtocolFilter('all');
      setGettingStarted('request');
      add();
    } else if (action === 'import') {
      setPanel('Collections');
      setSourceSelected('');
      setHomeOpen(true);
      setGettingStarted('import');
      openImport();
    } else {
      setHomeOpen(true);
      setGettingStarted(null);
    }
    finishOnboarding();
  };
  const secret = async (key: string, value: string, preserve = true) => {
    try {
      await command('set_secret', {
        key,
        value,
        preserveIfEmpty: preserve && (unlockedSnapshot || oauthTokenReady),
      });
    } catch (e) {
      setNotice(String(e));
      throw e;
    }
  };
  const syncSecrets = async (r: ApiRequest, env: Environment) => {
    await secret(`request:${r.id}:auth`, r.auth.secret);
    if (r.auth.kind === 'awsSigV4')
      await secret(
        `request:${r.id}:awsSessionToken`,
        r.id === selected ? awsSessionToken : '',
        false,
      );
    for (const p of r.headers)
      if (p.secret || sensitive(p.key)) await secret(`request:${r.id}:header:${p.key}`, p.value);
    for (const p of r.form || [])
      if (p.secret || sensitive(p.key)) await secret(`request:${r.id}:form:${p.key}`, p.value);
    for (const p of r.params)
      if (p.secret || sensitive(p.key)) await secret(`request:${r.id}:param:${p.key}`, p.value);
    for (const p of env.values)
      if (p.secret || sensitive(p.key)) await secret(`env:${env.id}:${p.key}`, p.value);
  };
  const loadRequestModels = async () => {
    if (!request || agentBusy || modelsBusy || projectTransition.current) return;
    const destination = aiCatalogDestination(requestEndpoint);
    if (typeof destination === 'string') {
      setRequestCatalog({ scope: aiScope, models: catalog?.models || [], note: destination });
      return;
    }
    const { url, remote } = destination;
    if (remote && !requestAiKey.trim()) {
      setRequestCatalog({ scope: aiScope, models: catalog?.models || [], note: 'Enter an API key to load your available models.' });
      return;
    }
    if (remote && !window.confirm(`Send this request's API key to ${url.host} to load its model list?`)) return;
    const generation = sessionGeneration.current;
    setModelsBusy(true);
    try {
      await secret('ai:provider', requestAiKey, false);
      const data = await command<{ models: string[]; hasMore: boolean }>('list_ai_models', {
        provider: request.ai?.provider || 'custom',
        baseUrl: requestEndpoint,
        allowRemote: remote,
      });
      if (generation !== sessionGeneration.current) return;
      const note = data.models.length
        ? `${data.models.length} ${data.models.length === 1 ? 'model' : 'models'} loaded.${data.hasMore ? ' You can enter an ID for models outside this list.' : ''}`
        : 'The provider returned an empty catalog. You can enter a model ID.';
      setRequestCatalog({ scope: aiScope, models: data.models, note });
    } catch (error) {
      if (generation === sessionGeneration.current)
        setRequestCatalog({ scope: aiScope, models: catalog?.models || [], note: String(error) });
    } finally {
      setModelsBusy(false);
    }
  };
  const send = async (r = request, confirm = true, overrideEnv?: Environment) => {
    if (!r || projectTransition.current) return;
    if (r.protocol === 'ai') {
      if (agentBusy || modelsBusy) return;
      const destination = aiCatalogDestination(aiProvider(r.ai?.provider).endpoint || r.url);
      const issue = typeof destination === 'string'
        ? { field: 'url' as const, message: destination }
        : !r.ai?.model.trim()
          ? { field: 'model' as const, message: 'Choose a model or enter its ID.' }
          : !r.body.trim() || r.body.length > 10000
            ? { field: 'prompt' as const, message: 'Enter a user prompt of up to 10,000 characters.' }
            : undefined;
      if (issue) {
        setRequestAiIssue({ id: r.id, ...issue });
        setNotice(issue.message);
        setSetupCollapsed(false);
        setEditor('Body');
        setRequestHeight((height) => Math.max(height, requestTabHeight('Body', 'ai')));
        return;
      }
      setRequestAiIssue(undefined);
      setAiStreamPreview('');
      setRuns((previous) => {
        const next = { ...previous };
        delete next[r.id];
        return next;
      });
      setAgentBusy(true);
      setAssistantOpen(true);
      approvedSnapshot.current = reviewFingerprint();
      agentFingerprint.current = JSON.stringify({ request: r, environment });
      try {
        await secret('ai:provider', r.id === selected ? requestAiKey : '', false);
        const snapshot = JSON.stringify(r),
          generation = sessionGeneration.current;
        const run = await command<Run>('ai_workbench_send', { input: { request: r } });
        if (
          generation === sessionGeneration.current &&
          JSON.stringify(latestRequest.current) === snapshot
        ) {
          setRuns((previous) => retainResponse(previous, run));
          runFingerprints.current[r.id] = JSON.stringify({ request: r, environment });
          setResponseTab('Body');
          setNotice('AI request completed. No tool executed.');
        } else setNotice('AI request completed against earlier editor. Result not attached.');
      } catch (error) {
        setNotice(String(error));
      } finally {
        setAgentBusy(false);
        setAiStreamPreview('');
      }
      return;
    }
    if (r.environmentId && !workspace.environments.some((e) => e.id === r.environmentId)) {
      setNotice(
        'This request is pinned to a missing environment. Select an environment before sending.',
      );
      return;
    }
    if (sending.current.has(r.id) || pollIds.current[r.id]) {
      setNotice('This request is already starting or running.');
      return;
    }
    sending.current.add(r.id);
    historyReadRevision.current++;
    try {
      if (
        confirm &&
        r.proxyUrl?.trim() &&
        !window.confirm(
          `Send via proxy ${r.proxyUrl} to ${r.url}? Proxy operator can see destination and plaintext HTTP contents/credentials, or tunnel HTTPS. No direct fallback. Continue?`,
        )
      )
        return;
      if (
        confirm &&
        r.auth.kind === 'digest' &&
        !window.confirm(
          `Digest HTTP may send up to TWO requests to ${r.url}, first unauthenticated then one authenticated. Continue?`,
        )
      )
        return;
      if (
        confirm &&
        (!['GET', 'HEAD', 'OPTIONS'].includes(r.method) || r.protocol === 'graphql') &&
        !window.confirm(
          `Send ${r.protocol === 'graphql' ? 'GraphQL POST' : r.method} to ${r.url}? This may change server data.`,
        )
      )
        return;
      const runEnv =
        overrideEnv ||
        workspace.environments.find(
          (e) => e.id === (r.environmentId || workspace.selectedEnvironment),
        ) ||
        environment;
      await syncSecrets(r, runEnv);
      const id = await command<string>('start_request', {
        request: r,
        environment: runEnv,
        extensions: workspace.extensions || [],
        retainReproduction,
      });
      setRuns((previous) => {
        if (!previous[r.id]) return previous;
        const next = { ...previous };
        delete next[r.id];
        return next;
      });
      runFingerprints.current[r.id] = JSON.stringify({ request: r, environment: runEnv });
      pollIds.current = { ...pollIds.current, [r.id]: id };
      setRunIds((prev) => ({ ...prev, [r.id]: id }));
      setResponseTab('Body');
      setResponseSearch('');
      noticeRunId.current = id;
      setNotice('Request started.');
      return id;
    } catch (e) {
      setNotice(String(e));
    } finally {
      if (overrideEnv)
        for (const v of overrideEnv.values)
          if (v.secret || sensitive(v.key))
            await command('set_secret', {
              key: `env:${overrideEnv.id}:${v.key}`,
              value: '',
              preserveIfEmpty: false,
            }).catch(() => {});
      sending.current.delete(r.id);
    }
  };
  const stop = async (id: string) => {
    try {
      await command('cancel_run', { id });
    } catch (e) {
      setNotice(String(e));
    }
  };
  const activeRequestIds = () => new Set([...sending.current, ...Object.keys(pollIds.current)]);
  const applyRequestRemoval = (
    next: Workspace,
    removable: boolean,
    folderOperation?: (typeof collectionOps.current)[number],
  ) => {
    const remaining = new Set(next.requests.map((request) => request.id));
    change(() => next);
    if (folderOperation) collectionOps.current.push(folderOperation);
    setOpened((previous) => previous.filter((id) => remaining.has(id)));
    if (!remaining.has(selected)) {
      const fallback = opened.filter((id) => remaining.has(id)).at(-1) || next.requests[0]?.id;
      if (fallback) select(fallback);
      else setSelected('');
    }
    if (removable) {
      const revision = workspaceRevision.current;
      const removed = workspace.requests.flatMap((request, index) =>
        remaining.has(request.id) ? [] : [{ request, index }],
      );
      setUndoRemoval(() => () => {
        if (savePending.current || projectTransition.current || runnerActive.current) return;
        const unchanged = workspaceRevision.current === revision;
        change((latest) => {
          const requests = [...latest.requests];
          const present = new Set(requests.map((request) => request.id));
          for (const { request, index } of removed)
            if (!present.has(request.id)) requests.splice(index, 0, request);
          return { ...latest, requests };
        });
        if (unchanged) {
          setDirty(dirty);
          setOpened(opened);
          setSelected(selected);
        }
        if (folderOperation)
          collectionOps.current = collectionOps.current.filter((op) => op !== folderOperation);
        setUndoRemoval(null);
        setNotice('Removal undone.');
      });
    }
  };
  const applyCollectionChange = (group: string, operation: 'rename' | 'delete', target = '') => {
    if (
      !loaded ||
      loadError ||
      savePending.current ||
      projectTransition.current ||
      runnerActive.current
    ) {
      throw Error('Wait for the save, workspace switch, or collection run to finish.');
    }
    const next = collectionEdit(workspace, group, operation, target, activeRequestIds());
    applyRequestRemoval(next, operation === 'delete', { source: group, target, operation });
    setAgent(null);
    setNotice(
      operation === 'rename'
        ? 'Collection renamed. Select Save changes to keep the new name.'
        : 'Collection removed. Select Save changes to make the removal permanent.',
    );
  };
  const renameSidebarRequest = (id: string, name: string) => {
    change((current) => ({
      ...current,
      requests: current.requests.map((item) => item.id === id ? { ...item, name } : item),
    }));
  };
  const deleteSidebarRequest = async (item: ApiRequest) => {
    const revision = workspaceRevision.current;
    const approved = await reviewWorkspace({
      title: 'Delete request?',
      description: `Remove “${item.name}” from the workspace. Save changes to keep the removal.`,
      action: 'Delete request',
    });
    if (approved === null || revision !== workspaceRevision.current || projectTransition.current)
      return;
    if (savePending.current || activeRequestIds().has(item.id) || runnerActive.current) {
      setNotice('Wait for the save or stop the active request or runner before deleting it.');
      return;
    }
    applyRequestRemoval(
      { ...workspace, requests: workspace.requests.filter((r) => r.id !== item.id) },
      true,
    );
    setNotice('Request removed. Select Save changes to keep the removal.');
  };
  const editCollection = async (group: string, operation: 'rename' | 'delete') => {
    if (operation === 'delete') {
      setCollectionDeleteError('');
      setCollectionToDelete(group);
      return;
    }
    if (projectTransition.current || runnerActive.current) {
      setNotice('Wait for the project or collection run to finish.');
      return;
    }
    const target = await reviewWorkspace({
      title: 'Rename collection',
      description: 'Enter a collection name or folder path. Save changes to keep the new name.',
      action: 'Rename collection',
      input: group,
    });
    if (target === null || target.trim() === group) return;
    try {
      applyCollectionChange(group, 'rename', target.trim());
    } catch (e) {
      setNotice(String(e));
    }
  };
  const downloadLocal = (text: string, name: string, type: string) => {
    const blob = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = blob;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(blob), 1000);
  };
  const [runnerContracts, setRunnerContracts] = useState(false);
  const [contractReview, setContractReview] = useState<{
    text: string;
    resolve: (yes: boolean) => void;
  } | null>(null);
  const runCollection = async () => {
    if (runnerActive.current || projectTransition.current || reviewPending.current) return;
    let picked: ApiRequest[];
    try {
      picked =
        runnerMode === 'selected'
          ? runnerSelection(workspace, runnerPicks)
          : workspace.requests.filter(
              (r) =>
                r.collection === request?.collection && ['http', 'graphql'].includes(r.protocol),
            );
    } catch (error) {
      setNotice(String(error));
      return;
    }
    const list = structuredClone(picked),
      rows = structuredClone(dataRows.length ? dataRows : [{}]);
    if (list.some((r) => r.auth.kind === 'digest')) {
      setNotice(
        'Digest is excluded from runner: its challenge makes two exchanges. Send individually with explicit review.',
      );
      return;
    }
    if (!list.length) {
      setNotice('This collection has no HTTP/GraphQL requests.');
      return;
    }
    let sendBudget: number;
    try {
      sendBudget = runnerBudget(list.length, rows.length, runnerRepeats, runnerDelay);
    } catch (error) {
      setNotice(String(error));
      return;
    }
    const repeatCount = runnerRepeats,
      delay = runnerDelay,
      conditions = structuredClone(runnerConditions);
    for (const r of list) runnerCondition(conditions[r.id] || 'always', null);
    if (list.some((r) => activeRequestIds().has(r.id))) {
      setNotice('Stop active collection requests before starting a runner.');
      return;
    }
    const bases = structuredClone(workspace.environments);
    const contractWorkspaceRevision = workspaceRevision.current;
    let contractTicket = '';
    if (runnerContracts) {
      runnerActive.current = true;
      setRunner(true);
      try {
        const review = await command<{ ticket: string }>('runner_contract_prepare', {
          requests: list,
        });
        const yes = await new Promise<boolean>((resolve) =>
          setContractReview({ text: JSON.stringify(review, null, 2), resolve }),
        );
        setContractReview(null);
        if (!yes) {
          await command('runner_contract_end');
          return;
        }
        if (contractWorkspaceRevision !== workspaceRevision.current)
          throw Error('Workspace changed during contract review;review again before sending.');
        await command('runner_contract_approve', { ticket: review.ticket, requests: list });
        contractTicket = review.ticket;
      } catch (error) {
        await command('runner_contract_end').catch(() => {});
        setNotice(String(error));
        return;
      } finally {
        runnerActive.current = false;
        setRunner(false);
      }
    }
    const approved = await reviewWorkspace({
      title: 'Review collection run',
      action: 'Start collection run',
      description: [
        `Requests: ${list.length} · Data rows: ${rows.length} · Repeats: ${repeatCount}. Maximum sends: ${sendBudget}. Delay between sends: ${delay} ms.`,
        ...list.map(
          (r, i) =>
            `${i + 1}. ${r.collection} / ${r.name} · ${r.method} ${r.url} · Condition: ${conditions[r.id] || 'always'} · Environment: ${r.environmentId || workspace.selectedEnvironment}${r.proxyUrl ? ' · Proxy: ' + r.proxyUrl : ''}`,
        ),
        'Data rows override matching environment variables for this run. Requests may change server data. Intend does not retry.',
        'Conditions use the last executed response in the current data row and repeat. Skipped requests do not count. Stop-on-failure takes precedence.',
        ...(contractTicket
          ? ['Saved contracts are active. Violated or incomplete contracts count as failures.']
          : []),
      ].join('\n\n'),
    });
    if (approved === null) {
      if (contractTicket) await command('runner_contract_end');
      return;
    }
    if (
      contractWorkspaceRevision !== workspaceRevision.current ||
      list.some((r) => activeRequestIds().has(r.id)) ||
      projectTransition.current
    ) {
      if (contractTicket) await command('runner_contract_end');
      setNotice('Workspace or active requests changed. Review the collection run again.');
      return;
    }
    runnerActive.current = true;
    cancelRunner.current = false;
    setRunner(true);
    setRunnerDone(false);
    setRunnerRows([]);
    setRunnerLog([]);
    try {
      let previous: Run | null = null;
      outer: for (let repeatIndex = 0; repeatIndex < repeatCount; repeatIndex++)
        for (let rowIndex = 0; rowIndex < rows.length; rowIndex++)
          for (const r of list) {
            if (r === list[0]) previous = null;
            if (cancelRunner.current) break outer;
            const condition = conditions[r.id] || 'always';
            if (!runnerCondition(condition, previous)) {
              const skipped: RunnerRow = {
                requestId: r.id,
                name: r.name,
                state: 'skipped',
                status: 0,
                elapsedMs: 0,
                bytes: 0,
                passed: 0,
                total: 0,
                dataRow: rowIndex + 1,
                repeat: repeatIndex + 1,
                condition,
                skipReason: previous
                  ? 'previous executed response did not match condition'
                  : 'no previous executed response in this row/repeat',
              };
              setRunnerRows((prev) => [...prev, skipped]);
              setRunnerLog((prev) => [
                ...prev,
                `Repeat ${repeatIndex + 1} / Row ${rowIndex + 1} / ${r.name}: skipped / ${condition} / ${skipped.skipReason}`,
              ]);
              continue;
            }
            if (delay && (repeatIndex > 0 || rowIndex > 0 || r !== list[0])) {
              const until = Date.now() + delay;
              while (Date.now() < until && !cancelRunner.current)
                await new Promise((resolve) =>
                  setTimeout(resolve, Math.min(100, until - Date.now())),
                );
              if (cancelRunner.current) break outer;
            }
            select(r.id);
            const base = bases.find(
              (e) => e.id === (r.environmentId || workspace.selectedEnvironment),
            );
            if (!base) throw Error('Runner environment missing');
            if (contractTicket)
              await command('runner_contract_before_send', { ticket: contractTicket, request: r });
            const id = await send(r, false, dataEnvironment(base, rows[rowIndex]));
            if (!id) {
              setRunnerLog((prev) => [...prev, `${r.name}: did not start. See status bar.`]);
              cancelRunner.current = true;
              break outer;
            }
            for (;;) {
              if (cancelRunner.current) await stop(id);
              const run = await command<Run>('poll_run', { id });
              setRuns((prev) => retainResponse(prev, run));
              setHistory((prev) => rememberRun(prev, run, r.name));
              if (!['running', 'connecting'].includes(run.state)) {
                if (pollIds.current[r.id] === id) delete pollIds.current[r.id];
                setRunIds((prev) => {
                  if (prev[r.id] !== id) return prev;
                  const next = { ...prev };
                  delete next[r.id];
                  return next;
                });
                previous = run;
                const contract = contractTicket
                  ? await command<{ state: string; body: string; headers: string }>(
                      'runner_contract_check',
                      { ticket: contractTicket, runId: id },
                    )
                  : undefined;
                if (contract && contract.state !== 'passed')
                  previous = {
                    ...run,
                    tests: [
                      ...run.tests,
                      { target: 'saved-contract', operator: 'passed', expected: '', passed: false },
                    ],
                  };
                const row = {
                  ...runnerRow(r.name, run),
                  ...(contract ? { contract } : {}),
                  dataRow: rowIndex + 1,
                  repeat: repeatIndex + 1,
                  condition,
                };
                setRunnerRows((prev) => [...prev, row]);
                setRunnerLog((prev) => [
                  ...prev,
                  `Repeat ${repeatIndex + 1} / Row ${rowIndex + 1} / ${r.name}: ${run.state} / ${run.status || run.error} / ${row.passed}/${row.total} assertions${contract ? ' / saved contract ' + contract.state + ' (body ' + contract.body + ',headers ' + contract.headers + ')' : ''}`,
                ]);
                if (
                  stopOnFailure &&
                  (runFailed(run) || (!!contract && contract.state !== 'passed'))
                ) {
                  cancelRunner.current = true;
                  setRunnerLog((prev) => [
                    ...prev,
                    'Stopped on request, assertion or saved-contract failure.',
                  ]);
                }
                break;
              }
              await new Promise((resolve) => setTimeout(resolve, 300));
            }
          }
      setRunnerDone(!cancelRunner.current);
    } catch (e) {
      setNotice(String(e));
      cancelRunner.current = true;
    } finally {
      if (contractTicket) await command('runner_contract_end').catch(() => {});
      runnerActive.current = false;
      setRunner(false);
    }
  };
  const checkUpdate = async () => {
    if (!native()) {
      setUpdateState({
        configured: false,
        message:
          'Signed app updates are native-desktop only. This browser preview cannot install an app update.',
      });
      return;
    }
    setUpdateBusy(true);
    try {
      setUpdateState(await command('check_update'));
    } catch (e) {
      setUpdateState({ message: `Update check failed: ${e}` });
    } finally {
      setUpdateBusy(false);
    }
  };
  const installUpdate = async () => {
    if (updateBusy || projectTransition.current || savePending.current) return;
    if (
      dirty ||
      runnerActive.current ||
      sending.current.size ||
      Object.keys(pollIds.current).length ||
      agentBusy ||
      oauthBusy
    ) {
      setNotice(
        'Save your workspace and stop active requests, runner and assistant before installing an update.',
      );
      return;
    }
    if (
      !updateState.version ||
      !window.confirm(
        `Install verified INTEND ${updateState.version}? The app may restart during installation. Save all work first.`,
      )
    )
      return;
    projectTransition.current = true;
    setSwitching(true);
    setUpdateBusy(true);
    try {
      const answer = await command<{ message: string }>('install_update', {
        version: updateState.version,
      });
      setUpdateState({ message: answer.message });
    } catch (e) {
      setUpdateState({ message: `Update failed; no unsigned fallback used: ${e}` });
    } finally {
      projectTransition.current = false;
      setSwitching(false);
      setUpdateBusy(false);
    }
  };
  useEffect(() => {
    if (!quickOpen) return;
    const origin = document.activeElement as HTMLElement;
    const listener = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const box = document.querySelector('.quick-open'),
        items = Array.from(box?.querySelectorAll<HTMLElement>('button,input') || []).filter(
          (x) => x.getClientRects().length > 0,
        );
      if (!items.length) return;
      const first = items[0],
        last = items.at(-1)!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', listener);
    return () => {
      window.removeEventListener('keydown', listener);
      if (origin?.isConnected) origin.focus();
    };
  }, [quickOpen]);
  const hasModal = modal !== null;
  useEffect(() => {
    if (!hasModal) return;
    const origin = document.activeElement;
    return () => {
      if (origin instanceof HTMLElement && origin.isConnected) origin.focus();
    };
  }, [hasModal]);
  useEffect(() => {
    if (!modal) return;
    const frame = requestAnimationFrame(() => {
      const dialog = document.querySelector<HTMLElement>('.modal-backdrop .modal');
      dialog?.querySelector<HTMLElement>(modal === 'curl' ? 'textarea' : 'button')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [modal]);
  useEffect(() => {
    if (!modal) return;
    const keys = (event: KeyboardEvent) => {
      const dialog = document.querySelector<HTMLElement>('.modal-backdrop .modal');
      if (!dialog) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (!encryptionBusy && !directoryBusy && !updateBusy) {
          setEncryptionPassword('');
          setModal(null);
        }
        return;
      }
      if (event.key !== 'Tab') return;
      const items = Array.from(
        dialog.querySelectorAll<HTMLElement>('button,input,textarea,select,summary,[tabindex]'),
      ).filter(
        (el) => !el.hasAttribute('disabled') && el.tabIndex >= 0 && el.getClientRects().length > 0,
      );
      if (!items.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = items[0],
        last = items[items.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first || !dialog.contains(document.activeElement))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || !dialog.contains(document.activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', keys, true);
    return () => window.removeEventListener('keydown', keys, true);
  }, [modal, encryptionBusy, directoryBusy, updateBusy]);
  useEffect(() => {
    if (hasModal || !focusRequestUrl.current) return;
    focusRequestUrl.current = false;
    requestUrl.current?.focus();
  }, [hasModal, selected]);
  const [modalFeedback, setModalFeedback] = useState('');
  useEffect(() => setModalFeedback(''), [modal]);
  useEffect(() => {
    if (modal) setModalFeedback(notice);
  }, [notice]);
  const [exportSafetyApproval, setExportSafetyApproval] = useState('');
  const exportWorkspace = () => {
    setIncludeFolderValues(false);
    setModalText(JSON.stringify(portable(workspace), null, 2));
    setModal('export');
  };
  const importSummary = useMemo(() => {
    if (modal !== 'import') return null;
    try {
      const data = JSON.parse(modalText);
      if (!Array.isArray(data?.requests)) return null;
      return {
        requests: data.requests.length,
        collections: new Set(data.requests.map((item: unknown) =>
          item && typeof item === 'object' && 'collection' in item ? item.collection : undefined,
        ).filter((collection: unknown) => typeof collection === 'string')).size,
        environments: Array.isArray(data.environments) ? data.environments.length : 0,
        requestNames: data.requests.slice(0, 5).map((item: unknown) =>
          item && typeof item === 'object' && 'name' in item && typeof item.name === 'string'
            ? item.name : 'Untitled request',
        ) as string[],
      };
    } catch {
      return null;
    }
  }, [modal, modalText]);
  const folderImportCount = (() => {
    if (modal !== 'import') return 0;
    try {
      const v = folderValuesIn(modalText);
      return v ? Object.keys(v).length : 0;
    } catch {
      return -1;
    }
  })();
  const download = () => {
    try {
      if (exportSafetyApproval !== modalText)
        throw Error('Scan and approve this exact export copy before downloading.');
      parseWorkspace(modalText);
      const a = document.createElement('a');
      const blob = URL.createObjectURL(new Blob([modalText], { type: 'application/json' }));
      a.href = blob;
      a.download = 'intend-workspace.json';
      a.click();
      URL.revokeObjectURL(blob);
      setNotice('Reviewed file downloaded. No file was sent to anyone.');
      setModal(null);
    } catch (e) {
      setNotice(String(e));
    }
  };
  const reviewFiles = async (files: File[]) => {
    if (!loaded || loadError || projectTransition.current || !files.length) return;
    const generation = sessionGeneration.current;
    try {
      const { batchSources, identifySource, zipSources } = await import('./lib/import-batch');
      if (generation !== sessionGeneration.current || projectTransition.current)
        throw Error('Project changed while import tools loaded. Start import review again.');
      if (files.length > 1000 || files.reduce((n, f) => n + f.size, 0) > 20 * 1024 * 1024)
        throw Error('Batch exceeds 1,000 files or 20 MB');
      if (files.some((f) => !/\.(json|ya?ml|bru|har|zip)$/i.test(f.name)))
        throw Error('Choose JSON, YAML, Bruno, HAR or one ZIP collection. No file was imported.');
      let text = '';
      let warnings: string[] = [];
      let format: ImportFormat = 'batch';
      if (files.some((f) => f.name.toLowerCase().endsWith('.zip'))) {
        if (files.length !== 1) throw Error('Choose one ZIP or a batch of individual files.');
        const result = zipSources(new Uint8Array(await files[0].arrayBuffer()));
        format = 'zip';
        text = JSON.stringify(result.workspace, null, 2);
        warnings = result.warnings;
      } else {
        const sources = await Promise.all(files.map(async (file) => ({
          name: file.webkitRelativePath || file.name, text: await file.text(),
        })));
        if (sources.length === 1) format = identifySource(sources[0].text, sources[0].name);
        if (format === 'intend' && sources.length === 1 && files[0].name.toLowerCase().endsWith('.json')) {
          // Preserve folder records for the separate merge review.
          text = sources[0].text;
        } else {
          const result = batchSources(sources);
          text = JSON.stringify(result.workspace, null, 2);
          warnings = result.warnings;
        }
      }
      if (generation !== sessionGeneration.current || projectTransition.current)
        throw Error('Project changed while files were read. Start import review again.');
      setMergeImport(false);
      setMergeReview('');
      setMergeChanges('');
      setFolderMerge(null);
      setReviewedImportFormat(format);
      setModalText(text);
      setModal('import');
      setNotice(
        warnings.length
          ? warnings.join(' ')
          : 'Files opened for review. Nothing imported or sent yet.',
      );
    } catch (error) {
      setNotice(String(error));
    }
  };
  const reviewPastedSource = async (source: string) => {
    const generation = sessionGeneration.current;
    const { identifySource, parseSource, structured } = await import('./lib/import-batch');
    if (projectTransition.current || generation !== sessionGeneration.current)
      throw Error('Project changed. Open Import again to review this source.');
    if (new TextEncoder().encode(source).length > 20 * 1024 * 1024)
      throw Error('Import exceeds 20 MB.');
    const format = identifySource(source);
    if (format === 'curl') {
      const { fromCurl } = await import('./lib/importers');
      const cleanSource = source.trim();
      const request = fromCurl(cleanSource);
      if (projectTransition.current || generation !== sessionGeneration.current)
        throw Error('Project changed. Open Import again to review this command.');
      setReviewedImportFormat(format);
      setReviewedCurl({ source: cleanSource, request });
      setModalText(cleanSource);
      setModal('curl');
      return;
    }
    const parsed = parseSource(source, 'pasted.json');
    setMergeImport(false);
    setMergeReview('');
    setMergeChanges('');
    setFolderMerge(null);
    setReviewedImportFormat(format);
    setModalText(JSON.stringify(format === 'intend' ? structured(source) : parsed, null, 2));
    setModal('import');
  };
  const importWorkspace = async () => {
    try {
      const { parseSource } = await import('./lib/import-batch');
      const { importPlan } = await import('./lib/import-merge');
      const incoming = parseSource(modalText, 'review.json');
      const folderRecords = folderValuesIn(modalText);
      if (folderRecords && (!folderMerge || folderMerge.anchor !== modalText))
        throw Error('Review the folder values merge first. Source or values changed after review.');
      const ids = new Set(workspace.requests.map((r) => r.id));
      if (
        incoming.environments.some((e) =>
          workspace.environments.some(
            (x) => x.id === e.id && JSON.stringify(x) !== JSON.stringify(e),
          ),
        )
      )
        throw Error(
          'An imported environment ID has different settings. Rename its ID in the preview to avoid binding requests to the wrong environment.',
        );
      if (!mergeImport && incoming.requests.some((r) => ids.has(r.id)))
        throw Error(
          'An imported request ID already exists. Import into a new workspace or change the duplicated IDs; no overwrite performed.',
        );
      if (!incoming.environments.some((e) => e.id === incoming.selectedEnvironment))
        throw Error(
          'Imported selected environment is missing. Set selectedEnvironment to an environment ID in the preview.',
        );
      const mapped = incoming.requests.map((r) => ({
        ...r,
        environmentId: r.environmentId || incoming.selectedEnvironment,
      }));
      if (mapped.some((r) => !incoming.environments.some((e) => e.id === r.environmentId)))
        throw Error(
          'An imported request references a missing environment. Map it explicitly in the preview.',
        );
      if (
        incoming.extensions?.length &&
        JSON.stringify(incoming.extensions) !== JSON.stringify(workspace.extensions || [])
      )
        throw Error(
          'Import extension packs separately in Settings after reviewing their effects; request import was not applied.',
        );
      const plan = importPlan(
        workspace,
        { ...incoming, requests: mapped },
        mergeImport,
        activeRequestIds(),
        mergeImport ? fieldChoices : undefined,
      );
      if (
        mergeImport &&
        mergeReview !== JSON.stringify({ workspace, source: modalText, choices: fieldChoices })
      ) {
        setMergeReview('');
        throw Error(
          'Review the exact merge changes first. Workspace or import changed after review.',
        );
      }
      const merged = {
        ...workspace,
        extensionPacks: mergeWorkspacePacks(
          workspace.extensionPacks || [],
          incoming.extensionPacks || [],
        ),
        requests: plan.requests,
        environments: [
          ...workspace.environments,
          ...incoming.environments.filter(
            (e) => !workspace.environments.some((x) => x.id === e.id),
          ),
        ],
      };
      parseWorkspace(JSON.stringify(merged));
      const applied = folderRecords
        ? await command<{ added: number; replaced: number; unchanged: number }>(
            'import_folder_merge',
            { records: folderRecords, revision: folderMerge!.revision },
          )
        : null;
      change(() => merged);
      setMergeReview('');
      setFolderMerge(null);
      if (plan.changes[0]) select(plan.changes[0].id);
      setModal(null);
      setNotice(
        'Imported into the in-memory workspace. Review before sending, then save.' +
          (applied
            ? ` Saved folder values applied now: ${applied.added} added, ${applied.replaced} replaced, ${applied.unchanged} unchanged; plaintext records kept absent from the file stay.`
            : ''),
      );
    } catch (e) {
      setNotice(`Import rejected: ${e}`);
    }
  };
  const previewLegacy = async () => {
    try {
      const preview = await command<{
        requests: ApiRequest[];
        environments: Environment[];
        warnings: string[];
      }>('preview_legacy');
      setModalText(JSON.stringify(preview, null, 2));
      setModal('legacy');
    } catch (e) {
      setNotice(String(e));
    }
  };
  const chatContext = () =>
    JSON.stringify({
      includeComparison,
      comparison: includeComparison ? comparison : null,
      aiTask,
      mcpTool: enableMcpTool ? mcpTool : null,
      reviewedMcp: shareMcp ? mcpSnippet : '',
      pythonTools,
      agentLayer,
      request,
      environment,
      providerId,
      provider,
      model,
      includeBody,
      includeResponse,
      response: includeResponse ? result : null,
      reviewedSource: shareSource ? sourceSnippet : '',
      reviewedSourceName:
        sourceTabs.find((f) => f.id === sourceSelected)?.name || 'reviewed-snippet.py',
      reviewedSourceTree: shareSourceTree ? sourceTreeAnalysis : '',
    });
  useEffect(() => {
    if (conversationContext.current && conversationContext.current !== chatContext()) {
      setConversation([]);
      conversationContext.current = '';
      setApprove(false);
    }
  }, [
    includeComparison,
    comparison,
    aiTask,
    enableMcpTool,
    mcpTool,
    shareMcp,
    mcpSnippet,
    pythonTools,
    agentLayer,
    request,
    environment,
    providerId,
    provider,
    model,
    includeBody,
    includeResponse,
    result,
    shareSource,
    sourceSnippet,
    shareSourceTree,
    sourceTreeAnalysis,
  ]);
  const reviewFingerprint = () =>
    JSON.stringify({
      includeComparison,
      comparison: includeComparison ? comparison : null,
      aiTask,
      mcpTool: enableMcpTool ? mcpTool : null,
      reviewedMcp: shareMcp ? mcpSnippet : '',
      pythonTools,
      agentLayer,
      stream: assistantStream,
      request,
      environment,
      prompt,
      providerId,
      provider,
      model,
      includeBody,
      includeResponse,
      response: includeResponse ? result : null,
      reviewedSource: shareSource ? sourceSnippet : '',
      reviewedSourceName:
        sourceTabs.find((f) => f.id === sourceSelected)?.name || 'reviewed-snippet.py',
      reviewedSourceTree: shareSourceTree ? sourceTreeAnalysis : '',
      conversation: followups ? conversation : [],
    });
  const assistantResponse =
    result &&
    request &&
    !['running', 'connecting'].includes(result.state) &&
    runFingerprints.current[selected] === JSON.stringify({ request, environment })
      ? result
      : undefined;
  const reportAssistantIssue = (message: string) => {
    setAssistantIssue(message);
    setNotice(message);
  };
  useEffect(() => setAssistantIssue(''), [selected]);
  const ask = async () => {
    if (!request || agentBusy || modelsBusy || projectTransition.current) return;
    setAssistantIssue('');
    if (aiTask === 'project' && (!agentLayer || (!shareSourceTree && !shareSource))) {
      reportAssistantIssue(
        'Project investigation needs Python agent layer and an explicitly selected reviewed source snippet or folder report.',
      );
      return;
    }
    if (
      includeComparison &&
      (!comparison ||
        comparison.requestId !== selected ||
        comparison.fingerprint !== JSON.stringify({ request, environment, projectId }))
    ) {
      setApprove(false);
      reportAssistantIssue('Comparison context changed. Select exact runs again.');
      return;
    }
    if (approvedSnapshot.current !== reviewFingerprint()) {
      setApprove(false);
      reportAssistantIssue('Context changed after review. Review it again before investigating.');
      return;
    }
    if (includeResponse && !assistantResponse) {
      setApprove(false);
      reportAssistantIssue('Send the current request or turn off response context.');
      return;
    }
    const generation = sessionGeneration.current;
    if (followups && conversation.length && conversationContext.current !== chatContext()) {
      setConversation([]);
      conversationContext.current = '';
      setApprove(false);
      reportAssistantIssue('Conversation context changed. History cleared. Review the current context again.');
      return;
    }
    if (!approve) {
      reportAssistantIssue('Review the context choices and confirm before asking the agent.');
      return;
    }
    let host = '';
    try {
      host = new URL(provider).hostname;
    } catch {
      reportAssistantIssue('Invalid provider URL');
      return;
    }
    const remote = !['localhost', '127.0.0.1', '[::1]'].includes(host);
    if (
      remote &&
      !window.confirm(
        `Send your prompt and the reviewed redacted context to ${host}? Up to four model calls, 1,200 output tokens each. Provider usage may consume paid credits. Confirm your provider’s current free quota or pricing first.`,
      )
    )
      return;
    setAiStreamPreview('');
    setAgentBusy(true);
    setAgent(null);
    setApprove(false);
    setNotice('');
    try {
      await secret('ai:provider', aiKey);
      agentFingerprint.current = JSON.stringify({ request, environment });
      const answer = await command<AgentResult>('ask_agent', {
        input: {
          includeComparison,
          requireMatchingConfiguration: comparison?.requireMatchingConfiguration || false,
          beforeId: comparison?.beforeId,
          afterId: comparison?.afterId,
          task: aiTask,
          provider: providerId,
          baseUrl: provider,
          model,
          prompt,
          request,
          response: assistantResponse || null,
          includeBody,
          includeResponse,
          mcpTool: enableMcpTool ? mcpTool : null,
          reviewedMcp: shareMcp ? mcpSnippet : '',
          pythonTools,
          agentLayer: agentLayer ? 'python' : 'java',
          stream: assistantStream,
          conversation: followups ? conversation : [],
          reviewedSource: shareSource ? sourceSnippet : '',
          reviewedSourceName:
            sourceTabs.find((f) => f.id === sourceSelected)?.name || 'reviewed-snippet.py',
          reviewedSourceTree: shareSourceTree ? sourceTreeAnalysis : '',
          allowRemote: remote,
        },
      });
      if (
        generation === sessionGeneration.current &&
        latestRequest.current?.id === answer.requestId &&
        JSON.stringify({
          request: latestRequest.current,
          environment: latestEnvironment.current,
        }) === agentFingerprint.current
      ) {
        setAgent(answer);
        setAnswerPrompt(prompt);
        setPrompt('');
        conversationContext.current = chatContext();
        setConversation(
          (previous) =>
            [
              ...(followups ? previous : []),
              { role: 'user', content: prompt },
              { role: 'assistant', content: answer.answer },
            ].slice(-8) as { role: 'user' | 'assistant'; content: string }[],
        );
      } else
        reportAssistantIssue(
          'Investigation finished, but the selected request changed. Run it again against the current request.',
        );
      setApprove(false);
    } catch (e) {
      reportAssistantIssue(String(e));
    } finally {
      setAgentBusy(false);
      setAiStreamPreview('');
    }
  };
  useEffect(() => {
    if (!agentBusy) {
      setModelReview(null);
      return;
    }
    let alive = true;
    const timer = setInterval(() => {
      command<any>('poll_model_review')
        .then((review) => {
          if (alive && review.waiting)
            setModelReview((current) => (current?.id === review.id ? current : review));
        })
        .catch(() => {});
    }, 250);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [agentBusy]);
  useEffect(() => {
    setModelReviewConsent(false);
  }, [modelReview?.id]);
  useEffect(() => {
    if (!agentBusy) return;
    let alive = true;
    const timer = setInterval(() => {
      command<{ streaming: boolean; preview: string }>('poll_ai_stream')
        .then((r) => {
          if (alive && r.streaming) setAiStreamPreview(r.preview);
        })
        .catch(() => {});
    }, 250);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [agentBusy]);
  const reviewPatch = () => {
    if (agent?.proposal && agent.requestId === selected) {
      setModalText(JSON.stringify(agent.proposal, null, 2));
      setModal('patch');
    }
  };
  const applyPatch = () => {
    try {
      if (
        !agent ||
        agent.requestId !== selected ||
        JSON.stringify({ request, environment }) !== agentFingerprint.current
      )
        throw Error(
          'The selected request changed. Run a new investigation before applying a patch.',
        );
      const patch = JSON.parse(modalText);
      if (
        !patch ||
        Array.isArray(patch) ||
        Object.keys(patch).some(
          (k) => !['method', 'url', 'body', 'notes', 'assertions'].includes(k),
        ) ||
        Object.entries(patch).some(([k, v]) => k !== 'assertions' && typeof v !== 'string')
      )
        throw Error('Only method,url,body,notes and bounded declarative assertions allowed');
      if (aiTask === 'docs' && Object.keys(patch).some((k) => k !== 'notes'))
        throw Error('Documentation task allows notes only');
      if (aiTask === 'tests' && Object.keys(patch).some((k) => k !== 'assertions'))
        throw Error('Tests task cannot change behavior');
      if (patch.assertions !== undefined) patch.assertions = reviewedAssertions(patch.assertions);
      if (
        patch.method &&
        !['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(patch.method)
      )
        throw Error('Unsupported method');
      update(patch);
      setModal(null);
      setNotice('Reviewed patch applied to the editor only. Nothing sent or saved.');
    } catch (e) {
      setNotice(String(e));
    }
  };
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (onboardingActive || collectionToDelete || reviewPending.current) return;
      if (e.key === 'Escape' && quickOpen) {
        setQuickOpen(false);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !modal) {
        e.preventDefault();
        setQuickQuery('');
        setQuickOpen(true);
        return;
      }
      if (quickOpen) return;
      if (e.key === 'Escape' && modal === 'new') {
        e.preventDefault();
        setModal(null);
        return;
      }
      if (
        projectTransition.current ||
        !loaded ||
        loadError ||
        modal ||
        e.defaultPrevented ||
        e.repeat
      )
        return;
      if (sendButton.current && matchesHotkey(e, 'mod+enter') && !e.isComposing) {
        e.preventDefault();
        sendButton.current.click();
      } else if (matchesHotkey(e, hotkeys.save)) {
        e.preventDefault();
        void save();
      } else if (matchesHotkey(e, hotkeys.newRequest)) {
        e.preventDefault();
        add(request?.collection);
      } else if (matchesHotkey(e, hotkeys.findRequest)) {
        e.preventDefault();
        setPanel('Collections');
        requestAnimationFrame(() =>
          document.querySelector<HTMLInputElement>('[aria-label="Search requests"]')?.focus(),
        );
      }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  });
  useEffect(() => {
    setBrowseJson(false);
    setPreviewImage(false);
    setBodyMode('pretty');
    setOauthClientSecret('');
    setOauthCanRefresh(false);
  }, [selected]);
  useEffect(() => {
    setBrowseJson(false);
    setPreviewImage(false);
    setBodyMode('pretty');
  }, [result?.id]);
  useEffect(() => {
    setQueryResult(null);
    querySnapshot.current = null;
  }, [selected, result?.id, result?.body, queryKind, queryExpression]);
  const setupTabs: (keyof typeof requestTabIcons)[] =
    request?.protocol === 'sse'
      ? ['Body', 'Params', 'Headers', 'Auth']
      : request?.protocol === 'mqtt' || request?.protocol === 'socketio'
        ? ['Body', 'Auth']
        : request?.protocol === 'ai'
          ? ['Body']
          : ['Params', 'Headers', 'Body', 'Auth', 'Tests'];
  const contextualTools = [
    'Captures',
    'Docs',
    'Security',
    'MCP',
    ...(request?.protocol === 'mqtt'
      ? ['MQTT']
      : request?.protocol === 'socketio'
        ? ['Socket.IO']
        : request?.protocol === 'grpc'
          ? ['gRPC']
          : []),
    ...(['http', 'graphql'].includes(request?.protocol || '') ? ['Benchmark'] : []),
  ];
  useEffect(() => {
    if (request && !setupTabs.some((tab) => tab === editor) && !contextualTools.includes(editor)) {
      const tab = defaultRequestTab(request.protocol);
      setEditor(tab);
      setRequestHeight((height) => Math.max(height, requestTabHeight(tab, request.protocol)));
    }
  }, [request?.protocol]);
  const protocolEditor = protocolEditors[request?.protocol || 'http'];
  const ProtocolIcon = protocolEditor.icon;
  const payloadObject = useMemo(
    () => request?.body && ['grpc', 'mqtt', 'socketio'].includes(request.protocol)
      ? requestObject(request.body)
      : undefined,
    [request?.protocol, request?.body],
  );
  const payloadInvalid = Boolean(
    request?.body.trim() && ['grpc', 'mqtt', 'socketio'].includes(request.protocol) && !payloadObject,
  );
  const variablesInvalid = Boolean(request?.protocol === 'graphql' &&
    request.variables.trim() && !requestObject(request.variables));
  const protocolCodeEditor = request && (
    <section className="request-section payload-code-section">
      <header className="request-section-heading">
        <RequestSectionTitle icon={ProtocolIcon}>{protocolEditor.title}</RequestSectionTitle>
        <span className="request-code-language">{protocolEditor.language}</span>
        {protocolEditor.example && !request.body.trim() && (
          <button onClick={() => update({ body: protocolEditor.example })}>
            <FileCode2 size={14} aria-hidden="true" /> Insert example
          </button>
        )}
        {request.protocol !== 'graphql' && (
          <div className="body-editor-actions">
            <button
              disabled={!request.body.trim()}
              onClick={() => {
                try {
                  const body = formatJsonBody(request.body);
                  update({ body });
                  setBodyFeedback({ requestId: request.id, body, message: 'JSON formatted.' });
                } catch (error) {
                  setBodyFeedback({
                    requestId: request.id,
                    body: request.body,
                    message: error instanceof SyntaxError
                      ? 'Formatting requires valid JSON without comments.'
                      : String(error),
                  });
                }
              }}
            >
              <Braces size={14} aria-hidden="true" /> Format JSON
            </button>
            {bodyFeedback?.requestId === request.id && bodyFeedback.body === request.body && (
              <span role="status">{bodyFeedback.message}</span>
            )}
          </div>
        )}
      </header>
      <VariableField
        label="Request body"
        className="code-editor"
        invalid={payloadInvalid}
        multiline
        value={request.body}
        onValue={(body) => update({ body })}
        placeholder={request.protocol === 'graphql' ? 'Write a query or mutation' : 'Enter ' + protocolEditor.title.toLowerCase()}
      />
      {payloadInvalid && (
        <p className="request-field-error" role="status">Enter a valid JSON object for this configuration.</p>
      )}
      {request.protocol === 'grpc' && <p className="request-section-note">Set the fully qualified service, method, and JSON message.</p>}
      {request.protocol === 'socketio' && <p className="request-section-note">Set the Engine.IO path and the events to receive. Use the URL path for the namespace.</p>}
      {request.protocol === 'mqtt' && <p className="request-section-note">Set topic filters and QoS. Optional fields include clientId and keepAliveSeconds.</p>}
    </section>
  );
  const sendSocketMessage = async () => {
    if (!request || !live) return;
    if (
      request.protocol === 'socketio' &&
      !window.confirm(
        'Emit this reviewed Socket.IO event to the connected server? It may change server data or trigger subscribers.',
      )
    )
      return;
    if (
      request.protocol === 'mqtt' &&
      !window.confirm(
        'Publish this MQTT message to the connected broker? This may trigger subscribers. Retained messages remain on the broker until replaced or cleared.',
      )
    )
      return;
    try {
      await command('send_message', {
        id: runIds[selected],
        message: socketMessage,
      });
      setNotice('');
    } catch (e) {
      setNotice(String(e));
    }
  };
  const autoResponseView = useMemo(
    () => result && request ? automaticResponseView(result, request.protocol) : 'text',
    [result, request?.protocol],
  );
  const imageResponse = bodyMode !== 'raw' && (previewImage || (!browseJson && autoResponseView === 'image'));
  const jsonResponse = bodyMode !== 'raw' && browseJson && !imageResponse;
  const rawResponseSource = result?.imagePreview || result?.body || '';
  const responseContent = bodyMode === 'raw'
    ? rawResponseSource
    : !result || autoResponseView === 'html' ? result?.body || '' : displayBody(result.body, bodyMode);
  const responseMatchesText = Boolean(
    result && responseTab === 'Body' && !jsonResponse && !imageResponse &&
      (!result.error || queryResult) && (request?.protocol !== 'sse' || queryResult || bodyMode === 'raw'),
  );
  const responseMatchCount = useMemo(() => {
    if (!responseMatchesText || !result || !responseSearch) return 0;
    const visibleText = queryResult?.output ??
      (result.events.length ? result.events.join(request?.protocol === 'sse' ? '' : '\n') : responseContent);
    return occurrences(visibleText, responseSearch);
  }, [responseMatchesText, result, responseSearch, queryResult, request?.protocol, responseContent]);
  const navigableMatches = Math.min(responseMatchCount, 1000);
  const activeResponseMatch = navigableMatches ? Math.min(responseMatch, navigableMatches - 1) : -1;
  function moveResponseMatch(direction: number) {
    if (navigableMatches) {
      setResponseMatch((activeResponseMatch + direction + navigableMatches) % navigableMatches);
    }
  }
  useEffect(() => setResponseMatch(0), [responseSearch, result?.id, bodyMode, queryResult]);
  useEffect(() => {
    if (activeResponseMatch >= 0) {
      document.querySelector('#response-view-panel [data-current-match]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [activeResponseMatch, responseSearch, result?.id, queryResult, bodyMode]);
  const groups = [...new Set(workspace.requests.map((r) => r.collection))];
  const collectionDeleteCount = collectionToDelete
    ? workspace.requests.filter((r) => collectionContains(collectionToDelete, r.collection)).length
    : 0;
  const workspaceSecondaryActions = (
    <>
      <button
        aria-label="Getting started"
        title="Getting started"
        disabled={!loaded || loadError}
        onClick={openGettingStarted}
      >
        Getting started
      </button>
      <button onClick={() => {
        setSettingsSection('Account');
        setModal('settings');
      }}>Account settings</button>
    </>
  );
  const themeToggleLabel = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  const live = Boolean(runIds[selected]);
  return (
    <div
      className={`app-shell ${sidebarOpen ? '' : 'sidebar-collapsed'}`}
      inert={onboardingActive || undefined}
      onDragEnter={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          dragDepth.current++;
          setFileDrag(true);
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = loaded && !loadError ? 'copy' : 'none';
        }
      }}
      onDragLeave={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (!dragDepth.current) setFileDrag(false);
        }
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        dragDepth.current = 0;
        setFileDrag(false);
        if (modal && modal !== 'importStart') {
          setNotice('Close the current review before dropping another collection.');
          return;
        }
        if (panel === 'Explorer' && modal !== 'importStart') {
          setNotice(
            'Use the explicit source folder control. Files are not imported or shared from Explorer.',
          );
          return;
        }
        void reviewFiles(Array.from(e.dataTransfer.files));
      }}
      onKeyDownCapture={(e) => {
        if (projectTransition.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      {fileDrag && (
        <div className="file-drop-overlay" role="status">
          <div>
            <ArrowDownToLine size={28} />
            <h2>Drop collections to review</h2>
            <p>JSON, YAML, Bruno, HAR or one ZIP. No request or script will run.</p>
          </div>
        </div>
      )}
      {gitBranchReview && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 1000 }}
          role="dialog"
          aria-label="Review local branch operation"
        >
          <div className="modal">
            <h2>Review local branch operation</h2>
            <p>
              {gitBranchReview.action === 'create' ? 'Create' : 'Switch to'}:{' '}
              {gitBranchReview.target}
            </p>
            <p>Current branch: {gitBranchReview.current}</p>
            <p>{gitBranchReview.notice}</p>
            <button disabled={gitColBusy} onClick={gitBranchApply}>
              Confirm local branch operation
            </button>
            <button disabled={gitColBusy} onClick={() => setGitBranchReview(null)}>
              Cancel branch operation
            </button>
          </div>
        </div>
      )}
      {gitDiff && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 1000 }}
          role="dialog"
          aria-label="Collection version comparison"
        >
          <div className="modal" style={{ width: 'min(1000px,94vw)' }}>
            <h2>Collection version comparison</h2>
            <p>
              {gitDiff.before.slice(0, 10)} to {gitDiff.after.slice(0, 10)}
            </p>
            <p className="muted">{gitDiff.notice}</p>
            <pre
              aria-label="Collection version diff"
              style={{
                maxHeight: '55vh',
                overflow: 'auto',
                whiteSpace: 'pre-wrap',
                overflowWrap: 'anywhere',
              }}
            >
              {gitDiff.diff || 'No mirror content differences between these commits.'}
            </pre>
            <button onClick={() => setGitDiff(null)}>Close comparison</button>
          </div>
        </div>
      )}
      {gitColReview && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 1000 }}
          role="dialog"
          aria-label="Review collection commit"
        >
          <div className="modal">
            <h2>Review collection commit</h2>
            <p>
              {gitColReview.requests} requests, branch {gitColReview.branch}.
            </p>
            <p className="muted">{gitColReview.privacy}</p>
            {gitColReview.collisionsTotal > 0 && (
              <>
                <p>
                  <strong>
                    {gitColReview.collisionsTotal} file
                    {gitColReview.collisionsTotal === 1 ? '' : 's'} block
                    {gitColReview.collisionsTotal === 1 ? 's' : ''} this commit:
                  </strong>
                </p>
                <ul>
                  {gitColReview.collisions.map((c) => (
                    <li key={c.path}>
                      {c.path} - {c.reason}
                    </li>
                  ))}
                </ul>
                <p className="muted">
                  Move or restore these outside INTEND, then review again. Nothing has been written.
                </p>
              </>
            )}
            {gitColReview.collisionsTotal === 0 && gitColReview.changesTotal === 0 && (
              <p className="muted">No collection changes to commit.</p>
            )}
            {gitColReview.collisionsTotal === 0 && gitColReview.changesTotal > 0 && (
              <>
                <p>
                  {gitColReview.changesTotal} mirror file change
                  {gitColReview.changesTotal === 1 ? '' : 's'}:
                </p>
                <ul style={{ maxHeight: '180px', overflowY: 'auto' }}>
                  {gitColReview.changes.map((c) => (
                    <li key={c.kind + ':' + c.path}>
                      {c.kind === 'new' ? 'New' : c.kind === 'changed' ? 'Changed' : 'Deleted'}:{' '}
                      {c.path}
                    </li>
                  ))}
                </ul>
                {gitColReview.changesTotal > gitColReview.changes.length && (
                  <p className="muted">Showing first {gitColReview.changes.length}.</p>
                )}
              </>
            )}
            <label>
              Commit message
              <input
                aria-label="Commit message"
                value={gitColMsg}
                onChange={(e) => setGitColMsg(e.target.value)}
              />
            </label>
            <button
              className="primary"
              disabled={
                gitColBusy ||
                !gitColMsg.trim() ||
                gitColReview.collisionsTotal > 0 ||
                gitColReview.changesTotal === 0
              }
              onClick={gitColCommit}
            >
              Commit locally
            </button>
            <button disabled={gitColBusy} onClick={() => setGitColReview(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {!loaded && (
        <div className="modal-backdrop" style={{ zIndex: 1000 }} role="status">
          <div className="modal">
            <h2>Opening local workspace...</h2>
            <p>Your saved data loads before editing is available.</p>
          </div>
        </div>
      )}
      {switching && (
        <div className="modal-backdrop" style={{ zIndex: 1000 }} role="alert">
          <div className="modal">
            <h2>{updateBusy ? 'Installing verified update...' : 'Opening project...'}</h2>
            <p>
              {updateBusy
                ? 'Keep INTEND open until installation finishes.'
                : 'Stopping sessions and loading the separate workspace.'}
            </p>
          </div>
        </div>
      )}
      {modal === 'new' && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Create request">
          <div className="modal new-request-modal">
            <button
              className="new-close"
              aria-label="Close new request"
              onClick={() => setModal(null)}
            >
              ×
            </button>
            <h2>New request</h2>
            <p>Choose a protocol. The request opens as an unsaved local draft; nothing is sent.</p>
            {loadError && (
              <div className="info-box" role="alert">
                <strong>Workspace unavailable</strong>
                <p>
                  The workspace could not be loaded. Creating requests is disabled to protect your
                  saved data.
                </p>
                {!native() && !isDevelopmentPreviewOrigin() ? (
                  <a href={developmentPreviewUrl}>Open the development preview on localhost</a>
                ) : !native() ? (
                  <>
                    <p>
                      Connect the development gateway using the session token printed in the preview
                      log. If you already connected, check that the gateway is running and the token
                      is current.
                    </p>
                    <button
                      onClick={() => {
                        setSettingsSection('General');
                        setModal('settings');
                      }}
                    >
                      Connect development gateway
                    </button>
                  </>
                ) : (
                  <p>
                    Resolve the workspace load error shown in the status bar, then reopen the app.
                  </p>
                )}
              </div>
            )}
            {modalFeedback && (
              <p role="status" className="modal-feedback">
                {modalFeedback}
              </p>
            )}
            <div className="protocol-cards">
              {requestKinds.map((p) => (
                <button
                  key={p.id}
                  aria-pressed={newProtocol === p.id}
                  className={newProtocol === p.id ? 'selected' : ''}
                  onClick={() => setNewProtocol(p.id)}
                >
                  <strong data-protocol={p.id === 'http' ? undefined : p.id}><ProtocolMark protocol={p.id} /> {p.name}</strong>
                  <span>{p.description}</span>
                </button>
              ))}
            </div>
            <div className="new-request-actions">
              <button onClick={() => setModal(null)}>Cancel</button>
              <button
                className="primary"
                disabled={!loaded || loadError || switching}
                onClick={() => createRequest(newProtocol)}
              >
                Create request
              </button>
            </div>
          </div>
        </div>
      )}
      {quickOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Go to request or destination"
        >
          <div className="modal quick-open">
            <button
              className="new-close"
              aria-label="Close search"
              onClick={() => setQuickOpen(false)}
            >
              ×
            </button>
            <h2>Go to...</h2>
            <input
              autoFocus
              aria-label="Find item"
              value={quickQuery}
              placeholder="Search requests and destinations"
              onChange={(e) => setQuickQuery(e.target.value)}
            />
            <div className="quick-results">
              {workspace.requests
                .filter((r) =>
                  (r.name + ' ' + r.collection + ' ' + r.protocol + ' ' + r.method)
                    .toLowerCase()
                    .includes(quickQuery.toLowerCase()),
                )
                .slice(0, 30)
                .map((r) => (
                  <button
                    key={r.id}
                    onClick={() => {
                      setSourceSelected('');
                      setPanel('Collections');
                      select(r.id);
                      setQuickOpen(false);
                    }}
                  >
                    <RequestMark request={r} />
                    <span>
                      {r.name}
                      <small>{r.collection}</small>
                    </span>
                  </button>
                ))}
              {['Collections', 'Environments', 'History', 'Explorer', 'Runner']
                .filter((n) =>
                  (n === 'Explorer' ? 'Source' : n === 'Runner' ? 'Workflows' : n)
                    .toLowerCase()
                    .includes(quickQuery.toLowerCase()),
                )
                .map((n) => (
                  <button
                    key={n}
                    onClick={() => {
                      setPanel(n);
                      if (n === 'Environments') setHomeOpen(false);
                      setQuickOpen(false);
                    }}
                  >
                    {n === 'Explorer' ? 'Source' : n === 'Runner' ? 'Workflows' : n}
                  </button>
                ))}
              {!workspace.requests.some((r) =>
                (r.name + ' ' + r.collection + ' ' + r.protocol + ' ' + r.method)
                  .toLowerCase()
                  .includes(quickQuery.toLowerCase()),
              ) &&
                quickQuery && (
                  <p className="muted">No matching requests. Try a name,collection or protocol.</p>
                )}
            </div>
            <p className="muted">Search opens an item. It never sends a request.</p>
          </div>
        </div>
      )}
      <datalist id="intend-common-header-names">
        {[
          'Accept',
          'Authorization',
          'Content-Type',
          'User-Agent',
          'X-API-Key',
          'Cache-Control',
          'Idempotency-Key',
          'If-None-Match',
          'X-Request-ID',
        ].map((h) => (
          <option key={h} value={h} />
        ))}
      </datalist>
      <header
        className={native() && /Macintosh/.test(navigator.userAgent) ? 'titlebar macos-titlebar' : 'titlebar'}
        data-tauri-drag-region
      >
        <button
          className="icon sidebar-toggle"
          title={sidebarOpen ? 'Collapse left sidebar' : 'Expand left sidebar'}
          aria-label={sidebarOpen ? 'Collapse left sidebar' : 'Expand left sidebar'}
          aria-expanded={sidebarOpen}
          onClick={() => setSidebarOpen(!sidebarOpen)}
        >
          {sidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
        </button>
        <button
          className="global-request-search"
          aria-label="Find request globally"
          onClick={() => {
            setQuickQuery('');
            setQuickOpen(true);
          }}
        >
          <Search size={14} aria-hidden="true" />
          <span>Search workspace</span>
          <kbd>{/Macintosh/.test(navigator.userAgent) ? '⌘ K' : 'Ctrl K'}</kbd>
        </button>
        <div className="titlebar-actions" data-tauri-drag-region>
          <button aria-label="Settings" title="Settings" onClick={() => setModal('settings')}>
            Settings
          </button>
          <button
            aria-label="Toggle Assistant"
            title={assistantOpen ? 'Collapse right sidebar' : 'Expand right sidebar'}
            aria-expanded={assistantOpen}
            className={assistantOpen ? 'active-tool' : ''}
            onClick={() => setAssistantOpen((v) => !v)}
          >
            {assistantOpen ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
          </button>
          {!native() && workspaceSecondaryActions}
          <details
            className="titlebar-more"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && event.currentTarget.open) {
                event.stopPropagation();
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary')?.focus();
              }
            }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
            }}
          >
            <summary aria-label="Workspace options" title="Workspace options">
              <Ellipsis size={18} aria-hidden="true" />
            </summary>
            <div className="titlebar-menu" onClick={(event) => {
              if ((event.target as HTMLElement).closest('button')) {
                const menu = event.currentTarget.closest('details');
                if (menu) {
                  menu.open = false;
                  menu.querySelector('summary')?.focus();
                }
              }
            }}>
              <button aria-pressed={preferSideBySide} onClick={() => {
                setPreferSideBySide(!preferSideBySide);
                localStorage.setItem('intend-side-by-side', String(!preferSideBySide));
                if (!preferSideBySide && workbenchWidth < 720)
                  setNotice('Side-by-side layout will open when the workbench is wider.');
              }}>
                Side-by-side layout
              </button>
              {native() && workspaceSecondaryActions}
            </div>
          </details>
          <button
            className="icon product-theme"
            aria-label={themeToggleLabel}
            title={themeToggleLabel}
            onClick={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
          </button>
        </div>
      </header>
      <main>
        <aside
          className="section-explorer"
          style={
            {
              width: explorerWidth,
              '--explorer-width': `${explorerWidth}px`,
            } as React.CSSProperties
          }
        >
          <nav className="rail" aria-label="Workspace panels">
            {[
              { name: 'Collections', icon: Folder },
              { name: 'Environments', icon: Globe },
              { name: 'History', icon: Clock },
              { name: 'Explorer', icon: FileCode2 },
              { name: 'Runner', icon: Workflow },
            ].map(({ name, icon: Icon }) => (
              <button
                key={name}
                aria-label={name}
                title={name}
                aria-current={panel === name ? 'page' : undefined}
                className={panel === name ? 'selected' : ''}
                onClick={() => {
                  setPanel(name);
                  if (name === 'Environments' || name === 'Runner' || name === 'History') {
                    setHomeOpen(false);
                    setSourceSelected('');
                    if (name === 'Runner' || name === 'History') setAssistantOpen(false);
                  }
                }}
              >
                <Icon size={19} />
                <span>
                  {name === 'Explorer'
                    ? 'Files'
                    : name === 'Runner'
                      ? 'Flows'
                      : name === 'Environments'
                        ? 'Env'
                        : name}
                </span>
              </button>
            ))}
          </nav>
          <div className="sidebar-title">
            <strong>{panel}</strong>
          </div>
          {panel === 'Explorer' && (
            <div className="source-explorer side-scroll">
              <label>
                Local source folder
                <input
                  aria-label="Local source folder"
                  value={sourcePath}
                  onChange={(e) => setSourcePath(e.target.value)}
                  placeholder="Absolute folder path"
                />
              </label>
              <button disabled={sourceBusy || !sourcePath} onClick={sourceOpen}>
                Open read-only folder
              </button>
              <label>
                Git repository URL
                <input
                  aria-label="Git repository URL"
                  value={gitUrl}
                  onChange={(e) => setGitUrl(e.target.value)}
                  placeholder="https://github.com/owner/repo"
                />
              </label>
              <button disabled={sourceBusy || !gitUrl} onClick={gitImport}>
                Import repository read-only
              </button>
              <details className="source-import-limits">
                <summary>Repository import limits</summary>
                <p className="muted">
                  Public repositories only. Shallow imports are read-only and capped at 50 MB and
                  20,000 entries. Old imports are pruned.
                </p>
              </details>
              {sourceRoot?.managedImport && (
                <p className="muted">
                  Imported read-only from {sourceRoot.importedFrom} at{' '}
                  {sourceRoot.commit?.slice(0, 10)}. Local snapshot, not synced.
                </p>
              )}
              <h3>Collection Git commits</h3>
              <label>
                Local folder for collection commits
                <input
                  aria-label="Collection Git folder"
                  value={gitColPath}
                  onChange={(e) => setGitColPath(e.target.value)}
                  placeholder="Absolute folder path"
                />
              </label>
              <button disabled={gitColBusy || !gitColPath} onClick={gitColLink}>
                Link folder for commits
              </button>
              {gitCol && (
                <div className="info-box">
                  <p>Linked: {gitCol.path}</p>
                  {gitCol.repository ? (
                    <p className="muted">Local repository on branch {gitCol.branch}.</p>
                  ) : (
                    <>
                      <p className="muted">Not a Git repository yet.</p>
                      <button disabled={gitColBusy} onClick={gitColInit}>
                        Initialize local repository
                      </button>
                    </>
                  )}
                  {gitCol.repository && (
                    <>
                      <label>
                        Your name
                        <input
                          aria-label="Git author name"
                          value={gitColAuthor}
                          onChange={(e) => setGitColAuthor(e.target.value)}
                          placeholder="Used for this session only"
                        />
                      </label>
                      <label>
                        Your email
                        <input
                          aria-label="Git author email"
                          value={gitColEmail}
                          onChange={(e) => setGitColEmail(e.target.value)}
                          placeholder="Used for this session only"
                        />
                      </label>
                      <button disabled={gitColBusy} onClick={gitColOpenReview}>
                        Review collection commit
                      </button>
                      <BranchEnvironment
                        key={projectId + gitCol.rootId}
                        rootId={gitCol.rootId}
                        branch={gitCol.branch}
                        workspace={workspace}
                        onApply={(id) =>
                          change((w) =>
                            w.environments.some((e) => e.id === id)
                              ? { ...w, selectedEnvironment: id }
                              : w,
                          )
                        }
                        onSnapshot={(environment) =>
                          change((w) => ({
                            ...w,
                            environments: w.environments.map((e) =>
                              e.id === environment.id ? environment : e,
                            ),
                          }))
                        }
                      />
                      <GitMerge rootId={gitCol.rootId} branch={gitCol.branch} />
                      <GitConflicts rootId={gitCol.rootId} branch={gitCol.branch} />
                      <h4>Local branches</h4>
                      <button disabled={gitColBusy} onClick={gitBranchRefresh}>
                        Refresh local branches
                      </button>
                      <label>
                        New local branch
                        <input
                          aria-label="New local branch"
                          value={gitBranchName}
                          onChange={(e) => setGitBranchName(e.target.value)}
                        />
                      </label>
                      <button
                        disabled={gitColBusy || !gitBranchName}
                        onClick={() => gitBranchPrepare('create', gitBranchName)}
                      >
                        Review branch creation
                      </button>
                      <label>
                        Switch local branch
                        <select
                          aria-label="Switch local branch"
                          value={gitBranchTarget}
                          onChange={(e) => setGitBranchTarget(e.target.value)}
                        >
                          <option value="">Choose branch</option>
                          {gitBranches.map((b) => (
                            <option key={b.name} value={b.name}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        disabled={
                          gitColBusy || !gitBranchTarget || gitBranchTarget === gitCol.branch
                        }
                        onClick={() => gitBranchPrepare('switch', gitBranchTarget)}
                      >
                        Review branch switch
                      </button>
                      <p className="muted">
                        Clean repository required. Repository files only; active INTEND data is not
                        reloaded.
                      </p>
                      {gitColHistory.length > 1 && (
                        <>
                          <h4>Compare committed versions</h4>
                          <label>
                            Earlier version
                            <select
                              aria-label="Earlier collection version"
                              value={gitDiffBefore}
                              onChange={(e) => {
                                setGitDiffBefore(e.target.value);
                                setGitDiff(null);
                              }}
                            >
                              <option value="">Choose commit</option>
                              {gitColHistory.map((c) => (
                                <option key={c.commit} value={c.commit}>
                                  {c.commit.slice(0, 10)} {c.subject}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Later version
                            <select
                              aria-label="Later collection version"
                              value={gitDiffAfter}
                              onChange={(e) => {
                                setGitDiffAfter(e.target.value);
                                setGitDiff(null);
                              }}
                            >
                              <option value="">Choose commit</option>
                              {gitColHistory.map((c) => (
                                <option key={c.commit} value={c.commit}>
                                  {c.commit.slice(0, 10)} {c.subject}
                                </option>
                              ))}
                            </select>
                          </label>
                          <button
                            disabled={
                              gitColBusy ||
                              !gitDiffBefore ||
                              !gitDiffAfter ||
                              gitDiffBefore === gitDiffAfter
                            }
                            onClick={gitColCompare}
                          >
                            Compare collection versions
                          </button>
                          <p className="muted">
                            Committed redacted mirror only. No working edits or unrelated files.
                          </p>
                        </>
                      )}
                      {gitColHistory.length > 0 && (
                        <ul>
                          {gitColHistory.map((c) => (
                            <li key={c.commit}>
                              {c.commit.slice(0, 10)} {c.subject} - {c.author} (
                              {c.date.slice(0, 10)})
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  )}
                  <p className="muted">
                    Local Git only. No push, remote or cloud sync. The reviewed commit writes the
                    redacted collection mirror only; name and email stay in this session.
                  </p>
                </div>
              )}
              <p className="muted">
                Local view only. Source is not shared with AI. Secret-like filenames, hidden/build
                folders and binary/large files are excluded, but content may still contain secrets.
              </p>
              {sourceRoot && (
                <>
                  <h4>{sourceRoot.name}</h4>
                  <button onClick={closeSource}>Close source folder</button>
                  {sourceRoot.bounded && <p>Bounded listing. Some files omitted.</p>}
                  {sourceRoot.files.map((f) => (
                    <button
                      className={sourceSelected === f.id ? 'current source-file' : 'source-file'}
                      key={f.id}
                      onClick={() => sourceRead(f.id)}
                      title={f.name}
                    >
                      <FileCode2 size={13} />
                      {f.name}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
          {panel === 'Collections' && (
            <>
              <div className="search">
                <Search size={14} />
                <input
                  aria-label="Search requests"
                  placeholder="Filter requests"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="collection-primary-actions">
                <button className="primary" onClick={() => add()}>
                  + New
                </button>
                <button
                  disabled={!loaded || loadError}
                  onClick={openImport}
                >
                  Import
                </button>
              </div>
              <details className="collection-import-options">
                <summary>Collection tools</summary>
                <PrivateCollectionImport
                  key={projectId}
                  onReview={(incoming) => {
                    setReviewedImportFormat(undefined);
                    setModalText(JSON.stringify(incoming, null, 2));
                    setFolderMerge(null);
                    setModal('import');
                  }}
                />
                <div className="sidebar-buttons">
                  <button onClick={exportWorkspace}>
                    <ArrowUpFromLine size={13} /> Export workspace
                  </button>
                  <button disabled={!loaded || loadError} onClick={previewLegacy}>
                    Import legacy INTEND
                  </button>
                </div>
              </details>{' '}
              <div className="explorer-filter">
                <IntendSelect
                  aria-label="Filter request protocol"
                  value={protocolFilter}
                  onChange={(e) => setProtocolFilter(e.target.value)}
                >
                  <option value="all">All protocols</option>
                  <option value="http">HTTP</option>
                  <option value="graphql">GraphQL</option>
                  <option value="websocket">WebSocket</option>
                  <option value="sse">SSE</option>
                  <option value="socketio">Socket.IO</option>
                  <option value="mqtt">MQTT</option>
                  <option value="grpc">gRPC</option>
                  <option value="ai">AI</option>
                </IntendSelect>
              </div>
              <div className="collection-tree">
                {!loaded || loadError ? (
                  <div className="empty-small">
                    {loadError ? 'Workspace unavailable' : 'Loading workspace…'}
                  </div>
                ) : groups.length === 0 ? (
                  <div className="empty-small">
                    No collections yet.
                  </div>
                ) : (
                  <CollectionTree
                    requests={workspace.requests}
                    selected={selected}
                    collapsed={collapsed}
                    toggle={(group) =>
                      setCollapsed((prev) => {
                        const n = new Set(prev);
                        n.has(group) ? n.delete(group) : n.add(group);
                        return n;
                      })
                    }
                    select={select}
                    add={add}
                    edit={editCollection}
                    renameRequest={renameSidebarRequest}
                    deleteRequest={deleteSidebarRequest}
                    filter={protocolFilter}
                    search={search}
                    clearFilters={() => {
                      setSearch('');
                      setProtocolFilter('all');
                    }}
                    dirty={dirty}
                    runIds={runIds}
                  />
                )}
              </div>
            </>
          )}
          {panel === 'History' && (
            <div className="side-scroll">
              <label className="search panel-search">
                <Search size={14} aria-hidden="true" />
                <input
                  aria-label="Filter history"
                  placeholder="Filter by request or status"
                  value={historySearch}
                  onChange={(event) => setHistorySearch(event.target.value)}
                />
              </label>
              {visibleHistory.map((r, i) => {
                const savedRequest = workspace.requests.find((request) => request.id === r.requestId);
                return (
                <React.Fragment key={r.id}>
                  {(!i ||
                    historyGroup(r.startedAt) !==
                      historyGroup(visibleHistory[i - 1].startedAt)) && (
                    <h3 className="history-group">{historyGroup(r.startedAt)}</h3>
                  )}
                  <button
                    className={'history-item' + (historySelectedRun?.id === r.id ? ' current' : '')}
                    aria-pressed={historySelectedRun?.id === r.id}
                    disabled={!workspace.requests.some((q) => q.id === r.requestId)}
                    onClick={async () => {
                      if (pollIds.current[r.requestId]) {
                        setNotice('Stop the active request before opening an earlier response.');
                        return;
                      }
                      try {
                        const generation = sessionGeneration.current,
                          revision = ++historyReadRevision.current,
                          origin = latestRequest.current;
                        const previous = await command<Run>('poll_run', { id: r.id });
                        if (
                          generation !== sessionGeneration.current ||
                          revision !== historyReadRevision.current ||
                          origin !== latestRequest.current ||
                          sending.current.has(r.requestId) ||
                          pollIds.current[r.requestId]
                        )
                          return;
                        delete runFingerprints.current[r.requestId];
                        select(r.requestId);
                        setHistorySelectedRun(previous);
                        setPanel('History');
                        setHomeOpen(false);
                        setSourceSelected('');
                        setRuns((prev) => retainResponse(prev, previous));
                        setNotice(
                          'Historical response opened. Current editor values may differ; it is excluded from assistant context.',
                        );
                      } catch (e) {
                        setNotice('Historical response is no longer available: ' + String(e));
                      }
                    }}
                  >
                    <span className={r.status < 400 && r.status > 0 ? 'good' : 'bad'}>
                      {r.status || r.state}
                    </span>
                    <strong>{savedRequest && <RequestMark request={savedRequest} />}{r.name}</strong>
                    <small>
                      {new Date(r.startedAt).toLocaleTimeString()} · {r.elapsedMs} ms · {r.bytes}{' '}
                      bytes
                    </small>
                  </button>
                </React.Fragment>
                );
              })}
              {!visibleHistory.length && (
                <p className="panel-empty-hint">
                  {history.length
                    ? 'No executions match this filter.'
                    : 'No requests sent this session.'}
                </p>
              )}
            </div>
          )}
          {panel === 'Environments' && (
            <div className="side-scroll">
              {workspace.environments.map((env) => (
                <button
                  key={env.id}
                  className={`env-item ${env.id === environment.id ? 'current' : ''}`}
                  onClick={() => change((w) => ({ ...w, selectedEnvironment: env.id }))}
                >
                  <span
                    className={'environment-dot color-' + (env.color || 'neutral')}
                    aria-hidden="true"
                  />
                  {env.name}
                  {env.id === environment.id && <Check size={13} />}
                </button>
              ))}
              <button
                className="new-request"
                onClick={async () => {
                  const name = (
                    await reviewWorkspace({
                      title: 'New environment',
                      description: 'Create a set of variables for your requests.',
                      action: 'Create environment',
                      input: '',
                      inputLabel: 'Environment name',
                    })
                  )?.trim();
                  if (name) {
                    const env = { id: crypto.randomUUID(), name, values: [] };
                    change((w) => ({
                      ...w,
                      environments: [...w.environments, env],
                      selectedEnvironment: env.id,
                    }));
                  }
                }}
              >
                <Plus size={14} />
                New environment
              </button>
            </div>
          )}
          {panel === 'Runner' && (
            <div className="runner-collection-picker side-scroll">
              <span className="eyebrow">COLLECTIONS</span>
              {[
                ...new Set(
                  workspace.requests
                    .filter((r) => ['http', 'graphql'].includes(r.protocol))
                    .map((r) => r.collection),
                ),
              ].map((collection) => (
                <button
                  key={collection}
                  className={request?.collection === collection ? 'current' : ''}
                  onClick={() => {
                    const first = workspace.requests.find(
                      (r) =>
                        r.collection === collection && ['http', 'graphql'].includes(r.protocol),
                    );
                    if (first) {
                      select(first.id);
                      setPanel('Runner');
                      setHomeOpen(false);
                      setSourceSelected('');
                    }
                  }}
                >
                  <Folder size={15} />
                  <span>
                    {collection}
                    <small>
                      {
                        workspace.requests.filter(
                          (r) =>
                            r.collection === collection && ['http', 'graphql'].includes(r.protocol),
                        ).length
                      }{' '}
                      requests
                    </small>
                  </span>
                </button>
              ))}
              {!workspace.requests.some((r) => ['http', 'graphql'].includes(r.protocol)) && (
                <p>No HTTP or GraphQL collections yet.</p>
              )}
            </div>
          )}
        </aside>
        <div
          className="explorer-resize"
          role="separator"
          aria-label="Resize collection explorer"
          aria-orientation="vertical"
          aria-valuemin={190}
          aria-valuemax={360}
          aria-valuenow={explorerWidth}
          tabIndex={0}
          title="Drag to resize explorer. Arrow keys adjust; double-click resets."
          onDoubleClick={() => setExplorerWidth(252)}
          onKeyDown={(e) => {
            if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
              e.preventDefault();
              setExplorerWidth((w) =>
                e.key === 'Home'
                  ? 190
                  : e.key === 'End'
                    ? 360
                    : Math.max(190, Math.min(360, w + (e.key === 'ArrowRight' ? 10 : -10))),
              );
            }
          }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            const start = e.clientX,
              initial = explorerWidth,
              el = e.currentTarget;
            el.setPointerCapture(e.pointerId);
            const move = (event: PointerEvent) =>
              setExplorerWidth(
                Math.max(
                  190,
                  Math.min(Math.min(360, window.innerWidth - 700), initial + event.clientX - start),
                ),
              );
            const end = () => {
              el.removeEventListener('pointermove', move);
              el.removeEventListener('pointerup', end);
              el.removeEventListener('pointercancel', end);
            };
            el.addEventListener('pointermove', move);
            el.addEventListener('pointerup', end);
            el.addEventListener('pointercancel', end);
          }}
        />
        <section ref={editorWorkspace} className="editor-workspace">
          {' '}
          <div className="workspace-bar">
            <div className="project-switcher">
              <button
                aria-label={`${workspace.name} LOCAL PROJECT`}
                aria-expanded={projectMenu}
                className="workspace-project-control"
                title="Switch workspace"
                onClick={() => setProjectMenu(!projectMenu)}
              >
                <Folder size={15} aria-hidden="true" />
                <span className="workspace-project-name">{workspace.name}</span>
                <ChevronDown size={12} aria-hidden="true" />
              </button>
              {projectMenu && (
                <div className="project-menu">
                  <button
                    aria-label="Workspace home"
                    onClick={() => {
                      setHomeOpen(true);
                      setSourceSelected('');
                      setProjectMenu(false);
                    }}
                  >
                    Workspace home
                  </button>
                  <span className="eyebrow">YOUR PROJECTS</span>
                  {projects.map((p) => (
                    <button key={p.id} onClick={() => switchProject(p.id)}>
                      <Folder size={14} />
                      <span>
                        {p.name}
                        <small>{p.description}</small>
                      </span>
                      {p.id === projectId && <Check size={14} />}
                    </button>
                  ))}
                  <button
                    className="project-manage"
                    onClick={() => {
                      setModal('projects');
                      setProjectMenu(false);
                    }}
                  >
                    Manage projects
                  </button>
                </div>
              )}
            </div>
            <div className="workspace-right">
              <button
                className="workspace-save"
                data-dirty={dirty || undefined}
                onClick={save}
                title={hotkeys.save ? `Save workspace (${hotkeys.save})` : 'Save workspace'}
                disabled={!loaded || loadError || saveBusy}
              >
                {loaded && !loadError && !saveBusy && !dirty
                  ? <Check size={14} aria-hidden="true" />
                  : <Save size={14} aria-hidden="true" />}
                <span>
                  {!loaded
                    ? 'Loading workspace…'
                    : loadError
                      ? 'Workspace unavailable'
                      : saveBusy
                        ? 'Saving…'
                        : dirty
                          ? 'Save changes'
                          : 'Saved locally'}
                </span>
              </button>
              <div className="workspace-environment">
                <IntendSelect
                  aria-label="Active environment"
                  className="workspace-environment-control"
                  value={environment.id}
                  onChange={(e) => {
                    if (request?.environmentId) update({ environmentId: e.target.value });
                    else change((w) => ({ ...w, selectedEnvironment: e.target.value }));
                    setAgent(null);
                    setApprove(false);
                  }}
                >
                  {workspace.environments.map((e) => (
                    <option key={e.id} value={e.id}>
                      <span className="workspace-environment-name"><Layers2 size={14} aria-hidden="true" /><span>{e.name}</span></span>
                    </option>
                  ))}
                </IntendSelect>
              </div>
            </div>
          </div>
          <div className="request-tab-bar">
            <div
              className="request-tabs"
              ref={requestTabStrip}
              role="tablist"
              aria-label="Open requests and source files"
              onKeyDown={tabKeys}
            >
              {sourceTabs.map((f) => (
                <div
                  key={f.id}
                  className={`request-tab ${sourceSelected === f.id ? 'active' : ''}`}
                >
                  <button
                    role="tab"
                    aria-selected={sourceSelected === f.id}
                    tabIndex={sourceSelected === f.id ? 0 : -1}
                    onClick={() => setSourceSelected(f.id)}
                  >
                    <FileCode2 size={14} aria-hidden="true" />
                    <span className="request-tab-name" title={f.name}>{f.name.split('/').at(-1)}</span>
                  </button>
                  <button
                    className="icon"
                    aria-label={'Close source ' + f.name}
                    onClick={() => {
                      setSourceTabs((t) => t.filter((x) => x.id !== f.id));
                      if (sourceSelected === f.id) setSourceSelected('');
                    }}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
              {opened.map((id) => {
                const r = workspace.requests.find((x) => x.id === id);
                return r ? (
                  <div
                    key={id}
                    className={`request-tab ${id === selected && !sourceSelected ? 'active' : ''}`}
                  >
                    <button
                      role="tab"
                      aria-selected={
                        id === selected &&
                        !sourceSelected &&
                        panel !== 'Runner' &&
                        panel !== 'History'
                      }
                      tabIndex={id === selected && !sourceSelected ? 0 : -1}
                      onClick={() => {
                        setSourceSelected('');
                        if (panel === 'Runner' || panel === 'History') setPanel('Collections');
                        select(id);
                      }}
                    >
                      <RequestMark request={r} />
                      <span className="request-tab-name" title={r.name}>{r.name}</span>
                    </button>
                    <button
                      className="icon"
                      aria-label={`Close request ${r.name}`}
                      title={`Close ${r.name}`}
                      onClick={() => {
                        const next = opened.filter((x) => x !== id);
                        setOpened(next);
                        if (selected === id) setSelected(next[next.length - 1] || '');
                      }}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ) : null;
              })}
            </div>
            <button
              className="add-tab"
              title="New request (⌘/Ctrl+Alt+N)"
              aria-label="New request"
              onClick={() => add(request?.collection)}
            >
              <Plus size={16} aria-hidden="true" />
            </button>
            {opened.length + sourceTabs.length > 1 && (
              <IntendSelect
                className="open-tabs-select"
                aria-label="Show all open tabs"
                value=""
                onChange={(e) => {
                  const target = e.target.value;
                  if (!target) return;
                  if (panel === 'Runner' || panel === 'History') setPanel('Collections');
                  if (target.startsWith('source:')) setSourceSelected(target.slice(7));
                  if (target.startsWith('request:')) {
                    setSourceSelected('');
                    select(target.slice(8));
                  }
                }}
              >
                <option value=""><Layers size={14} aria-hidden="true" /> <span>Tabs</span></option>
                {sourceTabs.map((file) => (
                  <option key={file.id} value={`source:${file.id}`}>
                    {file.name}
                  </option>
                ))}
                {workspace.requests
                  .filter((r) => opened.includes(r.id))
                  .map((r) => (
                    <option key={r.id} value={`request:${r.id}`}>
                      {`${requestTabLabel(r)} · ${r.name}`}
                    </option>
                  ))}
              </IntendSelect>
            )}
          </div>
          {undoRemoval && (
            <div className="workspace-removal-notice">
              <span>Removal pending save</span>
              <button disabled={saveBusy} onClick={undoRemoval}>
                Undo removal
              </button>
            </div>
          )}
          {gettingStarted && !modal && !onboardingActive && panel === 'Collections' && (
            <GettingStartedTips
              key={gettingStarted + projectId}
              kind={gettingStarted}
              onDismiss={() => setGettingStarted(null)}
            />
          )}
          {!loaded || loadError ? (
            <div className="welcome" role={loadError ? 'alert' : 'status'}>
              <h1>{loadError ? 'Workspace unavailable' : 'Loading workspace…'}</h1>
              {loadError && (
                <>
                  <p>
                    Intend could not load this workspace. Request creation and import are paused.
                  </p>
                  {!native() && !isDevelopmentPreviewOrigin() ? (
                    <div>
                      <a href={developmentPreviewUrl}>Open the development preview on localhost</a>
                    </div>
                  ) : !native() ? (
                    <>
                      <p>Start the local gateway, then use the session token printed in its log.</p>
                      <button
                        onClick={() => {
                          setSettingsSection('General');
                          setModal('settings');
                        }}
                      >
                        Connect development gateway
                      </button>
                    </>
                  ) : (
                    <p>Check the workspace error in the status bar, then reopen Intend.</p>
                  )}
                </>
              )}
            </div>
          ) : panel === 'History' ? (
            <HistoryWorkspace
              key={'history' + projectId}
              history={history}
              run={
                historySelectedRun && history.some((h) => h.id === historySelectedRun.id)
                  ? historySelectedRun
                  : null
              }
              onOpenRequest={() => {
                setPanel('Collections');
                setSourceSelected('');
                setHomeOpen(false);
              }}
              onCompare={(x) => {
                if (x.requestId !== selected) {
                  setNotice('Select the request belonging to these runs first.');
                  return;
                }
                setComparison({
                  ...x,
                  fingerprint: JSON.stringify({ request, environment, projectId }),
                });
                setIncludeComparison(false);
                setApprove(false);
                setAssistantOpen(true);
                setPanel('Collections');
                setNotice(
                  'Comparison prepared locally. Review names/paths and opt in. Backend recomputes from exact retained IDs,not edited summary.',
                );
              }}
            />
          ) : panel === 'Runner' ? (
            <div className="runner-workspace" aria-label="Collection runner workspace">
              <header className="runner-page-heading">
                <h2>{runnerView === 'workflow' ? 'Visual workflows' : 'Collection runner'}</h2>
                <p>
                  {runnerView === 'workflow'
                    ? 'Connect saved requests and inspect each step before a reviewed run.'
                    : 'Choose the requests to run, review their destinations, then inspect the results.'}
                </p>
              </header>
              <nav className="runner-view-tabs" aria-label="Runner view">
                <button
                  aria-pressed={runnerView === 'collection'}
                  onClick={() => setRunnerView('collection')}
                >
                  Collection run
                </button>
                <button
                  aria-pressed={runnerView === 'workflow'}
                  onClick={() => setRunnerView('workflow')}
                >
                  Visual workflows
                </button>
              </nav>
              <div className="runner-workspace-grid" hidden={runnerView !== 'collection'}>
                <section className="runner-card">
                  <h3>Requests to run</h3>
                  <label>
                    Runner scope
                    <select
                      aria-label="Runner scope"
                      value={runnerMode}
                      disabled={runner}
                      onChange={(e) => setRunnerMode(e.target.value as 'collection' | 'selected')}
                    >
                      <option value="collection">Current collection</option>
                      <option value="selected">Cross-folder selection</option>
                    </select>
                  </label>
                  {runnerMode === 'selected' && (
                    <>
                      <p className="muted">
                        Select up to100 HTTP/GraphQL requests. Order is the order selected below;
                        remove and reselect to move to end. Selection stays in memory unless
                        explicitly saved below. Saved IDs do not freeze request contents. Simple ID
                        selection does not store conditions/repeats. Conditional plan is separate
                        below;not a graph. Missing or changed protocol refuses the run. Exact
                        destinations/environments reviewed at start.
                      </p>
                      <div aria-label="Cross-folder runner selection">
                        {workspace.requests
                          .filter((r) => ['http', 'graphql'].includes(r.protocol))
                          .map((r) => (
                            <label className="runner-policy" key={r.id}>
                              <input
                                aria-label={'Run ' + r.collection + ' / ' + r.name}
                                type="checkbox"
                                disabled={
                                  runner ||
                                  (runnerPicks.length >= 100 && !runnerPicks.includes(r.id))
                                }
                                checked={runnerPicks.includes(r.id)}
                                onChange={(e) =>
                                  setRunnerPicks((p) =>
                                    e.target.checked ? [...p, r.id] : p.filter((id) => id !== r.id),
                                  )
                                }
                              />
                              {runnerPicks.includes(r.id)
                                ? runnerPicks.indexOf(r.id) + 1 + '. '
                                : ''}
                              {r.collection} / {r.name}
                            </label>
                          ))}
                      </div>
                      <button disabled={runner} onClick={() => setRunnerPicks([])}>
                        Clear request selection
                      </button>
                      <button
                        disabled={runner || !runnerPicks.length}
                        onClick={async () => {
                          if (
                            !window.confirm(
                              'Save this ordered request-ID selection locally for this project? No request contents or secrets are saved in this selection. Replaces previous selection. No requests sent.',
                            )
                          )
                            return;
                          try {
                            runnerSelection(workspace, runnerPicks);
                            await command('save_runner_selection', {
                              selection: { version: 1, requestIds: runnerPicks },
                            });
                            setNotice(
                              'Runner selection saved locally. Requests are resolved fresh when you load/run.',
                            );
                          } catch (error) {
                            setNotice(String(error));
                          }
                        }}
                      >
                        Save selection locally
                      </button>
                      <button
                        disabled={runner}
                        onClick={async () => {
                          const generation = sessionGeneration.current;
                          try {
                            const data = await command<{
                              found: boolean;
                              selection?: { requestIds: string[] };
                            }>('load_runner_selection');
                            if (generation !== sessionGeneration.current || runnerActive.current)
                              return;
                            if (!data.found) {
                              setNotice('No saved runner selection in this project.');
                              return;
                            }
                            runnerSelection(workspace, data.selection!.requestIds);
                            setRunnerPicks(data.selection!.requestIds);
                            setNotice(
                              'Saved request IDs loaded. Current request contents may differ. Nothing sent. Review live destinations before Run.',
                            );
                          } catch (error) {
                            if (generation === sessionGeneration.current) setNotice(String(error));
                          }
                        }}
                      >
                        Load saved selection
                      </button>
                      <button
                        disabled={runner}
                        onClick={async () => {
                          if (
                            !window.confirm(
                              'Delete this project saved runner selection? Current in-memory selection stays.',
                            )
                          )
                            return;
                          try {
                            await command('delete_runner_selection');
                            setNotice('Saved runner selection deleted.');
                          } catch (error) {
                            setNotice(String(error));
                          }
                        }}
                      >
                        Delete saved selection
                      </button>
                    </>
                  )}
                  <div className="runner-current-collection">
                    {runnerMode === 'collection' && (
                      <>
                        <strong>{request?.collection || 'Choose a collection'}</strong>
                        <p>
                          {
                            workspace.requests.filter(
                              (r) =>
                                r.collection === request?.collection &&
                                ['http', 'graphql'].includes(r.protocol),
                            ).length
                          }{' '}
                          HTTP / GraphQL requests · saved order
                        </p>
                      </>
                    )}
                  </div>
                  <label className="runner-policy">
                    <input
                      type="checkbox"
                      checked={stopOnFailure}
                      disabled={runner}
                      onChange={(e) => setStopOnFailure(e.target.checked)}
                    />
                    Stop on HTTP, network or assertion failure
                  </label>
                  <details className="runner-advanced">
                    <summary>Repeat and pacing</summary>
                    <label>
                      Repeat count
                      <input
                        aria-label="Runner repeat count"
                        type="number"
                        min="1"
                        max="20"
                        disabled={runner}
                        value={runnerRepeats}
                        onChange={(e) => setRunnerRepeats(Number(e.target.value))}
                      />
                    </label>
                    <label>
                      Delay between sends (ms)
                      <input
                        aria-label="Runner delay"
                        type="number"
                        min="0"
                        max="10000"
                        step="100"
                        disabled={runner}
                        value={runnerDelay}
                        onChange={(e) => setRunnerDelay(Number(e.target.value))}
                      />
                    </label>
                    <p className="muted">
                      Repeats are deliberate sends, not failure retries. Maximum500 total sends
                      including data rows. Stop also cancels delay. Repeat/delay settings are
                      session only and not part of saved ID selection.
                    </p>
                  </details>
                  <details className="runner-advanced">
                    <summary>Data-driven run</summary>
                    <label className="runner-policy">
                      Optional CSV / JSON data
                      <input
                        aria-label="Runner data file"
                        type="file"
                        accept=".csv,.json"
                        disabled={runner}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const revision = ++dataReadRevision.current,
                            generation = sessionGeneration.current;
                          try {
                            if (file.size > 1024 * 1024) throw Error('Runner data exceeds 1 MB');
                            const rows = runnerData(
                              await file.text(),
                              file.name.toLowerCase().endsWith('.csv') ? 'csv' : 'json',
                            );
                            if (
                              revision !== dataReadRevision.current ||
                              generation !== sessionGeneration.current ||
                              runnerActive.current
                            )
                              return;
                            setDataRows(rows);
                            setDataName(file.name);
                            setNotice(
                              'Runner data loaded in memory only. No requests sent. Review send count before running.',
                            );
                          } catch (error) {
                            if (revision === dataReadRevision.current) {
                              setDataRows([]);
                              setDataName('');
                              setNotice(String(error));
                            }
                          } finally {
                            e.target.value = '';
                          }
                        }}
                      />
                    </label>
                    {dataRows.length > 0 && (
                      <>
                        <p className="muted">
                          {dataName}: {dataRows.length} rows, session only. Values never
                          saved/exported.
                        </p>
                        <button
                          disabled={runner}
                          onClick={() => {
                            dataReadRevision.current++;
                            setDataRows([]);
                            setDataName('');
                          }}
                        >
                          Clear data
                        </button>
                      </>
                    )}
                  </details>
                  <details className="runner-advanced">
                    <summary>Saved contracts</summary>
                    <label>
                      <input
                        type="checkbox"
                        aria-label="Require reviewed saved contracts"
                        checked={runnerContracts}
                        disabled={runner}
                        onChange={(e) => setRunnerContracts(e.target.checked)}
                      />
                      Require reviewed saved response contracts
                    </label>
                    <p>
                      Optional1..20HTTPrequests. Review exact saved specs before runner
                      confirmation. Both body/header subsets must pass;missing/unsupported is not a
                      pass. No wire path/security/full dialect guarantee. Private specs,examples and
                      paths in review. Copies frozen after approval for at
                      most10minutes/500checks,not credentials/runtime values.
                    </p>
                  </details>
                  <details className="runner-advanced">
                    <summary>Plans and conditions</summary>
                    <details className="runner-plan">
                      <summary>Saved conditional plan</summary>
                      <p>
                        One private local plan per project. Stores ordered IDs, conditions,
                        repeat/delay and stop policy only. No request bodies, credentials or
                        CSV/JSON data. Saving replaces old plan. Load into editable review first,
                        then explicitly apply settings;never runs. Requests resolve fresh;recheck
                        destinations/send bound at Run. Separate from simple saved ID selection.
                        Current data rows remain separate and affect final send bound.
                      </p>
                      <button
                        disabled={runner || runnerMode !== 'selected' || !runnerPicks.length}
                        onClick={async () => {
                          try {
                            const plan = validateRunnerPlan(
                              {
                                version: 1,
                                steps: runnerPicks.map((id) => ({
                                  requestId: id,
                                  condition: runnerConditions[id] || 'always',
                                })),
                                repeats: runnerRepeats,
                                delayMs: runnerDelay,
                                stopOnFailure,
                              },
                              workspace,
                            );
                            setRunnerPlanReview(JSON.stringify(plan, null, 2));
                          } catch (error) {
                            setNotice(String(error));
                          }
                        }}
                      >
                        Review current plan for save
                      </button>
                      <button
                        disabled={runner}
                        onClick={async () => {
                          const generation = sessionGeneration.current;
                          try {
                            const result = await command<{ found: boolean; plan?: RunnerPlan }>(
                              'load_runner_plan',
                            );
                            if (generation !== sessionGeneration.current || runnerActive.current)
                              return;
                            if (!result.found) {
                              setNotice('No saved conditional plan.');
                              return;
                            }
                            setRunnerPlanReview(JSON.stringify(result.plan, null, 2));
                            setNotice(
                              'Saved plan loaded into review only. No settings applied or requests sent.',
                            );
                          } catch (error) {
                            setNotice(String(error));
                          }
                        }}
                      >
                        Load saved plan into review
                      </button>
                      <button
                        disabled={runner}
                        onClick={async () => {
                          if (
                            !window.confirm(
                              'Delete this project saved conditional plan? Current settings/review stay unchanged.',
                            )
                          )
                            return;
                          try {
                            await command('delete_runner_plan');
                            setNotice('Saved conditional plan deleted.');
                          } catch (error) {
                            setNotice(String(error));
                          }
                        }}
                      >
                        Delete saved conditional plan
                      </button>
                      {runnerPlanReview && (
                        <>
                          <label>
                            Editable plan review
                            <textarea
                              aria-label="Runner plan review"
                              disabled={runner}
                              value={runnerPlanReview}
                              onChange={(e) => setRunnerPlanReview(e.target.value)}
                            />
                          </label>
                          <button
                            disabled={runner}
                            onClick={async () => {
                              try {
                                const plan = validateRunnerPlan(
                                  JSON.parse(runnerPlanReview),
                                  workspace,
                                );
                                if (
                                  !window.confirm(
                                    'Save exactly the reviewed plan metadata locally, replacing this project previous plan? Request contents/credentials/data rows excluded. No run.',
                                  )
                                )
                                  return;
                                await command('save_runner_plan', { plan });
                                setNotice('Reviewed conditional plan saved locally. Nothing sent.');
                              } catch (error) {
                                setNotice(String(error));
                              }
                            }}
                          >
                            Save reviewed conditional plan
                          </button>
                          <button
                            disabled={runner}
                            onClick={() => {
                              try {
                                const plan = validateRunnerPlan(
                                  JSON.parse(runnerPlanReview),
                                  workspace,
                                );
                                setRunnerMode('selected');
                                setRunnerPicks(plan.steps.map((s) => s.requestId));
                                setRunnerConditions(
                                  Object.fromEntries(
                                    plan.steps.map((s) => [s.requestId, s.condition]),
                                  ),
                                );
                                setRunnerRepeats(plan.repeats);
                                setRunnerDelay(plan.delayMs);
                                setStopOnFailure(plan.stopOnFailure);
                                setRunnerPlanReview('');
                                setNotice(
                                  'Reviewed plan settings applied. Current requests resolve fresh. Nothing run or saved;review final destinations/data-row send count at Run.',
                                );
                              } catch (error) {
                                setNotice(String(error));
                              }
                            }}
                          >
                            Apply reviewed plan settings
                          </button>
                        </>
                      )}
                    </details>
                    <details className="runner-conditions">
                      <summary>Previous-result conditions (session only)</summary>
                      <p>
                        Each request can run always or only after the previous executed response
                        passed/failed. A pass means complete transport, HTTP1..399 and all
                        assertions pass. Conditions reset for each data row/repeat. First
                        conditional step without previous response skips. Skips do not replace
                        previous response. Stop-on-failure takes precedence;turn it off deliberately
                        to use failure branches. No scripts/loops beyond reviewed repeats.
                        Upper-bound send count still includes all steps. Conditions are not saved
                        with ID selection.
                      </p>
                      {workspace.requests
                        .filter((r) => ['http', 'graphql'].includes(r.protocol))
                        .map((r) => (
                          <label key={r.id}>
                            {r.collection + ' / ' + r.name}
                            <select
                              aria-label={'Runner condition ' + r.id}
                              disabled={runner}
                              value={runnerConditions[r.id] || 'always'}
                              onChange={(e) =>
                                setRunnerConditions((c) => ({
                                  ...c,
                                  [r.id]: e.target.value as RunnerCondition,
                                }))
                              }
                            >
                              <option value="always">Always</option>
                              <option value="previous-passed">Previous passed</option>
                              <option value="previous-failed">Previous failed</option>
                            </select>
                          </label>
                        ))}
                    </details>
                  </details>
                </section>
                <section className="runner-card runner-results">
                  <h3>Run and results</h3>
                  <p className="muted">
                    Review destinations, environments and the total send count at the confirmation
                    step. Stop cancels remaining sends.
                  </p>
                  <button
                    className="primary"
                    onClick={runCollection}
                    disabled={
                      runner || (runnerMode === 'collection' ? !request : !runnerPicks.length)
                    }
                  >
                    <Play size={14} />
                    Run collection
                  </button>
                  {runner && (
                    <button
                      onClick={() => {
                        cancelRunner.current = true;
                      }}
                    >
                      <Square size={13} />
                      Stop run
                    </button>
                  )}
                  {runnerRows.length > 0 && !runner && (
                    <button
                      onClick={async () => {
                        try {
                          const ids = runnerRows
                            .filter((r) => r.state === 'complete' && r.runId)
                            .map((r) => r.runId!);
                          if (!ids.length || ids.length > 20)
                            throw Error(
                              'Saved-contract audit accepts1..20completed exact runIDs. Use a smaller run;skips/errors excluded. HTTP only;GraphQL refuses.',
                            );
                          const result = await command('audit_saved_contract_runs', {
                            runIds: ids,
                          });
                          setModalText(JSON.stringify(result, null, 2));
                          setModal('report');
                        } catch (error) {
                          setNotice(String(error));
                        }
                      }}
                    >
                      Audit retained runs with saved contracts
                    </button>
                  )}
                  {runnerRows.length > 0 && !runner && (
                    <button
                      onClick={() => {
                        setModalText(
                          JSON.stringify(
                            runnerReport(runnerRows, runnerDone, cancelRunner.current),
                            null,
                            2,
                          ),
                        );
                        setModal('report');
                      }}
                    >
                      Review run report
                    </button>
                  )}
                  <pre className="runner-log">
                    {runnerLog.join('\n\n') || 'No collection run yet.'}
                  </pre>
                </section>
              </div>
              <div className="workflow-workspace" hidden={runnerView !== 'workflow'}>
                <GraphScenario key={currentProjectId()} workspace={workspace} embedded />
              </div>
            </div>
          ) : homeOpen && panel !== 'Environments' ? (
            <WorkspaceHome
              requests={workspace.requests}
              onNew={() => add()}
              onImport={openImport}
              onSource={() => setPanel('Explorer')}
              onSelect={select}
              onHistory={() => setPanel('History')}
              onWorkflows={() => setPanel('Runner')}
            />
          ) : sourceSelected && sourceTabs.some((f) => f.id === sourceSelected) ? (
            <div className="source-workspace">
              <div className="source-breadcrumb">
                Viewing: {sourceTabs.find((f) => f.id === sourceSelected)?.name}
                <span>READ ONLY · Source not shared with AI</span>
                <button onClick={() => setSourceSelected('')}>Back to request</button>
                <button
                  onClick={() => {
                    const text = sourceTabs.find((f) => f.id === sourceSelected)?.text || '';
                    if (new TextEncoder().encode(text).length > 65536) {
                      setNotice('Select a snippet within64KB before AI disclosure.');
                      return;
                    }
                    setSourceSnippet(text);
                    setShareSource(false);
                    setSourceAnalysis('');
                    setSourceDraft('');
                    setApprove(false);
                    setAssistantOpen(true);
                  }}
                >
                  Prepare source snippet review
                </button>
              </div>
              <CodePreview
                text={sourceTabs.find((f) => f.id === sourceSelected)?.text || ''}
                sourceName={sourceTabs.find((f) => f.id === sourceSelected)?.name || ''}
              />
              <div className="source-response-preview">
                <strong>Response · {request?.name || 'No request selected'}</strong>
                <span>{result?.status || 'No completed response'}</span>
                <CodePreview
                  text={
                    result?.body ||
                    'Send the selected request to inspect a response. Source viewing never sends a request.'
                  }
                />
              </div>
            </div>
          ) : panel === 'Environments' ? (
            <div className="environment-editor">
              <div className="section-heading">
                <div>
                  <h2>{environment.name}</h2>
                </div>
                <span className="local-pill">Local variables</span>
              </div>
              <details className="environment-options">
                <summary>Environment options</summary>
                <div>
                  <button
                    onClick={async () => {
                      const name = await reviewWorkspace({
                        title: 'Rename environment',
                        description: 'Update the display name for this set of variables.',
                        action: 'Rename environment',
                        input: environment.name,
                        inputLabel: 'Environment name',
                      });
                      if (name !== null)
                        try {
                          change((w) => renameEnvironment(w, environment.id, name));
                        } catch (e) {
                          setNotice(String(e));
                        }
                    }}
                  >
                    Rename environment
                  </button>
                  <button
                    disabled={workspace.environments[0]?.id === environment.id}
                    onClick={() => change((w) => moveEnvironment(w, environment.id, -1))}
                  >
                    Move environment up
                  </button>
                  <button
                    disabled={workspace.environments.at(-1)?.id === environment.id}
                    onClick={() => change((w) => moveEnvironment(w, environment.id, 1))}
                  >
                    Move environment down
                  </button>
                  <label>
                    Color
                    <IntendSelect
                      aria-label="Environment color"
                      value={environment.color || 'neutral'}
                      onChange={(e) =>
                        change((w) => ({
                          ...w,
                          environments: w.environments.map((env) =>
                            env.id === environment.id ? { ...env, color: e.target.value } : env,
                          ),
                        }))
                      }
                    >
                      {environmentColors.map((color) => (
                        <option key={color} value={color}>
                          {color}
                        </option>
                      ))}
                    </IntendSelect>
                  </label>
                </div>
              </details>
              <p className="muted">
                Reference a variable with <code>{'{{NAME}}'}</code>. Mark credentials as secrets to
                keep them out of saves and exports.
              </p>
              <PairEditor
                rows={environment.values}
                onChange={(values) =>
                  change((w) => ({
                    ...w,
                    environments: w.environments.map((e) =>
                      e.id === environment.id ? { ...e, values } : e,
                    ),
                  }))
                }
                secretMode
              />
            </div>
          ) : request ? (
            <div className={sideBySide ? 'request-response-panes side-by-side' : 'request-response-panes'}
              style={{ '--request-split': `${splitPercent}%` } as React.CSSProperties}>
              <VariableHints.Provider value={requestVariables}>
              <div className="request-pane" id="request-pane">
              <div className="request-heading">
                <div className="breadcrumb request-identity">
                  <div className="request-collection-path">
                    <Folder size={13} aria-hidden="true" />
                    <input
                      aria-label="Collection name"
                      title="Folder path, for example Project API/Payments"
                      value={request.collection}
                      onChange={(e) => {
                        if (activeRequestIds().has(request.id) || runnerActive.current) {
                          setNotice('Stop this request or runner before moving it.');
                          return;
                        }
                        update({ collection: e.target.value });
                      }}
                    />
                  </div>
                  <h1 className="request-title" title={request.name}>
                    {request.name || 'Untitled request'}
                  </h1>
                </div>
                <div className="request-header-actions">
                  <button
                    title="Review cURL snippet"
                    aria-label="Review cURL snippet"
                    onClick={() => {
                      try {
                        setModalText(curlSnippet(request));
                        setModal('snippet');
                      } catch (e) {
                        setNotice(String(e));
                      }
                    }}
                  >
                    <Terminal size={14} aria-hidden="true" />
                    <span>cURL</span>
                  </button>
                  <button
                    className="icon"
                    title="Duplicate request"
                    aria-label="Duplicate request"
                    onClick={() => {
                      const r = {
                        ...structuredClone(request),
                        id: crypto.randomUUID(),
                        name: `${request.name} copy`,
                      };
                      change((w) => ({ ...w, requests: [...w.requests, r] }));
                      select(r.id);
                    }}
                  >
                    <Copy size={15} />
                  </button>
                  <details className="request-privacy-options">
                    <summary aria-label="Request options" title="Request options">
                      <SlidersHorizontal size={15} aria-hidden="true" />
                    </summary>
                    <label className="muted">
                      <input
                        type="checkbox"
                        aria-label="Retain private reproduction"
                        checked={retainReproduction}
                        onChange={(e) => setRetainReproduction(e.target.checked)}
                      />
                      Retain exact private request in session memory for reproduction (includes
                      secrets; opt in before Send).
                    </label>
                  </details>
                </div>
              </div>
              {request.id === firstRequestId && (
                <FirstRequestGuide
                  result={result}
                  running={live}
                  saved={!dirty}
                  onDismiss={() => setFirstRequestId(null)}
                />
              )}
              <div className="request-url">
                {request.protocol !== 'http' && (
                  <span
                    className="protocol-select fixed-protocol"
                    data-protocol={request.protocol}
                    aria-label="Protocol"
                    title="Request type is fixed. Create another type from the collection."
                  >
                    <ProtocolIcon size={14} aria-hidden="true" />
                    {protocolEditor.label}
                  </span>
                )}
                {request.protocol === 'http' && (
                  <IntendSelect
                    className="method-select"
                    aria-label="HTTP method"
                    value={request.method}
                    onChange={(e) => update({ method: e.target.value })}
                  >
                    {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].map((m) => (
                      <option key={m} data-method={m}>{m}</option>
                    ))}
                  </IntendSelect>
                )}
                {request.protocol === 'ai' && requestProvider.endpoint ? (
                  <input ref={requestUrl} className="ai-fixed-endpoint" aria-label="Request URL" value={requestEndpoint} readOnly />
                ) : (
                  <VariableField
                    inputRef={requestUrl}
                    label="Request URL"
                    placeholder="Enter request URL"
                    value={request.url}
                    title={request.url || undefined}
                    onValue={(url) => {
                      update({ url });
                      if (aiIssue?.field === 'url') setRequestAiIssue(undefined);
                    }}
                  />
                )}
                {live ? (
                  <button className="stop-button" onClick={() => stop(runIds[selected])}>
                    <Square size={14} />
                    Stop
                  </button>
                ) : (
                  <button
                    ref={sendButton}
                    className="primary send"
                    title={request.protocol === 'ai' ? 'Review AI payload (⌘/Ctrl+Enter)' : 'Send request (⌘/Ctrl+Enter)'}
                    aria-keyshortcuts="Meta+Enter Control+Enter"
                    disabled={request.protocol === 'ai' && (agentBusy || modelsBusy)}
                    onClick={() => send()}
                  >
                    <Play size={14} />
                    {['websocket', 'sse', 'socketio', 'mqtt'].includes(request.protocol)
                      ? 'Connect'
                      : 'Send'}
                  </button>
                )}
              </div>
              {unmatchedUrlVariables.length > 0 && (
                <p className="request-variable-warning" role="status">
                  Check URL {unmatchedUrlVariables.length === 1 ? 'variable' : 'variables'}{' '}
                  <code>{unmatchedUrlVariables.slice(0, 3).join(', ')}</code>
                  {unmatchedUrlVariables.length > 3 ? ' and others' : ''}.
                  {' '}No matching definition in {environment.name} or the request folder.
                </p>
              )}
              <div className="request-setup-bar">
                <MotionTabs className="request-options tabs" label="Request editor">
                  {setupTabs.map((tab, index) => {
                    const TabIcon = tab === 'Body' ? ProtocolIcon : requestTabIcons[tab];
                    return (
                      <button
                        role="tab"
                        id={'request-tab-' + tab}
                        aria-controls="request-editor-panel"
                        aria-selected={editor === tab}
                        tabIndex={editor === tab || (index === 0 && !setupTabs.some((item) => item === editor)) ? 0 : -1}
                        className={editor === tab ? 'active' : ''}
                        onKeyDown={(event) => {
                          const positions: Record<string, number> = {
                            ArrowLeft: (index + setupTabs.length - 1) % setupTabs.length,
                            ArrowRight: (index + 1) % setupTabs.length,
                            Home: 0,
                            End: setupTabs.length - 1,
                          };
                          const next = positions[event.key];
                          if (next === undefined) return;
                          event.preventDefault();
                          const button = document.getElementById('request-tab-' + setupTabs[next]);
                          button?.focus();
                          button?.click();
                        }}
                        onClick={() => {
                          setSetupCollapsed(false);
                          setEditor(tab);
                          if (tab !== editor)
                            setRequestHeight((height) => Math.max(height, requestTabHeight(tab, request.protocol)));
                        }}
                        key={tab}
                      >
                        <TabIcon size={14} aria-hidden="true" data-protocol={editor === tab ? request.protocol : undefined} />
                        {tab === 'Body' && request.protocol === 'sse' ? 'Stream' : tab}
                        {tab === 'Headers' && request.headers.length > 0 && (
                          <span className="count">{request.headers.length}</span>
                        )}
                        {tab === 'Tests' && request.assertions.length > 0 && (
                          <span className="count">{request.assertions.length}</span>
                        )}
                      </button>
                    );
                  })}
                </MotionTabs>
                <nav className="request-context-tools" aria-label="Inspect request">
                  <span aria-hidden="true">Inspect</span>
                  {contextualTools
                    .filter((t) => !['Captures', 'Docs', 'Security'].includes(t))
                    .map((tab) => (
                      <button
                        key={tab}
                        role="tab"
                        aria-selected={editor === tab}
                        onClick={() => {
                          setEditor(tab);
                          setSetupCollapsed(false);
                          setRequestHeight(320);
                        }}
                      >
                        {tab === 'Benchmark' ? 'Performance' : tab}
                      </button>
                    ))}
                </nav>
                <button
                  className="setup-toggle"
                  aria-controls="request-editor-panel"
                  aria-expanded={!setupCollapsed}
                  title={setupCollapsed ? 'Show request setup' : 'Hide request setup'}
                  aria-label={setupCollapsed ? 'Expand request setup' : 'Collapse request setup'}
                  onClick={() => setSetupCollapsed(!setupCollapsed)}
                >
                  <ChevronsUpDown size={14} aria-hidden="true" />
                </button>
              </div>
              <ToolSurface host={rightToolHost && rightTool === editor ? rightToolHost : null}>
                <div
                  className={
                    'request-editor ' +
                    (setupCollapsed ? 'setup-hidden ' : '') +
                    (editor === 'Body' && request.protocol === 'graphql'
                      ? 'graphql-body-editor'
                      : '')
                  }
                  role="tabpanel"
                  id="request-editor-panel"
                  data-protocol={request.protocol}
                  inert={setupCollapsed || undefined}
                  aria-labelledby={'request-tab-' + editor}
                  style={
                    responseTab !== 'Assistant' && !sideBySide
                      ? { height: requestHeight, maxHeight: requestHeight }
                      : undefined
                  }
                >
                  {editor === 'Socket.IO' && <SocketIoInspector key={projectId + request.id} />}
                  {editor === 'gRPC' && (
                    <GrpcInspector
                      onReview={() => setRequestHeight(620)}
                      key={projectId + request.id}
                    />
                  )}
                  {editor === 'MQTT' && (
                    <>
                      <MqttInspector
                        onReview={() => setRequestHeight(620)}
                        key={projectId + request.id}
                      />
                      <MqttSubscribe
                        key={'sub' + projectId + request.id}
                        onReview={() => setRequestHeight(680)}
                      />
                    </>
                  )}
                  {editor === 'Benchmark' && (
                    <BenchmarkPanel
                      key={projectId + request.id}
                      request={request}
                      environment={
                        workspace.environments.find(
                          (e) => e.id === (request.environmentId || workspace.selectedEnvironment),
                        ) || environment
                      }
                      sync={() =>
                        syncSecrets(
                          request,
                          workspace.environments.find(
                            (e) =>
                              e.id === (request.environmentId || workspace.selectedEnvironment),
                          ) || environment,
                        )
                      }
                    />
                  )}
                  {editor === 'MCP' && (
                    <McpInspector
                      key={projectId}
                      onTool={(tool) => {
                        setMcpTool(tool);
                        setEnableMcpTool(false);
                        setApprove(false);
                        if (tool) setAssistantOpen(true);
                      }}
                      onReview={() => setRequestHeight(680)}
                      onContext={(text) => {
                        if (new TextEncoder().encode(text).length > 65536) {
                          setNotice(
                            'MCP result exceeds64KB. Copy a smaller reviewed snippet manually;no truncation applied.',
                          );
                          return;
                        }
                        setMcpSnippet(text);
                        setShareMcp(false);
                        setApprove(false);
                        setAssistantOpen(true);
                        setNotice(
                          'MCP result copied to editable Assistant snippet. Not selected for disclosure,nothing sent.',
                        );
                      }}
                    />
                  )}
                  {editor === 'Params' && (
                    <>
                      <div className="panel-label">Query parameters</div>
                      <PairEditor
                        rows={request.params}
                        onChange={(params) => update({ params })}
                        secretMode
                      />
                    </>
                  )}
                  {editor === 'Headers' && (
                    <>
                      {request.protocol === 'grpc' && (
                        <p className="muted">
                          gRPC metadata: -bin keys use standard base64 (padding optional,no
                          whitespace). Decoded bytes sent,not base64 text.64KB aggregate
                          names/decoded values. Mark private values secret. Optional body
                          captureMetadata:true captures custom response headers/trailers
                          (100rows/64KB combined),private values including base64 binary;default
                          off.
                        </p>
                      )}
                      <div className="panel-label">
                        Request headers<span>Explicit headers, not browser impersonation.</span>
                      </div>
                      <PairEditor
                        rows={request.headers}
                        onChange={(headers) => update({ headers })}
                        secretMode
                      />
                    </>
                  )}
                  {request.protocol === 'ai' && editor === 'Body' && (
                    <section className="protocol-body ai-workbench">
                      <section className="request-section ai-model">
                        <RequestSectionTitle icon={Sparkles}>Model</RequestSectionTitle>
                        <div className="ai-settings-grid">
                          <label>
                            Provider
                            <IntendSelect
                              aria-label="AI request provider"
                              value={request.ai?.provider || 'custom'}
                              disabled={agentBusy || modelsBusy}
                              onChange={(e) => {
                                const provider = e.target.value;
                                if (provider === request.ai?.provider) return;
                                if (!requestProvider.endpoint) customAiUrls.current[request.id] = request.url;
                                update({
                                  url: aiProvider(provider).endpoint || customAiUrls.current[request.id] || localAiEndpoint,
                                  ai: { ...request.ai!, provider, model: '' },
                                });
                                setRequestCredential(undefined);
                                setRequestCatalog(undefined);
                                setRequestAiIssue(undefined);
                              }}
                            >
                              {aiProviderIds.map((id) => (
                                <option key={id} value={id}><ProviderLabel id={id} /></option>
                              ))}
                            </IntendSelect>
                          </label>
                          <label>
                            Model
                            <IntendSelect
                              aria-label="AI model presets"
                              value={requestModelIds.includes(requestModel) ? requestModel : ''}
                              disabled={agentBusy || modelsBusy || !requestModelIds.length}
                              onChange={(e) => {
                                if (e.target.value) update({ ai: { ...request.ai!, model: e.target.value } });
                                setRequestAiIssue(undefined);
                              }}
                            >
                              <option value="">{!requestModelIds.length ? 'Load a model list' : 'Choose a model'}</option>
                              {requestModelIds.map((id) => <option key={id} value={id}>{id}</option>)}
                            </IntendSelect>
                          </label>
                          <label>
                            API key · session only
                            <input
                              aria-label="AI request key"
                              placeholder="Provider API key"
                              type="password"
                              autoComplete="off"
                              disabled={agentBusy || modelsBusy}
                              value={requestAiKey}
                              onChange={(event) => {
                                setRequestCredential({ scope: aiScope, key: event.target.value });
                                setRequestCatalog(undefined);
                                setApprove(false);
                              }}
                            />
                          </label>
                          <label className="ai-model-id">
                            Exact model ID
                            <input
                              aria-label="AI request model"
                              aria-invalid={aiIssue?.field === 'model' || undefined}
                              placeholder="Enter a model ID"
                              value={requestModel}
                              onChange={(e) => {
                                update({ ai: { ...request.ai!, model: e.target.value } });
                                setRequestAiIssue(undefined);
                              }}
                            />
                          </label>
                          <div className="ai-model-catalog">
                            <button onClick={loadRequestModels} disabled={agentBusy || modelsBusy}>
                              <List size={14} aria-hidden="true" /> {modelsBusy ? 'Loading models…' : 'Load available models'}
                            </button>
                            {catalog?.note && <small role="status">{catalog.note}</small>}
                          </div>
                        </div>
                        {aiIssue && aiIssue.field !== 'prompt' && <p className="request-field-error" role="alert">{aiIssue.message}</p>}
                      </section>
                      <section className="request-section ai-prompts">
                        <RequestSectionTitle icon={MessageSquare}>Prompts</RequestSectionTitle>
                        <div className="ai-prompt-grid">
                            <label>
                              User prompt
                              <textarea
                                aria-label="AI request user prompt"
                                aria-invalid={aiIssue?.field === 'prompt' || undefined}
                                placeholder="Ask a question or give the model a task"
                                value={request.body}
                                onChange={(e) => {
                                  update({ body: e.target.value });
                                  if (aiIssue?.field === 'prompt') setRequestAiIssue(undefined);
                                }}
                              />
                            </label>
                            <label>
                              System prompt · optional
                              <textarea
                                aria-label="AI request system prompt"
                                placeholder="Set instructions for the model"
                                value={request.ai?.system || ''}
                                onChange={(e) =>
                                  update({ ai: { ...request.ai!, system: e.target.value } })
                                }
                              />
                            </label>
                        </div>
                      </section>
                      {aiIssue?.field === 'prompt' && <p className="request-field-error" role="alert">{aiIssue.message}</p>}
                      <div className="ai-request-footer">
                        <label>
                          <input
                            aria-label="Stream AI request"
                            type="checkbox"
                            checked={request.ai?.stream || false}
                            onChange={(e) =>
                              update({ ai: { ...request.ai!, stream: e.target.checked } })
                            }
                          />
                          Stream response
                        </label>
                        <span><Shield size={13} aria-hidden="true" /> Review payload before sending</span>
                      </div>
                      <RequestReference title="Output options and provider support">
                        <div className="ai-settings-grid">
                            <label>
                              Sampling override
                              <select
                                aria-label="AI sampling override"
                                value={request.ai?.sampling?.kind || 'default'}
                                onChange={(e) =>
                                  update({
                                    ai: {
                                      ...request.ai!,
                                      sampling:
                                        e.target.value === 'default'
                                          ? undefined
                                          : { kind: e.target.value as 'temperature' | 'top_p', value: 1 },
                                    },
                                  })
                                }
                              >
                                <option value="default">Provider default (omit fields)</option>
                                <option value="temperature">Temperature (0..2)</option>
                                <option value="top_p">Top-p (0..1)</option>
                              </select>
                            </label>
                            {request.ai?.sampling && (
                              <label>
                                Sampling value
                                <input
                                  aria-label="AI sampling value"
                                  type="number"
                                  min="0"
                                  max={request.ai.sampling.kind === 'temperature' ? 2 : 1}
                                  step="0.1"
                                  value={request.ai.sampling.value}
                                  onChange={(e) =>
                                    update({
                                      ai: {
                                        ...request.ai!,
                                        sampling: {
                                          ...request.ai!.sampling!,
                                          value: Number(e.target.value),
                                        },
                                      },
                                    })
                                  }
                                />
                              </label>
                            )}
                            <label>
                              Output format
                              <select
                                aria-label="AI output format"
                                value={request.ai?.outputFormat || 'default'}
                                onChange={(e) =>
                                  update({
                                    ai: {
                                      ...request.ai!,
                                      outputFormat: e.target.value as 'default' | 'json_object',
                                    },
                                  })
                                }
                              >
                                <option value="default">Provider default (omit field)</option>
                                <option value="json_object">JSON object (compatible subset)</option>
                              </select>
                            </label>
                            <label>
                              Output token cap
                              <input
                                type="number"
                                min="1"
                                max="8192"
                                aria-label="AI request output cap"
                                value={request.ai?.maxOutputTokens || 1200}
                                onChange={(e) =>
                                  update({
                                    ai: { ...request.ai!, maxOutputTokens: Number(e.target.value) },
                                  })
                                }
                              />
                            </label>
                        </div>
                        <p>Streaming works with compatible providers and native Anthropic. Sampling and JSON object mode apply to custom and OpenAI-compatible requests. For JSON mode, ask for a JSON object in your prompt. Intend checks the returned text locally for valid JSON and a top-level object.</p>
                        <p>Prompts are saved locally. The API key stays in this session and is sent to the endpoint you approve.</p>
                      </RequestReference>
                    </section>
                  )}
                  {request.protocol === 'http' && editor === 'Body' && (
                    <div className="protocol-body http-mode-bar">
                      <RequestSectionTitle icon={FileCode2}>Request body</RequestSectionTitle>
                      <label className="body-mode">
                        <span>Format</span>
                        <IntendSelect
                          aria-label="HTTP body mode"
                          value={request.bodyMode || 'raw'}
                          onChange={(e) => {
                            update({
                              bodyMode: e.target.value as 'raw' | 'urlencoded' | 'multipart',
                            });
                          }}
                        >
                          <option value="raw">Raw / single file</option>
                          <option value="urlencoded">URL-encoded form</option>
                          <option value="multipart">Multipart fields + one file</option>
                        </IntendSelect>
                      </label>
                    </div>
                  )}
                  {request.protocol === 'http' &&
                    editor === 'Body' &&
                    ['urlencoded', 'multipart'].includes(request.bodyMode || '') && (
                      <section className="request-section form-body">
                        <RequestSectionTitle icon={List}>Form fields</RequestSectionTitle>
                        <PairEditor
                          rows={request.form || []}
                          onChange={(form) => update({ form })}
                          secretMode
                        />
                        <RequestReference title="Form encoding">
                          <p>{request.bodyMode === 'multipart'
                            ? 'Fields are encoded as UTF-8 multipart parts. You can also attach one session file.'
                            : 'Enabled fields use UTF-8 URL encoding. Remove any attachment before sending.'}
                            {' '}Intend preserves field order and duplicate keys. Turn off JSON comment stripping to send a form.
                          </p>
                        </RequestReference>
                      </section>
                    )}
                  {editor === 'Body' && request.protocol === 'sse' && (
                    <section className="protocol-body request-section stream-setup">
                      <RequestSectionTitle icon={Activity}>Event stream</RequestSectionTitle>
                      <p>Connect to an SSE endpoint and watch incoming events in the response pane.</p>
                      <div className="stream-setup-actions">
                        <button onClick={() => setEditor('Params')}><List size={14} aria-hidden="true" /> Query parameters</button>
                        <button onClick={() => setEditor('Headers')}><FileText size={14} aria-hidden="true" /> Headers</button>
                        <button onClick={() => setEditor('Auth')}><LockKeyhole size={14} aria-hidden="true" /> Authentication</button>
                      </div>
                    </section>
                  )}
                  {editor === 'Body' && request.protocol === 'websocket' && (
                    <section className="protocol-body request-section message-setup">
                      <header className="request-section-heading">
                        <RequestSectionTitle icon={MessageSquare}>Outgoing message</RequestSectionTitle>
                        <span className="request-code-language">Text</span>
                      </header>
                      <textarea
                        aria-label="WebSocket message"
                        className="code-editor"
                        placeholder="Write a message"
                        value={socketMessage}
                        onChange={(event) => setSocketMessage(event.target.value)}
                      />
                      <div className="message-setup-footer">
                        <span>{live ? 'Session active' : 'Connect to send messages'}</span>
                        <button disabled={!live} onClick={sendSocketMessage}>
                          <SendHorizontal size={14} aria-hidden="true" /> Send message
                        </button>
                      </div>
                    </section>
                  )}
                  {editor === 'Body' && !['ai', 'sse', 'websocket'].includes(request.protocol) && (
                    <div className={'protocol-body protocol-payload' + (request.protocol === 'graphql' ? ' graphql-payload' : '')}>
                      {request.protocol === 'grpc' && (
                        <section className="request-section grpc-descriptor">
                          <Upload size={17} aria-hidden="true" />
                          <label className="upload-controls">
                            <span className="descriptor-meta"><strong>Descriptor set</strong><small>.protoset, .pb or .bin · up to 1 MB</small></span>
                            <input
                              aria-label="gRPC descriptor set file"
                              type="file"
                              accept=".protoset,.pb,.bin"
                              onChange={async (e) => {
                                const input = e.currentTarget,
                                  file = input.files?.[0];
                                if (!file) return;
                                const origin = request,
                                  generation = sessionGeneration.current,
                                  revision = ++descriptorRevision.current;
                                try {
                                  if (file.size > 1024 * 1024)
                                    throw Error('Descriptor set exceeds1MB');
                                  const bytes = new Uint8Array(await file.arrayBuffer());
                                  if (
                                    generation !== sessionGeneration.current ||
                                    projectTransition.current ||
                                    latestRequest.current !== origin ||
                                    revision !== descriptorRevision.current
                                  )
                                    throw Error(
                                      'Request changed while reading. Choose the descriptor again.',
                                    );
                                  let binary = '';
                                  for (const byte of bytes) binary += String.fromCharCode(byte);
                                  let config: Record<string, unknown> = {
                                    service: '',
                                    method: '',
                                    message: {},
                                  };
                                  if (origin.body.trim()) {
                                    const parsed = JSON.parse(origin.body);
                                    if (
                                      !parsed ||
                                      typeof parsed !== 'object' ||
                                      Array.isArray(parsed)
                                    )
                                      throw Error(
                                        'Existing gRPC configuration must be a JSON object',
                                      );
                                    config = parsed;
                                  }
                                  update({
                                    body: JSON.stringify(
                                      { ...config, descriptorSet: btoa(binary) },
                                      null,
                                      2,
                                    ),
                                  });
                                  setNotice(
                                    'Descriptor loaded locally. Enter service, method and message before sending. Export descriptors with protoc --include_imports --descriptor_set_out.',
                                  );
                                } catch (error) {
                                  setNotice(String(error));
                                } finally {
                                  input.value = '';
                                }
                              }}
                            />
                          </label>
                          {typeof payloadObject?.descriptorSet === 'string' && <span className="descriptor-present">Descriptor in configuration</span>}
                        </section>
                      )}
                      {request.protocol === 'grpc' && (
                        <GrpcRequestMethod key={request.id} body={request.body} onBody={(body) => update({ body })} />
                      )}
                      {(request.protocol !== 'http' || !['urlencoded', 'multipart'].includes(request.bodyMode || '')) && (
                        request.protocol === 'mqtt' || request.protocol === 'socketio' ? (
                          <SubscriptionSetup
                            key={request.id}
                            protocol={request.protocol}
                            body={request.body}
                            onBody={(body) => update({ body })}
                            raw={protocolCodeEditor}
                          />
                        ) : protocolCodeEditor

                      )}
                      {request.protocol === 'graphql' && (
                        <section className="request-section graphql-variables">
                          <header className="request-section-heading">
                            <RequestSectionTitle icon={Braces}>Variables</RequestSectionTitle>
                            <span className="request-code-language">JSON</span>
                          </header>
                          <textarea
                            aria-label="GraphQL variables"
                            aria-invalid={variablesInvalid || undefined}
                            className="code-editor"
                            value={request.variables}
                            placeholder="{}"
                            spellCheck={false}
                            onChange={(e) => update({ variables: e.target.value })}
                          />
                          {variablesInvalid && <p className="request-field-error" role="status">Variables must be a JSON object.</p>}
                          <label className="graphql-operation">
                            <span>Operation name <small>· optional</small></span>
                            <input
                              placeholder="Enter a named operation"
                              aria-label="GraphQL operation name"
                              value={request.operationName || ''}
                              onChange={(e) => update({ operationName: e.target.value })}
                            />
                          </label>
                        </section>
                      )}
                      {request.protocol === 'http' && request.bodyMode !== 'urlencoded' && (
                        <section className="request-section http-payload-options">
                          <header className="request-section-heading">
                            <RequestSectionTitle icon={Paperclip}>Attachment</RequestSectionTitle>
                            <span className="request-code-language">Session · 10 MB max</span>
                          </header>
                          <div className="upload-controls">
                            <button onClick={() => uploadInput.current?.click()}>
                              <Paperclip size={14} aria-hidden="true" />
                              Attach file
                            </button>
                            {request.upload && (
                              <>
                                <span>{request.upload.name} · session only</span>
                                <label hidden={request.bodyMode !== 'multipart'}>
                                  File field
                                  <input
                                    aria-label="Multipart file field"
                                    value={request.upload.fieldName || 'file'}
                                    onChange={(e) =>
                                      update({
                                        upload: { ...request.upload!, fieldName: e.target.value },
                                      })
                                    }
                                  />
                                </label>
                                <button
                                  className="icon"
                                  title="Remove attachment"
                                  onClick={() => {
                                    uploadRevision.current++;
                                    update({ upload: null });
                                  }}
                                >
                                  <X size={12} />
                                </button>
                              </>
                            )}
                            <input
                              hidden
                              ref={uploadInput}
                              type="file"
                              onChange={async (e) => {
                                const input = e.target,
                                  file = input.files?.[0];
                                if (!file) return;
                                const generation = sessionGeneration.current,
                                  revision = ++uploadRevision.current,
                                  origin = request;
                                try {
                                  if (file.size > 10 * 1024 * 1024)
                                    throw Error('Upload exceeds 10 MB');
                                  const bytes = new Uint8Array(await file.arrayBuffer());
                                  if (
                                    generation !== sessionGeneration.current ||
                                    projectTransition.current ||
                                    revision !== uploadRevision.current ||
                                    latestRequest.current !== origin
                                  ) {
                                    setNotice(
                                      'Request or project changed while the attachment was read. Choose the file again.',
                                    );
                                    return;
                                  }
                                  let binary = '';
                                  for (let i = 0; i < bytes.length; i++)
                                    binary += String.fromCharCode(bytes[i]);
                                  update({
                                    upload: {
                                      name: file.name,
                                      data: btoa(binary),
                                      mime: file.type || 'application/octet-stream',
                                    },
                                  });
                                } catch (error) {
                                  setNotice(String(error));
                                } finally {
                                  input.value = '';
                                }
                              }}
                            />
                          </div>
                          {request.bodyMode !== 'multipart' && (
                            <label className="json-comments-mode">
                              <input
                                type="checkbox"
                                checked={!!request.jsonComments}
                                onChange={(e) => update({ jsonComments: e.target.checked })}
                              />
                              Strip JSON comments before sending
                            </label>
                          )}
                        </section>
                      )}
                      {request.protocol === 'grpc' && (
                        <RequestReference title="Streaming modes and descriptor requirements">
                          <p>Use a JSON object for unary and server-streaming messages. For client or bidirectional streams, use an array of up to 100 objects. Send transmits the batch and half-closes the stream.</p>
                          <p>Set <code>interactive: true</code> to keep the stream open. The initial array can be empty. Write additional messages in the response composer and use Half-close when done. The limit is 100 messages and 1 MB over 300 seconds. Composer edits are session-only and use literal values.</p>
                          <p>Include imports in the local descriptor set, including any types used by Any payloads. Bidirectional response previews are capped at 100 messages or 2 MB. Cancellation or errors can leave a partial preview. Review saved request bodies before exporting.</p>
                        </RequestReference>
                      )}
                    </div>
                  )}
                  {editor === 'Auth' && (
                    <div className="auth-grid auth-workbench">
                      <div>
                        <RequestSectionTitle icon={LockKeyhole}>Authentication</RequestSectionTitle>
                        <p className="request-section-note">Credentials stay in this session unless you explicitly export an encrypted snapshot.</p>
                        <IntendSelect
                          aria-label="Auth type"
                          value={request.auth.kind}
                          onChange={(e) => {
                            update({ auth: { ...request.auth, kind: e.target.value } });
                            if (['jwt', 'oauth2', 'awsSigV4', 'digest'].includes(e.target.value))
                              setRequestHeight(420);
                          }}
                        >
                          {[
                            ['none', 'No authentication'],
                            ['plugin', 'Declarative auth extension'],
                            ['bearer', 'Bearer token'],
                            ['jwt', 'JWT (HS256)'],
                            ['oauth2', 'OAuth 2.0 client credentials'],
                            ['awsSigV4', 'AWS SigV4 (raw HTTP subset)'],
                            ['digest', 'Digest (one challenge exchange)'],
                            ['basic', 'Basic authentication'],
                            ['apiKey', 'API key (header)'],
                          ].map(([v, t]) => (
                            <option value={v} key={v}>
                              <span className="provider-label">
                                {v === 'bearer' || v === 'apiKey' ? <KeyRound size={14} aria-hidden="true" />
                                  : v === 'oauth2' ? <Workflow size={14} aria-hidden="true" />
                                  : v === 'none' ? <Shield size={14} aria-hidden="true" />
                                  : <LockKeyhole size={14} aria-hidden="true" />}
                                {t}
                              </span>
                            </option>
                          ))}
                        </IntendSelect>
                      </div>
                      {request.auth.kind !== 'none' && (
                        <div className="auth-fields">
                          {request.auth.kind === 'apiKey' && (
                            <label>
                              API-key header name
                              <input
                                aria-label="API-key header name"
                                placeholder="X-API-Key"
                                value={request.auth.headerName || ''}
                                onChange={(e) =>
                                  update({ auth: { ...request.auth, headerName: e.target.value } })
                                }
                              />
                              <small>
                                Defaults to X-API-Key. The value stays session-only unless
                                explicitly encrypted. Header only; query authentication is not
                                implemented.
                              </small>
                            </label>
                          )}
                          {request.auth.kind === 'plugin' && (
                            <label>
                              Extension ID
                              <input
                                aria-label="Authentication extension ID"
                                value={request.auth.pluginId || ''}
                                onChange={(e) =>
                                  update({ auth: { ...request.auth, pluginId: e.target.value } })
                                }
                              />
                              <small>
                                Choose an ID from Settings extension packs. Headers use this
                                request's session Secret below. HTTP/GraphQL only, no executable
                                code or external plugin access.
                              </small>
                            </label>
                          )}
                          {request.auth.kind === 'awsSigV4' && (
                            <>
                              <label>
                                Access key ID
                                <input
                                  aria-label="AWS access key ID"
                                  value={request.auth.username}
                                  onChange={(e) =>
                                    update({ auth: { ...request.auth, username: e.target.value } })
                                  }
                                />
                              </label>
                              <label>
                                Region
                                <input
                                  aria-label="AWS region"
                                  value={request.auth.region || ''}
                                  onChange={(e) =>
                                    update({ auth: { ...request.auth, region: e.target.value } })
                                  }
                                />
                              </label>
                              <label>
                                Service
                                <input
                                  aria-label="AWS service"
                                  value={request.auth.service || ''}
                                  onChange={(e) =>
                                    update({ auth: { ...request.auth, service: e.target.value } })
                                  }
                                />
                              </label>
                              <label>
                                Optional session token
                                <input
                                  aria-label="AWS session token"
                                  type="password"
                                  autoComplete="off"
                                  value={awsSessionToken}
                                  onChange={(e) => setAwsSessionToken(e.target.value)}
                                />
                              </label>
                              <small>
                                Header SigV4, raw HTTP only. Simple ASCII unescaped normalized paths
                                only. No S3, SigV4a, presigning, credential lookup, retries or clock
                                correction. Session token clears when switching requests. Access
                                ID/region/service are saved metadata; secret key uses session secret
                                below.
                              </small>
                            </>
                          )}
                          {['basic', 'digest'].includes(request.auth.kind) && (
                            <label>
                              Username
                              <input
                                value={request.auth.username}
                                onChange={(e) =>
                                  update({ auth: { ...request.auth, username: e.target.value } })
                                }
                              />
                            </label>
                          )}
                          {request.auth.kind === 'oauth2' && (
                            <>
                              <label>
                                OAuth provider
                                <IntendSelect
                                  aria-label="OAuth provider"
                                  disabled={oauthBusy}
                                  value={oauthAuthorizationEndpoint ? selectedOAuthPreset?.id || 'custom' : 'custom'}
                                  onChange={(event) => {
                                    const preset = oauthPresets.find((item) => item.id === event.target.value);
                                    setOauthAuthorization({ requestId: request.id, url: preset?.authorization || '' });
                                    if (!preset || preset.token === request.auth.tokenUrl) return;
                                    setOauthClientSecret('');
                                    setOauthCanRefresh(false);
                                    setOauthTokenReady(false);
                                    update({ auth: { ...request.auth, tokenUrl: preset.token, secret: '' } });
                                  }}
                                >
                                  <option value="custom"><OAuthPresetLabel id="custom" name="Custom" /></option>
                                  {oauthPresets.map(({ id, name }) => (
                                    <option key={id} value={id}><OAuthPresetLabel id={id} name={name} /></option>
                                  ))}
                                </IntendSelect>
                              </label>
                              {oauthAuthorizationEndpoint && <p className="request-section-note">
                                Authorization endpoint is filled in under the public-client PKCE flow.
                              </p>}
                              <label>
                                Token endpoint
                                <input
                                  aria-label="OAuth token endpoint"
                                  value={request.auth.tokenUrl || ''}
                                  onChange={(e) =>
                                    update({ auth: { ...request.auth, tokenUrl: e.target.value } })
                                  }
                                />
                              </label>
                              <label>
                                Client ID
                                <input
                                  aria-label="OAuth client ID"
                                  value={request.auth.clientId || ''}
                                  onChange={(e) =>
                                    update({ auth: { ...request.auth, clientId: e.target.value } })
                                  }
                                />
                              </label>
                              <label>
                                Scope
                                <input
                                  aria-label="OAuth scope"
                                  value={request.auth.scope || ''}
                                  onChange={(e) =>
                                    update({ auth: { ...request.auth, scope: e.target.value } })
                                  }
                                />
                              </label>
                              <label>
                                Client secret (session)
                                <input
                                  aria-label="OAuth client secret"
                                  type="password"
                                  autoComplete="off"
                                  value={oauthClientSecret}
                                  onChange={(e) => setOauthClientSecret(e.target.value)}
                                />
                              </label>
                              <button
                                disabled={oauthBusy}
                                onClick={async () => {
                                  if (
                                    !window.confirm(
                                      `Exchange client credentials with ${request.auth.tokenUrl}? This sends the client ID/secret and scope to that endpoint once. Client credentials only, no redirects, retries, browser grant or automatic refresh. Provider terms/usage may apply.`,
                                    )
                                  )
                                    return;
                                  setOauthBusy(true);
                                  const generation = sessionGeneration.current;
                                  try {
                                    await secret(
                                      `request:${request.id}:oauthClient`,
                                      oauthClientSecret,
                                    );
                                    const answer = await command<{
                                      message: string;
                                      expiresIn: number;
                                      canRefresh: boolean;
                                    }>('oauth_client_credentials', {
                                      requestId: request.id,
                                      endpoint: request.auth.tokenUrl,
                                      clientId: request.auth.clientId,
                                      scope: request.auth.scope,
                                      approved: true,
                                    });
                                    if (generation === sessionGeneration.current) {
                                      setOauthTokenReady(true);
                                      setOauthCanRefresh(answer.canRefresh);
                                      setNotice(
                                        answer.message +
                                          (answer.expiresIn
                                            ? ` Expires in ${answer.expiresIn} seconds.`
                                            : ''),
                                      );
                                    }
                                  } catch (e) {
                                    setNotice(String(e));
                                  } finally {
                                    setOauthBusy(false);
                                    setOauthClientSecret('');
                                  }
                                }}
                              >
                                {oauthBusy ? 'Exchanging...' : 'Get token explicitly'}
                              </button>
                              {oauthCanRefresh && (
                                <button
                                  disabled={oauthBusy}
                                  onClick={async () => {
                                    if (
                                      !window.confirm(
                                        `Refresh this request's bearer token with ${request.auth.tokenUrl}? Sends session refresh token and client credentials once. No redirects,retries or automatic API send.`,
                                      )
                                    )
                                      return;
                                    setOauthBusy(true);
                                    const generation = sessionGeneration.current;
                                    try {
                                      await secret(
                                        `request:${request.id}:oauthClient`,
                                        oauthClientSecret,
                                      );
                                      const answer = await command<{
                                        message: string;
                                        canRefresh: boolean;
                                      }>('oauth_client_credentials', {
                                        requestId: request.id,
                                        endpoint: request.auth.tokenUrl,
                                        clientId: request.auth.clientId,
                                        scope: request.auth.scope,
                                        approved: true,
                                        refresh: true,
                                      });
                                      if (generation === sessionGeneration.current) {
                                        setOauthTokenReady(true);
                                        setOauthCanRefresh(answer.canRefresh);
                                        setNotice(answer.message);
                                      }
                                    } catch (e) {
                                      setNotice(String(e));
                                    } finally {
                                      setOauthBusy(false);
                                      setOauthClientSecret('');
                                    }
                                  }}
                                >
                                  Refresh token explicitly
                                </button>
                              )}
                              <small>
                                Only the client-credentials grant with HTTP Basic client
                                authentication. Separate public-client PKCE and device controls
                                below. Custom token params are not supported. Explicit refresh is
                                available only if the server returned a session refresh token. Token
                                remains in Java session memory.
                              </small>
                            </>
                          )}
                          {request.auth.kind === 'digest' && (
                            <small>
                              Raw HTTP only. Up to two same-URL requests, including body replay.
                              MD5/SHA-256/SHA-512-256 and session variants; qop auth or legacy
                              no-qop. One challenge only. No auth-int/userhash/nonce cache/stale or
                              password retries. Use TLS. Initial request may itself have effects or
                              cost. No redirects.
                            </small>
                          )}
                          {request.auth.kind === 'oauth2' && (
                            <PkceOAuth
                              key={'pkce' + projectId + request.id + oauthAuthorizationEndpoint}
                              authorizationEndpoint={oauthAuthorizationEndpoint}
                              requestId={request.id}
                              clientId={request.auth.clientId || ''}
                              tokenEndpoint={request.auth.tokenUrl || ''}
                              scope={request.auth.scope || ''}
                              onReady={() => {
                                setOauthTokenReady(true);
                                setOauthCanRefresh(false);
                                update({ auth: { ...request.auth, secret: '' } });
                              }}
                            />
                          )}
                          {request.auth.kind === 'oauth2' && (
                            <DeviceOAuth
                              key={projectId + request.id}
                              requestId={request.id}
                              clientId={request.auth.clientId || ''}
                              tokenEndpoint={request.auth.tokenUrl || ''}
                              scope={request.auth.scope || ''}
                              onReady={() => {
                                setOauthTokenReady(true);
                                setOauthCanRefresh(false);
                                update({ auth: { ...request.auth, secret: '' } });
                              }}
                            />
                          )}
                          {request.auth.kind === 'jwt' && (
                            <label>
                              JWT claims (JSON, saved locally)
                              <textarea
                                aria-label="JWT claims"
                                className="code-editor"
                                value={request.auth.claims || '{}'}
                                onChange={(e) =>
                                  update({ auth: { ...request.auth, claims: e.target.value } })
                                }
                              />
                              <small>
                                HS256 only. Use {'{{timestamp}}'} for Unix seconds. Set exp/iat
                                claims yourself. Claims may contain private data; review before
                                sending.
                              </small>
                            </label>
                          )}
                          <label>
                            {['basic', 'digest'].includes(request.auth.kind)
                              ? 'Password'
                              : request.auth.kind === 'jwt'
                                ? 'HS256 signing secret (at least 32 bytes)'
                                : 'Secret'}
                            <input
                              type="password"
                              autoComplete="off"
                              value={request.auth.secret}
                              onChange={(e) =>
                                update({ auth: { ...request.auth, secret: e.target.value } })
                              }
                            />
                          </label>
                          {request.auth.kind !== 'none' && (
                            <button
                              onClick={async () => {
                                const generation = sessionGeneration.current,
                                  origin = request;
                                try {
                                  await secret(`request:${request.id}:auth`, '', false);
                                  setAwsSessionToken('');
                                  await secret(`request:${request.id}:awsSessionToken`, '', false);
                                  for (const suffix of [
                                    'oauthRefresh',
                                    'oauthEndpoint',
                                    'oauthClientId',
                                  ])
                                    await secret(`request:${request.id}:${suffix}`, '', false);
                                  setOauthCanRefresh(false);
                                  if (
                                    generation !== sessionGeneration.current ||
                                    projectTransition.current ||
                                    latestRequest.current !== origin
                                  ) {
                                    setNotice(
                                      'The earlier authentication secret was cleared. Current editor changes were not overwritten.',
                                    );
                                    return;
                                  }
                                  update({ auth: { ...request.auth, secret: '' } });
                                  setNotice(
                                    'Authentication secret cleared from this session. Re-encrypt your snapshot if you want the saved encrypted copy changed.',
                                  );
                                } catch (error) {
                                  setNotice(String(error));
                                }
                              }}
                            >
                              Clear authentication secret
                            </button>
                          )}
                          <KeychainAuthPanel
                            onExpand={() => setRequestHeight(520)}
                            key={projectId + request.id}
                            request={request}
                            disabled={
                              Object.keys(runIds).length > 0 ||
                              sending.current.size > 0 ||
                              runnerActive.current ||
                              agentBusy ||
                              oauthBusy
                            }
                            prepare={() =>
                              secret(`request:${request.id}:auth`, request.auth.secret)
                            }
                            onReady={() => {
                              setOauthTokenReady(true);
                              if (latestRequest.current === request)
                                update({ auth: { ...request.auth, secret: '' } });
                            }}
                          />
                          <small>
                            {unlockedSnapshot || oauthTokenReady
                              ? 'Blank input uses the unlocked or acquired session value. Enter text to replace it.'
                              : 'Re-enter after restarting, or explicitly unlock an encrypted snapshot in Settings.'}
                          </small>
                        </div>
                      )}
                    </div>
                  )}
                  {editor === 'Security' && (
                    <section className="passive-security">
                      <h3>Passive security review</h3>
                      <p>
                        Local heuristics only. No scanning or network requests. This does not prove
                        the API is secure. Current selected request and its matching completed
                        response only.
                      </p>
                      {(() => {
                        const report = passiveSecurity(
                          request,
                          runFingerprints.current[selected] ===
                            JSON.stringify({ request, environment })
                            ? result
                            : undefined,
                        );
                        return (
                          <>
                            <p>
                              {report.responseChecked
                                ? 'Matching completed response included.'
                                : 'No matching completed response. Request-only checks.'}
                            </p>
                            <p>
                              Response policy hints:{' '}
                              {report.policyCoverage
                                ? `${report.policyCoverage.state},${report.policyCoverage.headersChecked}headers;HTML Content-Type ${report.policyCoverage.htmlObserved ? 'observed' : 'not observed'};HSTS syntax ${report.policyCoverage.hstsObserved ? report.policyCoverage.hstsSyntax : 'not observed'}`
                                : 'no matching completed response'}
                              . At most2000headers/256KiB,64KiB per header. Syntax hints only,not
                              browser/HSTS/CSP/cookie enforcement,preload membership or security
                              clearance.
                            </p>
                            <p>
                              Content heuristics:{' '}
                              {report.contentCoverage
                                .map(
                                  (c) =>
                                    `${c.source}: ${c.state}${c.jsonChecked ? ' (JSON names checked)' : ' (no JSON name review)'}`,
                                )
                                .join('; ')}
                              . At most256KiB/source. Values omitted;fixtures and intended tokens
                              can trigger findings. Checked is not a security pass.
                            </p>
                            {report.findings.length ? (
                              report.findings.map((f) => (
                                <div key={f.code} className="security-finding">
                                  <strong>
                                    {f.level.toUpperCase()} · {f.code}
                                  </strong>
                                  <p>{f.message}</p>
                                </div>
                              ))
                            ) : (
                              <p>No configured heuristic finding. This is not a security pass.</p>
                            )}
                            <button
                              onClick={() => {
                                setModalText(JSON.stringify(report, null, 2));
                                setModal('report');
                              }}
                            >
                              Review passive security report
                            </button>
                          </>
                        );
                      })()}
                    </section>
                  )}
                  {editor === 'Tests' && (
                    <>
                      <section className="request-section assertion-workbench">
                        <RequestSectionTitle icon={ClipboardCheck}>Response assertions</RequestSectionTitle>
                        {request.assertions.length === 0 && (
                          <p className="request-section-note">
                            Check status, headers, timing or response data after a run.
                          </p>
                        )}
                        <div className="assertions">
                          {request.assertions.map((a, i) => (
                            <div key={i} className="assertion-row">
                              <input
                                aria-label="Assertion target"
                                placeholder="status, time, body, header:Name, /json/pointer"
                                value={a.target}
                                onChange={(e) =>
                                  update({
                                    assertions: request.assertions.map((x, j) =>
                                      j === i ? { ...x, target: e.target.value } : x,
                                    ),
                                  })
                                }
                              />
                              <IntendSelect
                                aria-label="Assertion operator"
                                value={a.operator}
                                onChange={(e) =>
                                  update({
                                    assertions: request.assertions.map((x, j) =>
                                      j === i ? { ...x, operator: e.target.value } : x,
                                    ),
                                  })
                                }
                              >
                                {[
                                  'equals',
                                  'contains',
                                  'exists',
                                  'lessThan',
                                  'schema',
                                  'jsonpathEquals',
                                ].map((op) => (
                                  <option key={op}>{op}</option>
                                ))}
                              </IntendSelect>
                              {['schema', 'jsonpathEquals'].includes(a.operator) ? (
                                <textarea
                                  aria-label={
                                    a.operator === 'schema'
                                      ? 'Expected schema'
                                      : 'Expected ordered JSON selections'
                                  }
                                  value={a.expected}
                                  onChange={(e) =>
                                    update({
                                      assertions: request.assertions.map((x, j) =>
                                        j === i ? { ...x, expected: e.target.value } : x,
                                      ),
                                    })
                                  }
                                />
                              ) : (
                                <input
                                  aria-label="Expected value"
                                  value={a.expected}
                                  onChange={(e) =>
                                    update({
                                      assertions: request.assertions.map((x, j) =>
                                        j === i ? { ...x, expected: e.target.value } : x,
                                      ),
                                    })
                                  }
                                />
                              )}
                              <button
                                className="icon"
                                title="Remove assertion"
                                onClick={() =>
                                  update({ assertions: request.assertions.filter((_, j) => j !== i) })
                                }
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ))}
                          <button
                            className="assertion-add"
                            onClick={() =>
                              update({
                                assertions: [
                                  ...request.assertions,
                                  { target: 'status', operator: 'equals', expected: '200' },
                                ],
                              })
                            }
                          >
                            <Plus size={13} />
                            Add assertion
                          </button>
                        </div>
                      </section>
                      <div className="assertion-references">
                        <RequestReference title="Assertion targets and schema support">
                          <p>Use <code>status</code>, <code>time</code>, <code>body</code>, <code>header:Name</code> or a JSON Pointer as the target. Headers use the first value. JSONPath equality compares the complete ordered array of matches, including an empty array.</p>
                          {request.protocol === 'grpc' && <p>Use <code>grpcStatus</code> for the final code, <code>grpcMessages</code> for the ordered message array, and <code>grpcHeader:name</code> or <code>grpcTrailer:name</code> for captured metadata. Binary metadata uses base64. A failed RPC stays failed even if an assertion matches its status.</p>}
                          <p>Schema checks use a bounded subset of draft-07 and 2020-12. Local pointers and recursive references that descend into child instance data are supported. Remote references, unsupported patterns, and unknown dialects report an incomplete check. Duplicate object keys are rejected.</p>
                        </RequestReference>
                        <ExtensionPack
                          key={'pack' + projectId + request.id}
                          packs={workspace.extensionPacks || []}
                          request={request}
                          onExpand={() => setRequestHeight(620)}
                          onApply={(a) => update({ assertions: [...request.assertions, ...a] })}
                        />
                      </div>
                    </>
                  )}
                  {editor === 'Captures' && (
                    <>
                      <div className="panel-label">
                        Response captures
                        <span>JSON Pointer paths. Captures stay in session memory.</span>
                      </div>
                      <PairEditor
                        rows={request.captures}
                        onChange={(captures) => update({ captures })}
                      />
                      <p className="muted">
                        Capture names are available as {'{{NAME}}'} in subsequent requests. Nothing
                        is written to environment files.
                      </p>
                    </>
                  )}
                  {editor === 'Docs' && (
                    <>
                      <details className="transport-options">
                        <summary>Transport, cookies and folder settings</summary>
                        <ClientCertificate
                          key={'cert' + projectId + request.id + request.url}
                          request={request}
                          onReview={() => setRequestHeight(680)}
                          onToggle={(b) => update({ useClientCertificate: b })}
                        />
                        <FolderVariables
                          key={'foldervars' + projectId + request.collection}
                          path={request.collection}
                        />
                        <label>
                          HTTP proxy (optional)
                          <input
                            aria-label="HTTP proxy URL"
                            placeholder="http://localhost:8080"
                            disabled={request.protocol !== 'http'}
                            value={request.proxyUrl || ''}
                            onChange={(e) => update({ proxyUrl: e.target.value })}
                          />
                        </label>
                        <p className="muted">
                          Explicit HTTP proxy, no authentication/SOCKS/PAC/bypass or direct
                          fallback. HTTP requests only (including HTTPS CONNECT). Proxy can see
                          plaintext HTTP credentials/content and all destinations. URL is saved
                          locally. Send asks again; runner lists each proxy. At most8 proxy URLs per
                          session. Does not change global/system proxy.
                        </p>
                        <SessionCookies
                          key={projectId + request.id}
                          request={request}
                          run={result}
                          onChange={(enabled) => update({ useSessionCookies: enabled })}
                        />
                        <label>
                          Response header timeout (ms)
                          <input
                            aria-label="Response header timeout"
                            type="number"
                            min="100"
                            max="300000"
                            step="100"
                            disabled={!['http', 'graphql', 'sse'].includes(request.protocol)}
                            value={request.headerTimeoutMs ?? 30000}
                            onChange={(e) => update({ headerTimeoutMs: Number(e.target.value) })}
                          />
                        </label>
                        <p className="muted">
                          100 to 300,000 ms per HTTP/GraphQL/SSE exchange until response headers.
                          Ignored for WebSocket and AI. Default30seconds;connection10seconds and
                          overall request deadline may stop sooner. Does not time out a progressing
                          response body. Digest can make two separately bounded exchanges inside the
                          same overall deadline. No automatic retry.
                        </p>
                        <label className="request-timeout">
                          Overall request timeout (ms)
                          <input
                            aria-label="Overall request timeout"
                            disabled={request.protocol === 'ai'}
                            type="number"
                            min="100"
                            max="300000"
                            step="100"
                            value={
                              request.timeoutMs ??
                              (['http', 'graphql'].includes(request.protocol) ? 30000 : 300000)
                            }
                            onChange={(e) => update({ timeoutMs: Number(e.target.value) })}
                          />
                        </label>
                        <p className="muted">
                          100 to 300,000 ms, from start through the full response body. HTTP/GraphQL
                          defaults to 30 seconds; streams to 5 minutes. Connection/header and idle
                          limits can stop earlier. Timeout never retries. AI requests use a separate
                          45-second provider transport limit.
                        </p>
                      </details>
                      <details className="contract-docs">
                        <summary>API contract</summary>
                        <OpenApiDocs
                          key={projectId + request.id}
                          requestId={request.id}
                          request={request}
                          run={result}
                          onApply={(a) => update({ assertions: [...request.assertions, a] })}
                        />
                      </details>
                      {request.protocol === 'graphql' && (
                        <GraphqlDocs
                          key={projectId + request.id}
                          document={request.body}
                          operationName={request.operationName || ''}
                          variables={request.variables}
                          response={
                            result?.state === 'complete' &&
                            runFingerprints.current[selected] ===
                              JSON.stringify({ request, environment })
                              ? result.body
                              : undefined
                          }
                          onApply={(draft) => update(draft)}
                        />
                      )}
                      <details
                        className="template-help info-box"
                        onToggle={(e) => {
                          if (e.currentTarget.open) setRequestHeight(520);
                        }}
                      >
                        <summary>Dynamic values and variables</summary>
                        <p>
                          Use these placeholders in URLs, headers, query values or request bodies.
                          Each built-in is generated once per send; repeating it in one request uses
                          the same value. Environment variables with the same name override
                          built-ins. Values are local; no scripts or network are used to generate
                          them.
                        </p>
                        <dl>
                          {[
                            ['uuid', 'Random UUID'],
                            ['timestamp', 'Unix seconds'],
                            ['timestampMs', 'Unix milliseconds'],
                            ['isoTimestamp', 'UTC date/time in ISO 8601'],
                            ['randomInt', 'Random integer from 0 to 999999'],
                            ['YOUR_VARIABLE', 'An enabled environment variable or session capture'],
                          ].map(([name, description]) => (
                            <div key={name}>
                              <dt>
                                <code>{'{{' + name + '}}'}</code>
                              </dt>
                              <dd>{description}</dd>
                            </div>
                          ))}
                        </dl>
                        <p>
                          Substituted values are literal, not evaluated again. Unresolved
                          placeholders or oversized expanded requests reject before sending. Body
                          text and ordinary variables may be private and are saved locally.
                        </p>
                      </details>
                      <textarea
                        className="code-editor"
                        aria-label="Request notes"
                        placeholder="Request purpose, examples, expected errors..."
                        value={request.notes}
                        onChange={(e) => update({ notes: e.target.value })}
                      />
                    </>
                  )}
                </div>
              </ToolSurface>{' '}
              </div>
              </VariableHints.Provider>
              <div
                className={`response-divider split-handle ${resizing ? 'dragging' : ''}`}
                role="separator"
                aria-label="Resize request and response"
                aria-controls="request-pane"
                aria-orientation={sideBySide ? 'vertical' : 'horizontal'}
                aria-valuemin={sideBySide ? 35 : 80}
                aria-valuemax={sideBySide ? 65 : 420}
                aria-valuenow={sideBySide ? splitPercent : Math.min(requestHeight, 420)}
                tabIndex={0}
                title="Drag to resize. Arrow keys adjust, double-click resets."
                onDoubleClick={() => resizeWorkbench(sideBySide ? 50 : requestTabHeight(editor, request.protocol))}
                onKeyDown={(e) => {
                  const previous = sideBySide ? 'ArrowLeft' : 'ArrowUp';
                  const next = sideBySide ? 'ArrowRight' : 'ArrowDown';
                  if (![previous, next, 'Home', 'End'].includes(e.key)) return;
                  e.preventDefault();
                  const step = sideBySide ? 5 : 20;
                  if (e.key === 'Home') resizeWorkbench(sideBySide ? 35 : 80);
                  else if (e.key === 'End') resizeWorkbench(sideBySide ? 65 : 420);
                  else resizeWorkbench((sideBySide ? splitPercent : requestHeight) + (e.key === next ? step : -step));
                }}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  const start = sideBySide ? e.clientX : e.clientY;
                  const initial = sideBySide ? splitPercent : requestHeight;
                  const width = editorWorkspace.current?.clientWidth || 1;
                  setResizing(true);
                  const handle = e.currentTarget;
                  handle.setPointerCapture(e.pointerId);
                  const move = (event: PointerEvent) => {
                    const delta = (sideBySide ? event.clientX : event.clientY) - start;
                    resizeWorkbench(initial + (sideBySide ? Math.round((100 * delta) / width) : delta));
                  };
                  const end = () => {
                    setResizing(false);
                    handle.removeEventListener('pointermove', move);
                    handle.removeEventListener('lostpointercapture', end);
                  };
                  handle.addEventListener('pointermove', move);
                  handle.addEventListener('lostpointercapture', end);
                }}
              />
              <div className="response-pane">
              <div className="response-heading">
                <strong>{request.protocol === 'sse' ? 'Event stream' : 'Response'}</strong>
                {(result || live) && (
                  <div className="response-metrics" aria-label="Response metrics">
                    <span className={live && !result?.error ? 'pending' : result?.error || (result?.status ?? 0) >= 400 ? 'bad' : 'good'}>
                      {request.protocol === 'grpc' && result?.grpcStatus
                        ? 'gRPC ' + (result.state === 'cancelled' ? 'CANCELLED' : result.grpcStatus)
                        : result?.protocolState && live
                          ? result.protocolState
                          : result?.status || (live ? (result?.state === 'running' ? 'Running' : 'Connecting') : result?.state)}
                    </span>
                    {result && (
                      <>
                        <span title="Elapsed time"><Clock size={12} aria-hidden="true" /> {result.elapsedMs} ms</span>
                        <span title="Bytes received">{result.bytes.toLocaleString()} B</span>
                        {result.status > 0 && !live && <span className="muted">{result.state}</span>}
                      </>
                    )}
                  </div>
                )}
              </div>
              <button
                className="workflow-preview-launch"
                style={{ display: 'none' }}
                onClick={() => setWorkflowPreview(true)}
              >
                Preview request + response designs
              </button>
              <MotionTabs className="response-options tabs" label="Response view">
                {['Body', 'Headers', 'Tests', 'Timeline'].map((t) => (
                  <button
                    key={t}
                    role="tab"
                    id={'response-tab-' + t}
                    aria-controls="response-view-panel"
                    aria-selected={responseTab === t}
                    tabIndex={responseTab === t ? 0 : -1}
                    className={responseTab === t ? 'active' : ''}
                    onClick={() => setResponseTab(t)}
                  >
                    {t === 'Body' && request.protocol === 'sse' ? 'Events' : t}
                    {t === 'Tests' && result?.tests.length ? (
                      <span className="count">
                        {result.tests.filter((x) => x.passed).length}/{result.tests.length}
                      </span>
                    ) : null}
                  </button>
                ))}
                <span className="editor-hint">
                  {['websocket', 'sse', 'socketio', 'mqtt'].includes(request.protocol)
                    ? 'Live session · max 5 minutes / 2 MB'
                    : 'Preview limit 2 MB'}
                </span>
              </MotionTabs>
              {result && responseTab === 'Body' && (
                <div className="response-tools">
                  <IntendSelect
                    aria-label="Response format"
                    value={bodyMode}
                    onChange={(e) => {
                      setBodyMode(e.target.value as 'pretty' | 'raw');
                      setQueryResult(null);
                    }}
                  >
                    <option value="pretty"><ResponseMark view={autoResponseView} /></option>
                    <option value="raw"><span className="response-mark"><FileCode2 size={14} aria-hidden="true" />Raw text</span></option>
                  </IntendSelect>
                  <button className="response-raw" aria-pressed={bodyMode === 'raw'} onClick={() => {
                    setBodyMode(bodyMode === 'raw' ? 'pretty' : 'raw');
                    setQueryResult(null);
                  }}><ResponseMark view="raw" /></button>
                  <details
                    className="response-view-menu"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.currentTarget.open = false;
                        e.currentTarget.querySelector('summary')?.focus();
                      }
                    }}
                  >
                    <summary>Inspect</summary>
                    <div
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('button')) {
                          const menu = e.currentTarget.closest('details');
                          if (menu) menu.open = false;
                        }
                      }}
                    >
                      <button
                        aria-pressed={jsonResponse}
                        onClick={() => {
                          setBrowseJson(!jsonResponse);
                          setPreviewImage(false);
                          setBodyMode('pretty');
                          setQueryResult(null);
                        }}
                      >
                        {jsonResponse ? 'Show text' : 'Browse JSON'}
                      </button>
                      <button
                        aria-pressed={imageResponse}
                        onClick={() => {
                          setPreviewImage(!previewImage);
                          setBrowseJson(false);
                          setBodyMode(imageResponse ? 'raw' : 'pretty');
                          setQueryResult(null);
                        }}
                      >
                        {imageResponse ? 'Show text' : 'Preview image'}
                      </button>
                    </div>
                  </details>
                  <input
                    aria-label="Search response"
                    placeholder="Find in response"
                    value={responseSearch}
                    disabled={!responseMatchesText && request.protocol !== 'sse'}
                    onChange={(e) => setResponseSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && navigableMatches) {
                        e.preventDefault();
                        moveResponseMatch(e.shiftKey ? -1 : 1);
                      }
                    }}
                  />
                  {responseSearch && responseMatchesText && (
                    <div className="response-match-navigation">
                      <span className="response-match-count" role="status">
                        {navigableMatches
                          ? `${activeResponseMatch + 1} of ${navigableMatches}${responseMatchCount > 1000 ? '+' : ''}`
                          : 'No matches'}
                      </span>
                      <button aria-label="Previous response match" title="Previous match (Shift+Enter)"
                        disabled={navigableMatches < 2} onClick={() => moveResponseMatch(-1)}>
                        <ChevronUp size={14} aria-hidden="true" />
                      </button>
                      <button aria-label="Next response match" title="Next match (Enter)"
                        disabled={navigableMatches < 2} onClick={() => moveResponseMatch(1)}>
                        <ChevronDown size={14} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                  <button
                    aria-pressed={wrapResponse}
                    title="Wrap response lines"
                    disabled={!responseMatchesText}
                    onClick={() => {
                      setWrapResponse(!wrapResponse);
                      localStorage.setItem('intend-wrap-response', String(!wrapResponse));
                    }}
                  >
                    Wrap
                  </button>
                  <button
                    className="response-copy"
                    title="Copy response body"
                    aria-label="Copy response body"
                    disabled={!result.body && !result.events.length}
                    onClick={async () => {
                      const body = queryResult?.output ?? (
                        result.events.length
                          ? result.events.join(request.protocol === 'sse' ? '' : '\n')
                          : responseContent
                      );
                      try {
                        await navigator.clipboard.writeText(body);
                        setNotice('Response body copied.');
                      } catch {
                        setNotice('Could not copy the response body. Select the text to copy it.');
                      }
                    }}
                  >
                    <Copy size={14} aria-hidden="true" />
                  </button>
                  <button
                    className="response-download"
                    title="Save response"
                    aria-label="Save response"
                    disabled={['running', 'connecting'].includes(result.state)}
                    onClick={async () => {
                      const approval = await reviewWorkspace({
                        title: 'Save response',
                        description:
                          'Save the received preview as a UTF-8 text file. The file may contain private data or secrets.',
                        action: 'Save file',
                      });
                      if (approval !== null)
                        downloadLocal(
                          result.events.length ? result.events.join(request.protocol === 'sse' ? '' : '\n') : rawResponseSource,
                          'intend-response.txt',
                          'text/plain',
                        );
                    }}
                  >
                    <ArrowDownToLine size={13} aria-hidden="true" />
                  </button>
                  <details className="response-filter-controls">
                    <summary>
                      <ListFilter size={14} aria-hidden="true" /> Filter
                    </summary>
                    <div className="response-filter-fields">
                      <IntendSelect
                        aria-label="Response query language"
                        value={queryKind}
                        onChange={(e) => setQueryKind(e.target.value)}
                      >
                        <option value="jsonpath">JSONPath</option>
                        <option value="xpath">XPath</option>
                      </IntendSelect>
                      <input
                        aria-label="Response query"
                        title={
                          queryKind === 'jsonpath'
                            ? "Location paths only: $.data[*].name, quoted keys, signed [index], [start:end:step]. Reverse slices supported; zero step selects nothing. Integers limited to six digits. Filters: [?(@.price < 10)], [?(@.field)] existence, && / || / ! with grouping, max8 nesting/32 nodes. Unions [0,2], ['a','b']; descendant ..name / ..[selectors], .* wildcard. Max32 selectors/segment,100,000 candidate visits,128 descendant depth,1,000 matches/2MB output. Ordered duplicates retained; object member order follows stored JSON, not portable across implementations. Filter comparison operands accept literals or candidate @ or original-response root $ singular paths (8segments each);deep equality bounded32depth/10000cumulative nodes per filter operand. Filters cannot join unions. No functions/scripts; not full RFC9535."
                            : "Child/descendant element paths / or //,numeric indexes,[@attribute='literal'] exact predicates,final /@attribute or terminal text()/comment() with optional[index] on child/descendant paths. Text index is per parent,not global. Max32steps/100000visits/depth128/1000matches/2MB. No functions,namespaces,general predicates or entities."
                        }
                        placeholder={queryKind === 'jsonpath' ? '$.data[*].name' : '/root/item[1]'}
                        value={queryExpression}
                        onChange={(e) => setQueryExpression(e.target.value)}
                      />
                      <button
                        disabled={
                          queryBusy ||
                          !queryExpression ||
                          ['running', 'connecting'].includes(result.state)
                        }
                        onClick={async () => {
                          const runId = result.id,
                            generation = sessionGeneration.current,
                            snapshot = queryExpression;
                          querySnapshot.current = { runId, expression: snapshot };
                          setQueryBusy(true);
                          try {
                            const answer = await command<{
                              count: number;
                              output: string;
                              language: string;
                            }>('query_response', {
                              id: runId,
                              kind: queryKind,
                              expression: queryExpression,
                            });
                            if (
                              generation === sessionGeneration.current &&
                              latestRequest.current?.id === result.requestId &&
                              querySnapshot.current?.runId === runId &&
                              querySnapshot.current?.expression === snapshot
                            ) {
                              setQueryResult(answer);
                              setRecentQueries(rememberQuery(queryKind, snapshot));
                            }
                          } catch (e) {
                            setQueryResult(null);
                            setNotice(`Filter rejected: ${e}`);
                          } finally {
                            setQueryBusy(false);
                          }
                        }}
                      >
                        {queryBusy ? 'Filtering...' : 'Filter'}
                      </button>
                      {recentQueries.length > 0 && (
                        <IntendSelect
                          aria-label="Recent response filters (this session)"
                          value=""
                          onChange={(e) => {
                            const item = recentQueries[Number(e.target.value)];
                            if (item) {
                              setQueryKind(item.kind);
                              setQueryExpression(item.expression);
                            }
                          }}
                        >
                          <option value="">Recent filters</option>
                          {recentQueries.map((q, i) => (
                            <option key={q.kind + q.expression} value={String(i)}>
                              {q.kind === 'jsonpath' ? 'JSON' : 'XML'}: {q.expression}
                            </option>
                          ))}
                        </IntendSelect>
                      )}
                    </div>
                  </details>
                </div>
              )}
              {responseTab === 'Body' &&
                result?.state === 'complete' &&
                runFingerprints.current[request.id] === JSON.stringify({ request, environment }) &&
                request.protocol !== 'sse' && (
                  <div className="response-followups">
                    <ResponseActions
                      key={result.id}
                      run={result}
                      onReview={() => setRequestHeight(300)}
                      onApply={(a) => update({ assertions: [...request.assertions, a] })}
                      onCapture={(p) => {
                        if (
                          request.captures.length >= 1000 ||
                          request.captures.some((c) => c.key === p.key)
                        )
                          throw Error('Capture already exists or the 1,000 capture limit was reached.');
                        update({ captures: [...request.captures, p] });
                      }}
                    />
                    {['http', 'graphql'].includes(request.protocol) && !result.events.length && (
                      <BugReport
                        key={result.id + JSON.stringify({ request, environment })}
                        request={request}
                        run={result}
                        environment={environment}
                        extensions={workspace.extensions || []}
                      />
                    )}
                  </div>
                )}
              {!!result?.warnings?.length && (
                <div className="response-warnings" role="status">
                  {result.warnings.map((warning, i) => (
                    <p key={i}>{warning}</p>
                  ))}
                </div>
              )}
              {
                <div
                  className="response-view"
                  role="tabpanel"
                  id="response-view-panel"
                  aria-labelledby={'response-tab-' + responseTab}
                >
                  {request.protocol === 'ai' && agentBusy && aiStreamPreview ? (
                    <div>
                      <p>STREAMING PREVIEW · Incomplete,not a saved result</p>
                      <CodePreview text={aiStreamPreview} />
                    </div>
                  ) : result ? (
                    result.error &&
                    !(request.protocol === 'sse' && result.events.length > 0) &&
                    !(
                      request.protocol === 'grpc' &&
                      ((responseTab === 'Headers' && result.grpcMetadataCaptured) ||
                        (responseTab === 'Tests' && result.tests.length > 0))
                    ) ? (
                      <div className="error-message">
                        <AlertCircle size={20} />
                        <h3>
                          {result.state === 'cancelled' ? 'Request stopped' : 'Request failed'}
                        </h3>
                        <p>{result.error}</p>
                        <small>No automatic retry was performed.</small>
                        <div className="error-recovery">
                          <button
                            onClick={() => {
                              setSetupCollapsed(false);
                              setEditor('Params');
                              document
                                .querySelector<HTMLInputElement>('[aria-label="Request URL"]')
                                ?.focus();
                            }}
                          >
                            Check URL and parameters
                          </button>
                          <button
                            onClick={() => {
                              setSetupCollapsed(false);
                              setEditor('Auth');
                            }}
                          >
                            Review authorization
                          </button>
                          <p className="muted">When ready, choose Send to try again.</p>
                        </div>
                      </div>
                    ) : responseTab === 'Headers' ? (
                      <div className="response-headers">
                        {request.protocol === 'grpc' && (
                          <>
                            <p>
                              {result.grpcMetadataCaptured
                                ? 'Private custom gRPC metadata. Binary -bin values are base64. Transport grpc-* omitted. ' +
                                  (result.grpcMetadataLimited
                                    ? 'Preview incomplete:100rows/64KB limit.'
                                    : 'Bounded preview. Not automatically saved/shared.')
                                : 'Custom gRPC metadata not captured. Set captureMetadata:true in descriptor configuration before Send.'}
                            </p>
                            {result.grpcMetadataCaptured && <h4>Response headers</h4>}
                          </>
                        )}
                        {result.headers.map((h, i) => (
                          <div key={i}>
                            <strong>{h.key}</strong>
                            <span>{h.value}</span>
                          </div>
                        ))}
                        {request.protocol === 'grpc' && result.grpcMetadataCaptured && (
                          <>
                            <h4>Response trailers</h4>
                            {(result.grpcTrailers || []).map((h, i) => (
                              <div key={i}>
                                <strong>{h.key}</strong>
                                <span>{h.value}</span>
                              </div>
                            ))}
                          </>
                        )}
                      </div>
                    ) : responseTab === 'Tests' ? (
                      <div className="test-results">
                        {result.tests.length ? (
                          result.tests.map((t, i) => (
                            <div key={i} className={t.passed ? 'good' : 'bad'}>
                              {t.passed ? <Check size={14} /> : <X size={14} />} {t.target}{' '}
                              {t.operator} {t.expected}
                              {t.schemaResult && (
                                <span>
                                  {' '}
                                  · schema {t.schemaResult.state}
                                  {t.schemaResult.unsupported?.map((x, j) => (
                                    <span key={j}>
                                      {' '}
                                      · {x.path}: {x.code}
                                    </span>
                                  ))}
                                  {t.schemaResult.issues?.map((x, j) => (
                                    <span key={j}>
                                      {' '}
                                      · {x.path}: {x.code}
                                    </span>
                                  ))}
                                </span>
                              )}
                              {t.assertionResult && (
                                <span>
                                  {' '}
                                  · {t.assertionResult.state}: {t.assertionResult.code}
                                </span>
                              )}
                            </div>
                          ))
                        ) : (
                          <p className="muted">Add assertions in the Tests tab before sending.</p>
                        )}
                      </div>
                    ) : responseTab === 'Timeline' ? (
                      <pre>{`Session: ${result.id}\nState: ${result.state}\nStatus: ${result.status}\nElapsed: ${result.elapsedMs} ms\nReceived: ${result.bytes} bytes\nRedirects: disabled\nAutomatic retries: disabled\n${result.events.join('\n')}`}</pre>
                    ) : queryResult ? (
                      <div className="query-result">
                        <div className="query-result-heading">
                          <strong>
                            {queryResult.count} {queryResult.count === 1 ? 'match' : 'matches'}
                          </strong>
                          <button onClick={() => setQueryResult(null)}>
                            Show original response
                          </button>
                        </div>
                        <p className="muted">
                          Read-only filter. The original response is unchanged.
                        </p>
                        <CodePreview text={queryResult.output} query={responseSearch} wrap={wrapResponse} activeMatch={activeResponseMatch} />
                        <details className="query-limit-details">
                          <summary>Query language and limits</summary>
                          <p className="muted">{queryResult.language}</p>
                          <p className="muted">
                            Bounded local query, not full JSONPath/XPath. JSON unions retain order
                            and duplicates; object order follows this response. No
                            scripts/functions. JSON:32 segments/selectors,100,000 visits,128
                            descendant depth;filter comparison operands literals or candidate
                            @/original-response root $ singular paths (8segments);structural
                            equality32depth/10000cumulative nodes per operand;bare @/$ singular
                            paths test existence,not truthiness;no bare literals/nonsingular
                            operands;1,000 matches and2MB output max.
                            XML:32steps,100000visits,128depth;child/descendant
                            elements,indexes,attribute existence/equality,terminal child/descendant
                            text()/comment() with optional per-parent index;no namespaces/entities.
                            Any bound/error rejects the whole query.
                          </p>
                        </details>
                      </div>
                    ) : imageResponse ? (
                      <MediaPreview key={result.id} text={rawResponseSource} />
                    ) : jsonResponse ? (
                      <JsonInspector key={result.id} text={result.body} />
                    ) : request.protocol === 'sse' && bodyMode !== 'raw' ? (
                      <SseEvents
                        key={result.id}
                        chunks={result.events}
                        query={responseSearch}
                        active={['running', 'connecting'].includes(result.state)}
                      />
                    ) : result.events.length ? (
                      <pre className={wrapResponse ? 'stream-output stream-output-wrap' : 'stream-output'}>
                        <HighlightText text={result.events.join(request.protocol === 'sse' ? '' : '\n')} query={responseSearch} activeMatch={activeResponseMatch} />
                      </pre>
                    ) : (
                      <CodePreview
                        text={
                          responseContent ||
                          (['running', 'connecting'].includes(result.state)
                            ? 'Waiting for response…'
                            : 'Empty response body')
                        }
                        query={responseSearch}
                        wrap={wrapResponse}
                        activeMatch={activeResponseMatch}
                      />
                    )
                  ) : (
                    <div className="response-empty">
                      <Terminal size={22} aria-hidden="true" />
                      <h3>{live ? 'Waiting for response…' : 'No response yet'}</h3>
                      {!live && <p>Send the request to see the result here.</p>}
                    </div>
                  )}
                </div>
              }
              {request.protocol === 'grpc' && result?.grpcWriteState && (
                <div className="socket-composer">
                  <input
                    aria-label="gRPC interactive message JSON"
                    value={socketMessage}
                    onChange={(e) => setSocketMessage(e.target.value)}
                    placeholder={'{"message":{"text":"hello"}}'}
                  />
                  <button
                    disabled={!live || result.grpcWriteState !== 'open'}
                    onClick={async () => {
                      try {
                        await command('send_message', {
                          id: runIds[selected],
                          message: socketMessage,
                        });
                        setNotice('');
                      } catch (e) {
                        setNotice(String(e));
                      }
                    }}
                  >
                    Send gRPC message
                  </button>
                  <button
                    disabled={!live || result.grpcWriteState !== 'open'}
                    onClick={async () => {
                      try {
                        await command('send_message', {
                          id: runIds[selected],
                          message: '{"halfClose":true}',
                        });
                        setNotice('');
                      } catch (e) {
                        setNotice(String(e));
                      }
                    }}
                  >
                    Half-close gRPC stream
                  </button>
                  <span className="muted">
                    {result.grpcWriteState}; {result.grpcSentMessages || 0} messages sent. Literal
                    session-only messages. Partial output on cancel/error is incomplete.
                  </span>
                </div>
              )}
              {['socketio', 'mqtt'].includes(request.protocol) && (
                <div className="socket-composer">
                  <input
                    aria-label={
                      request.protocol === 'socketio' ? 'Socket.IO emit JSON' : 'MQTT publish JSON'
                    }
                    value={socketMessage}
                    onChange={(e) => setSocketMessage(e.target.value)}
                    placeholder={
                      request.protocol === 'socketio'
                        ? '{"event":"echo","args":["hello"]}'
                        : '{"topic":"test/topic","payload":"hello","qos":0,"retained":false}'
                    }
                  />
                  <button
                    disabled={!live}
                    onClick={sendSocketMessage}
                  >
                    <SendHorizontal size={14} aria-hidden="true" />
                    Send message
                  </button>
                </div>
              )}
              </div>
            </div>
          ) : (
            <div className="welcome workbench-empty">
              <div className="workbench-start">
                <span className="workbench-start-icon">
                  <Terminal size={22} aria-hidden="true" />
                </span>
                <h1>{workspace.requests.length ? 'Open a request' : 'Start with a request'}</h1>
                <p>
                  {workspace.requests.length
                    ? 'Choose a request from Collections, or create a new one.'
                    : 'Choose a protocol to open a draft in My collection.'}
                </p>
                {!workspace.requests.length && (
                  <div className="draft-shortcuts">
                    {requestKinds.map(kind => (
                      <button key={kind.id} title={kind.description} data-protocol={kind.id}
                        onClick={() => createRequest(kind.id, 'My collection')}>
                        <ProtocolMark protocol={kind.id} />{kind.name}
                      </button>
                    ))}
                  </div>
                )}
                <div className="workbench-empty-actions">
                  {!!workspace.requests.length && <button className="primary" onClick={() => add()}>
                    <Plus size={15} aria-hidden="true" /> Create a request
                  </button>}
                  <button onClick={openImport}>
                    <ArrowDownToLine size={15} aria-hidden="true" /> Import workspace
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
        {
          <aside
            className={
              'agent-panel inline-assistant docked-assistant' +
              (assistantOpen ? '' : ' panel-collapsed')
            }
            aria-hidden={!assistantOpen}
            inert={!assistantOpen || undefined}
            role="complementary"
            aria-label="Assistant panel"
            style={{ '--assistant-width': `${dockWidth}px` } as React.CSSProperties}
          >
            <div
              className="assistant-resize"
              role="separator"
              aria-label="Resize Assistant"
              aria-orientation="vertical"
              aria-valuemin={300}
              aria-valuemax={600}
              aria-valuenow={dockWidth}
              tabIndex={0}
              title="Drag to resize Assistant. Arrow keys adjust; double-click resets."
              onDoubleClick={() => setDockWidth(324)}
              onKeyDown={(e) => {
                if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
                  e.preventDefault();
                  setDockWidth((w) =>
                    e.key === 'Home'
                      ? 300
                      : e.key === 'End'
                        ? 600
                        : Math.max(300, Math.min(600, w + (e.key === 'ArrowLeft' ? 10 : -10))),
                  );
                }
              }}
              onPointerDown={(e) => {
                if (e.button !== 0 || window.innerWidth <= 1100) return;
                e.preventDefault();
                dockDrag.current = { x: e.clientX, width: dockWidth };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!dockDrag.current) return;
                setDockWidth(
                  Math.max(
                    300,
                    Math.min(600, dockDrag.current.width + dockDrag.current.x - e.clientX),
                  ),
                );
              }}
              onPointerUp={(e) => {
                dockDrag.current = null;
                if (e.currentTarget.hasPointerCapture(e.pointerId))
                  e.currentTarget.releasePointerCapture(e.pointerId);
              }}
              onPointerCancel={() => {
                dockDrag.current = null;
              }}
              onLostPointerCapture={() => {
                dockDrag.current = null;
              }}
            />
            <nav className="right-tool-strip" aria-label="Right panel tools">
              {[
                { name: 'AI', icon: Sparkles },
                { name: 'Docs', icon: FileCode2 },
                { name: 'Captures', icon: Copy },
                { name: 'Security', icon: Shield },
              ].map(({ name, icon: Icon }) => (
                <button
                  key={name}
                  title={name}
                  aria-label={'Open ' + name + ' panel'}
                  aria-pressed={rightTool === name}
                  onClick={() => {
                    setSourceSelected('');
                    setRightTool(name);
                    if (name !== 'AI') {
                      setEditor(name);
                      setSetupCollapsed(false);
                      setHomeOpen(false);
                    } else {
                      setEditor('Params');
                      setSetupCollapsed(false);
                    }
                  }}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span aria-hidden="true">{name}</span>
                </button>
              ))}
            </nav>
            <div className="agent-title">
              <span>
                <Sparkles size={17} />
                {rightTool === 'AI' ? 'Assistant' : rightTool}
              </span>
              <button
                className="icon"
                title="Close assistant"
                onClick={() => setAssistantOpen(false)}
              >
                <X size={17} />
              </button>
            </div>
            <div
              className={'right-tool-host' + (rightTool === 'AI' ? ' right-ai-hidden' : '')}
              ref={setRightToolHost}
            />
            {rightTool !== 'AI' && !request && (
              <p className="panel-empty-hint">Open a request to use {rightTool}.</p>
            )}
            <div className={rightTool === 'AI' ? 'agent-scroll' : 'agent-scroll right-ai-hidden'}>
              <div className="assistant-controls">
                <details className="conversation-controls">
                  <summary>Conversation options</summary>
                  <label>
                    <input
                      type="checkbox"
                      aria-label="Enable Python Assistant inspection tool"
                      checked={pythonTools}
                      disabled={agentBusy}
                      onChange={(e) => {
                        setPythonTools(e.target.checked);
                        setApprove(false);
                      }}
                    />
                    Enable offline Python inspection tool for this investigation
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      aria-label="Use Python agent layer"
                      checked={agentLayer}
                      disabled={agentBusy}
                      onChange={(e) => {
                        setAgentLayer(e.target.checked);
                        setApprove(false);
                      }}
                    />
                    Python agent layer: local Python orchestrates the chat, Java keeps
                    transport/review
                  </label>
                  {agentLayer && (
                    <small>
                      Same reviewed context,provider,per-turn payload review and read-only proposal
                      tools;Python owns chat and project investigation using shared static-analysis
                      evidence. No code edits, commands or request sends. Streaming works on both
                      layers; selected MCP actions use separate exact Java review/transport and
                      result-disclosure gates.
                    </small>
                  )}
                  {pythonTools && (
                    <small>
                      System Python3 required. Uses only selected redacted request flags/header
                      names and optional reviewed redacted response. No user code/source
                      execution,network or mutation. Results/paths may be private;next model
                      disclosure still needs exact review. Python project investigation uses the
                      same reviewed report and separate model payload approvals.
                    </small>
                  )}
                  <label>
                    <input
                      type="checkbox"
                      aria-label="Stream Assistant compatible tools"
                      checked={assistantStream}
                      disabled={agentBusy}
                      onChange={(e) => {
                        setAssistantStream(e.target.checked);
                        setApprove(false);
                      }}
                    />
                    Stream Assistant turns (compatible or native Anthropic)
                  </label>
                  <button
                    onClick={() => {
                      if (agentBusy) return;
                      setMcpTool(null);
                      setEnableMcpTool(false);
                      setMcpSnippet('');
                      setShareMcp(false);
                      setConversation([]);
                      conversationContext.current = '';
                      setAgent(null);
                      setPrompt('');
                      setApprove(false);
                    }}
                  >
                    New conversation
                  </button>
                  <label>
                    <input
                      type="checkbox"
                      aria-label="Include reviewed session followups"
                      checked={followups}
                      disabled={agentBusy}
                      onChange={(e) => {
                        setFollowups(e.target.checked);
                        setApprove(false);
                      }}
                    />
                    Include up to4 recent prompt/answer pairs in next exact payload
                  </label>
                  {conversation.length > 0 && (
                    <small>
                      {conversation.length / 2} session pairs. Context changes require a new
                      conversation. Records never load into this history.
                    </small>
                  )}
                  <details className="conversation-records">
                    <summary>Local conversation records</summary>
                    <p>
                      Explicit plaintext prompt/answer records. May contain private data. No
                      source,tool context,keys or hidden payloads are saved. Loading is read-only
                      and never resumes model context.
                    </p>
                    <button
                      onClick={async () => {
                        try {
                          setRecords(await command('list_conversation_records'));
                        } catch (e) {
                          setNotice(String(e));
                        }
                      }}
                    >
                      Load record list
                    </button>
                    {records.map((r) => (
                      <div key={r.id}>
                        <button
                          onClick={async () => {
                            try {
                              setViewRecord(
                                await command('read_conversation_record', { id: r.id }),
                              );
                            } catch (e) {
                              setNotice(String(e));
                            }
                          }}
                        >
                          {r.title}
                        </button>
                        <button
                          onClick={async () => {
                            if (
                              !window.confirm('Delete this local conversation record permanently?')
                            )
                              return;
                            try {
                              await command('delete_conversation_record', { id: r.id });
                              setRecords((x) => x.filter((i) => i.id !== r.id));
                              if (viewRecord?.id === r.id) setViewRecord(null);
                            } catch (e) {
                              setNotice(String(e));
                            }
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    ))}
                    {viewRecord && (
                      <>
                        <h4>{viewRecord.title} · Read-only</h4>
                        <pre>{viewRecord.prompt + '\n\n' + viewRecord.answer}</pre>
                        <button onClick={() => setViewRecord(null)}>Close record</button>
                      </>
                    )}
                    {agent && (
                      <button
                        onClick={() =>
                          setRecordDraft(
                            JSON.stringify(
                              {
                                title: request?.name || 'Conversation',
                                prompt: answerPrompt,
                                answer: agent.answer,
                              },
                              null,
                              2,
                            ),
                          )
                        }
                      >
                        Prepare conversation record
                      </button>
                    )}
                    {recordDraft && (
                      <>
                        <textarea
                          aria-label="Conversation record review"
                          value={recordDraft}
                          onChange={(e) => setRecordDraft(e.target.value)}
                        />
                        <button
                          onClick={async () => {
                            try {
                              const record = JSON.parse(recordDraft);
                              await command('save_conversation_record', { record });
                              setRecordDraft('');
                              setRecords(await command('list_conversation_records'));
                              setNotice(
                                'Reviewed plaintext conversation record saved locally. No model call.',
                              );
                            } catch (e) {
                              setNotice(String(e));
                            }
                          }}
                        >
                          Save reviewed conversation record locally
                        </button>
                      </>
                    )}
                  </details>
                </details>
                <details className="assistant-context-settings">
                  <summary>Context &amp; model</summary>
                  <div className="selected-context">
                    <FileCode2 size={14} />
                    <span>{request?.name || 'Select a request'}</span>
                    <span className="context-tag">
                      {request?.method} · {environment.name}
                    </span>
                  </div>
                  <details className="lint-card">
                    <summary>Local request checks</summary>
                    <span className="eyebrow">LOCAL CHECKS · NO MODEL</span>
                    {request ? (
                      localLint(request).map((x, i) => (
                        <p key={i}>
                          <AlertCircle size={12} />
                          {x}
                        </p>
                      ))
                    ) : (
                      <p>Select or create a request to begin.</p>
                    )}
                  </details>
                  <details className="provider-settings">
                    <summary>
                      Model connection <ChevronDown size={12} />
                    </summary>
                    <label>
                      Provider
                      <IntendSelect
                        aria-label="AI provider"
                        value={providerId}
                        disabled={agentBusy || modelsBusy}
                        onChange={(e) => chooseProvider(e.target.value)}
                      >
                        {aiProviderIds.map((id) => (
                          <option key={id} value={id}><ProviderLabel id={id} /></option>
                        ))}
                      </IntendSelect>
                    </label>
                    {providerId === 'custom' && (
                      <label>
                        OpenAI-compatible base URL
                        <input
                          aria-label="AI provider URL"
                          disabled={agentBusy || modelsBusy}
                          value={provider}
                          onChange={(e) => {
                            setProvider(e.target.value);
                            setApprove(false);
                          }}
                          placeholder="http://localhost:11434/v1"
                        />
                      </label>
                    )}
                    <button
                      disabled={modelsBusy || agentBusy}
                      onClick={async () => {
                        const chosen = providerId,
                          generation = sessionGeneration.current;
                        let host = '';
                        try {
                          host = new URL(provider).hostname;
                        } catch {
                          setModelsNote('Invalid provider URL');
                          return;
                        }
                        const remote = !['localhost', '127.0.0.1', '[::1]'].includes(host);
                        if (
                          remote &&
                          !window.confirm(
                            `Send the selected provider API key to ${host} to load its model catalog? No request context or inference is sent. Verify this is the intended provider.`,
                          )
                        )
                          return;
                        setApprove(false);
                        setModelsBusy(true);
                        try {
                          await secret('ai:provider', aiKey);
                          const data = await command<{
                            models: string[];
                            hasMore: boolean;
                            message: string;
                          }>('list_ai_models', {
                            provider: chosen,
                            baseUrl: provider,
                            allowRemote: remote,
                          });
                          if (generation === sessionGeneration.current) {
                            setApprove(false);
                            setModels(data.models);
                            setModelsNote(
                              data.message +
                                (data.hasMore
                                  ? ' More entries exist; enter a model ID if missing.'
                                  : ''),
                            );
                            if (!model && data.models[0]) setModel(data.models[0]);
                          }
                        } catch (e) {
                          setModelsNote(String(e));
                        } finally {
                          setModelsBusy(false);
                        }
                      }}
                    >
                      {modelsBusy ? 'Loading catalog...' : 'Load models'}
                    </button>
                    {models.length > 0 && (
                      <label>
                        Available models
                        <IntendSelect
                          aria-label="Available AI models"
                          disabled={agentBusy || modelsBusy}
                          value={model}
                          onChange={(e) => {
                            setModel(e.target.value);
                            setApprove(false);
                          }}
                        >
                          {models.map((id) => (
                            <option key={id} value={id}>
                              {id}
                            </option>
                          ))}
                        </IntendSelect>
                      </label>
                    )}
                    <label>
                      Model ID
                      <input
                        aria-label="AI model"
                        disabled={agentBusy || modelsBusy}
                        value={model}
                        onChange={(e) => {
                          setModel(e.target.value);
                          setApprove(false);
                        }}
                        placeholder="Choose a model or enter its exact ID"
                      />
                    </label>
                    <small>{modelsNote}</small>
                    {providerId === 'gemini' && (
                      <small>
                        Gemini uses its official OpenAI-compatible beta API. Advanced native
                        features are not enabled.
                      </small>
                    )}
                    {providerId === 'anthropic' && (
                      <small>
                        Native Messages API. Use a workspace-scoped key. Extra workspace routing is
                        not configured.
                      </small>
                    )}
                    <label>
                      API key (session only)
                      <input
                        aria-label="AI provider key"
                        disabled={agentBusy || modelsBusy}
                        type="password"
                        autoComplete="off"
                        value={aiKey}
                        onChange={(e) => {
                          setAiKey(e.target.value);
                          setApprove(false);
                        }}
                      />
                    </label>
                    <small>
                      No provider or model is bundled. Local model setup and hardware are your own.
                      Remote providers may charge.
                    </small>
                  </details>
                  <button
                    className="context-preview-button"
                    onClick={() => setSafetyPreview('context')}
                  >
                    Preview exact-context review design
                  </button>
                  {request && (
                    <PythonInspection
                      key={projectId + request.id}
                      request={request}
                      run={
                        result &&
                        runFingerprints.current[selected] ===
                          JSON.stringify({ request, environment })
                          ? result
                          : undefined
                      }
                    />
                  )}
                  {mcpTool && (
                    <details className="mcp-model-tool" open>
                      <summary>Selected MCP tool for model investigation</summary>
                      <p>
                        {mcpTool.name} at {mcpTool.endpoint}
                      </p>
                      <p>
                        Server description/schema untrusted. Enabling discloses this tool definition
                        to the model only after exact model review. Every requested MCP call
                        separately shows exact endpoint/arguments and possible remote effects/cost.
                        Tool results need another model disclosure approval. No automatic execution
                        or retry.
                      </p>
                      <label>
                        <input
                          type="checkbox"
                          aria-label="Enable selected MCP tool for Assistant"
                          checked={enableMcpTool}
                          disabled={agentBusy}
                          onChange={(e) => {
                            setEnableMcpTool(e.target.checked);
                            setApprove(false);
                          }}
                        />
                        Enable this selected tool for the next investigation
                      </label>
                      <button
                        disabled={agentBusy}
                        onClick={() => {
                          setMcpTool(null);
                          setEnableMcpTool(false);
                          setApprove(false);
                        }}
                      >
                        Remove selected MCP tool
                      </button>
                    </details>
                  )}
                  <details className="mcp-context-review">
                    <summary>Reviewed MCP result snippet</summary>
                    <p>
                      Paste or prepare an MCP result,then review/edit every field. May contain
                      private data or hostile instructions. Source roles remain untrusted data,never
                      authority. No automatic tool execution or MCP follow-up. Nothing goes to a
                      model unless selected and approved in each exact payload.
                    </p>
                    <textarea
                      aria-label="Reviewed MCP result snippet"
                      value={mcpSnippet}
                      onChange={(e) => {
                        setMcpSnippet(e.target.value);
                        setShareMcp(false);
                        setApprove(false);
                      }}
                    />
                    <label>
                      <input
                        type="checkbox"
                        aria-label="Include reviewed MCP result in model context"
                        checked={shareMcp}
                        disabled={!mcpSnippet || agentBusy}
                        onChange={(e) => {
                          setShareMcp(e.target.checked);
                          setApprove(false);
                        }}
                      />
                      Include this exact reviewed MCP snippet in next model context
                    </label>
                    <button
                      disabled={agentBusy}
                      onClick={() => {
                        setMcpSnippet('');
                        setShareMcp(false);
                        setApprove(false);
                      }}
                    >
                      Clear MCP snippet
                    </button>
                  </details>
                  <details className="source-review">
                    <summary>Source snippet, reviewed folder and local static analysis</summary>
                    <p>
                      Viewing a file never shares it. Review/edit this snippet before selecting
                      model disclosure. Filename filters and redaction do not prove it has no
                      secrets.
                    </p>
                    <textarea
                      aria-label="Reviewed source snippet"
                      value={sourceSnippet}
                      onChange={(e) => {
                        sourceAnalysisRevision.current++;
                        setSourceSnippet(e.target.value);
                        setShareSource(false);
                        setSourceAnalysis('');
                        setSourceDraft('');
                        setApprove(false);
                      }}
                    />
                    <button
                      disabled={!sourceSnippet || agentBusy}
                      onClick={async () => {
                        const text = sourceSnippet,
                          revision = sourceRevision.current,
                          analysisRevision = ++sourceAnalysisRevision.current;
                        try {
                          const report = await command('analyze_source_snippet', {
                            text,
                            name:
                              sourceTabs.find((f) => f.id === sourceSelected)?.name || 'snippet.py',
                          });
                          if (
                            revision === sourceRevision.current &&
                            analysisRevision === sourceAnalysisRevision.current
                          ) {
                            setSourceAnalysis(JSON.stringify(report, null, 2));
                            setSourceDraft('');
                          }
                        } catch (e) {
                          setNotice(String(e));
                        }
                      }}
                    >
                      Analyze local source statically
                    </button>
                    {sourceAnalysis && (
                      <>
                        <ProjectInvestigation report={sourceAnalysis} onDraft={setSourceDraft} />
                        <pre>{sourceAnalysis}</pre>
                        <label>
                          Explicit API base URL
                          <input
                            aria-label="Source draft base URL"
                            placeholder="http://localhost:8000"
                            value={sourceBase}
                            onChange={(e) => {
                              setSourceBase(e.target.value);
                              setSourceDraft('');
                            }}
                          />
                        </label>
                        {JSON.parse(sourceAnalysis).routes?.map((route: SourceRoute, i: number) => (
                          <button
                            key={i}
                            disabled={agentBusy || !sourceBase}
                            onClick={() => {
                              try {
                                setSourceDraft(
                                  JSON.stringify(sourceRequestDraft(route, sourceBase), null, 2),
                                );
                              } catch (e) {
                                setNotice(String(e));
                              }
                            }}
                          >
                            Prepare {route.method} {route.path} request draft
                          </button>
                        ))}
                      </>
                    )}
                    {sourceRoot && (
                      <div className="source-tree-analysis">
                        <span className="eyebrow">REVIEWED FOLDER · READ ONLY</span>
                        <button
                          disabled={agentBusy}
                          onClick={async () => {
                            const revision = sourceRevision.current,
                              analysisRevision = ++sourceAnalysisRevision.current;
                            try {
                              const selection = await command<{
                                ticket: string;
                                selected: { name: string; bytes: number }[];
                                omitted: { name: string; reason: string }[];
                                inventoryBounded: boolean;
                              }>('prepare_source_tree', { rootId: sourceRoot.rootId });
                              if (
                                revision !== sourceRevision.current ||
                                analysisRevision !== sourceAnalysisRevision.current
                              )
                                return;
                              const approved = await new Promise<boolean>((resolve) =>
                                setSourceSelectionReview({
                                  data: JSON.stringify(selection, null, 2),
                                  resolve,
                                }),
                              );
                              if (
                                !approved ||
                                revision !== sourceRevision.current ||
                                analysisRevision !== sourceAnalysisRevision.current
                              )
                                return;
                              const report = await command('analyze_source_tree', {
                                rootId: sourceRoot.rootId,
                                ticket: selection.ticket,
                              });
                              if (
                                revision === sourceRevision.current &&
                                analysisRevision === sourceAnalysisRevision.current
                              ) {
                                setSourceTreeAnalysis(JSON.stringify(report, null, 2));
                                setShareSourceTree(false);
                                setSourceDraft('');
                              }
                            } catch (e) {
                              setNotice(String(e));
                            }
                          }}
                        >
                          Analyze reviewed Java/Python folder
                        </button>
                        <small>
                          Static read-only Java/Python analysis of up to48 reviewed .java/.py files
                          (1MB total). No imports,execution,network or model call. Routes are
                          bounded Python decorator or Java17 Spring annotation candidates,not proof
                          endpoints exist. Java requires explicit imports and concrete noninherited
                          controllers;conditions/custom mappings/constants/auth/security remain
                          unsupported. Python registration receiver,nesting and dynamic prefixes
                          remain unresolved.
                        </small>
                        {sourceTreeAnalysis && (
                          <>
                            <ProjectInvestigation
                              report={sourceTreeAnalysis}
                              onDraft={setSourceDraft}
                            />
                            <p className="source-coverage-summary">
                              Selection coverage:{' '}
                              {JSON.parse(sourceTreeAnalysis).selectionCoverage?.selected.length ??
                                JSON.parse(sourceTreeAnalysis).filesAnalyzed}{' '}
                              selected /{' '}
                              {JSON.parse(sourceTreeAnalysis).selectionCoverage
                                ?.eligibleSourceFiles ?? 'unknown'}{' '}
                              eligible Java/Python files;{' '}
                              {JSON.parse(sourceTreeAnalysis).selectionCoverage?.omitted.length ??
                                0}{' '}
                              omitted. Inventory{' '}
                              {JSON.parse(sourceTreeAnalysis).selectionCoverage?.inventoryBounded
                                ? 'bounded,more files may be missing'
                                : 'within listing bound,filters still apply'}
                              . Routes{' '}
                              {JSON.parse(sourceTreeAnalysis).routesBounded
                                ? 'bounded;more candidates may be omitted'
                                : 'within route limit,static candidates only'}
                              . Not atomic or full project coverage.
                            </p>
                            <pre>{sourceTreeAnalysis}</pre>
                            <label>
                              Explicit API base URL
                              <input
                                aria-label="Folder draft base URL"
                                placeholder="http://localhost:8000"
                                value={sourceBase}
                                onChange={(e) => {
                                  setSourceBase(e.target.value);
                                  setSourceDraft('');
                                }}
                              />
                            </label>
                            {JSON.parse(sourceTreeAnalysis).routes?.map(
                              (route: SourceRoute, i: number) => (
                                <button
                                  key={'tree' + i}
                                  disabled={agentBusy || !sourceBase}
                                  onClick={() => {
                                    try {
                                      setSourceDraft(
                                        JSON.stringify(
                                          sourceRequestDraft(route, sourceBase),
                                          null,
                                          2,
                                        ),
                                      );
                                    } catch (e) {
                                      setNotice(String(e));
                                    }
                                  }}
                                >
                                  Prepare {route.method} {route.path} request draft
                                </button>
                              ),
                            )}
                            <label>
                              <input
                                type="checkbox"
                                aria-label="Include reviewed folder analysis in model context"
                                checked={shareSourceTree}
                                disabled={agentBusy}
                                onChange={(e) => {
                                  setShareSourceTree(e.target.checked);
                                  setApprove(false);
                                }}
                              />
                              Include this exact folder analysis report in the next model payload.
                              Filenames and paths may be private.
                            </label>
                          </>
                        )}
                      </div>
                    )}
                    {sourceDraft && (
                      <>
                        <label>
                          Review source request draft
                          <textarea
                            aria-label="Source request draft"
                            value={sourceDraft}
                            onChange={(e) => setSourceDraft(e.target.value)}
                          />
                        </label>
                        <p>
                          Verify the full URL,method,inputs and tests. Static analysis does not
                          prove the endpoint exists. Adding only changes the editor. Save/send
                          separately.
                        </p>
                        <button
                          disabled={agentBusy}
                          onClick={() => {
                            try {
                              const r = reviewedSourceDraft(sourceDraft);
                              r.id = crypto.randomUUID();
                              change((w) => ({ ...w, requests: [...w.requests, r] }));
                              setSourceSelected('');
                              select(r.id);
                              setSourceDraft('');
                              setPanel('Collections');
                              setNotice(
                                'Reviewed source draft added to editor. Nothing sent or saved.',
                              );
                            } catch (e) {
                              setNotice(String(e));
                            }
                          }}
                        >
                          Add reviewed source draft to editor
                        </button>
                      </>
                    )}
                    <label>
                      <input
                        type="checkbox"
                        aria-label="Include reviewed source in model context"
                        checked={shareSource}
                        onChange={(e) => {
                          setShareSource(e.target.checked);
                          setApprove(false);
                        }}
                      />
                      Include this reviewed snippet in exact model payload. May contain private
                      code.
                    </label>
                  </details>
                  <label>
                    Assistant task
                    <IntendSelect
                      aria-label="Assistant task"
                      disabled={agentBusy}
                      value={aiTask}
                      onChange={(e) => {
                        setAiTask(e.target.value);
                        setAgent(null);
                        setApprove(false);
                      }}
                    >
                      <option value="investigate">Investigate selected request</option>
                      <option value="project">Investigate reviewed project (Python layer)</option>
                      <option value="diagnose">Diagnose approved response</option>
                      <option value="docs">Draft reviewed request documentation</option>
                      <option value="compare">Analyze observed response changes</option>
                      <option value="tests">Generate reviewed assertions</option>
                      <option value="generate">Generate a new HTTP request draft</option>
                    </IntendSelect>
                  </label>
                  <p>
                    Drafts are untrusted suggestions. Review every field. Applying never sends or
                    saves. Assertion drafts replace all existing tests.
                  </p>
                  {comparison && (
                    <details className="response-comparison" open>
                      <summary>Retained response comparison context</summary>
                      <p>
                        Exact IDs {comparison.beforeId} and {comparison.afterId}. Values omitted,but
                        paths/header names can be private. Configuration identity is
                        reported;dynamic values,cookies,certificate contents and final wire equality
                        are not verified. Not schema/compatibility/performance verdict. Backend
                        recomputes before each investigation. Leaving request/environment requires
                        preparing context again.
                      </p>
                      <textarea
                        aria-label="Comparison context review"
                        className="modal-json"
                        readOnly
                        value={JSON.stringify(comparison.summary, null, 2)}
                      />
                      <label>
                        <input
                          aria-label="Include comparison in Assistant context"
                          type="checkbox"
                          checked={includeComparison}
                          disabled={
                            agentBusy ||
                            comparison.requestId !== selected ||
                            comparison.fingerprint !==
                              JSON.stringify({ request, environment, projectId })
                          }
                          onChange={(e) => {
                            setIncludeComparison(e.target.checked);
                            setApprove(false);
                          }}
                        />
                        Include reviewed comparison only after exact model disclosure review
                      </label>
                      <button
                        disabled={agentBusy}
                        onClick={() => {
                          setComparison(null);
                          setIncludeComparison(false);
                          setApprove(false);
                        }}
                      >
                        Remove comparison context
                      </button>
                    </details>
                  )}
                  <details className="context-controls">
                    <summary>Choose request context</summary>
                    <label>
                      <input
                        type="checkbox"
                        checked={includeBody}
                        onChange={(e) => {
                          setIncludeBody(e.target.checked);
                          setApprove(false);
                        }}
                      />
                      Include redacted JSON request body
                    </label>
                    <p>
                      URLs omit query values; named secrets are redacted. Paths and ordinary fields
                      can still be private. Review your data first. Non-JSON payloads are omitted.
                    </p>
                  </details>
                </details>
              </div>
              {!agentBusy && !prompt.trim() && (!agent || agent.requestId !== selected) && (
                <div className="chat-welcome assistant-empty">
                  {request ? (
                    <div className="assistant-suggestions" aria-label="Suggested prompts">
                      <button
                        onClick={() => fillAssistantPrompt('Explain this request and its inputs.')}
                      >
                        <FileCode2 size={15} aria-hidden="true" />
                        <span>Explain this request</span>
                        <ChevronRight size={14} aria-hidden="true" />
                      </button>
                      {assistantResponse ? (
                        <button
                          onClick={() => fillAssistantPrompt(
                            'Explain the response status and payload. Use response data only if I include it.',
                          )}
                        >
                          <Braces size={15} aria-hidden="true" />
                          <span>Explain the response</span>
                          <ChevronRight size={14} aria-hidden="true" />
                        </button>
                      ) : request.protocol === 'graphql' ? (
                        <button
                          onClick={() => fillAssistantPrompt(
                            'Explain how the GraphQL operation uses variables and what inputs I need to provide.',
                          )}
                        >
                          <Braces size={15} aria-hidden="true" />
                          <span>Review GraphQL variables</span>
                          <ChevronRight size={14} aria-hidden="true" />
                        </button>
                      ) : (
                        <button
                          onClick={() => fillAssistantPrompt(
                            'Suggest functional tests for this request based on its expected behavior.',
                          )}
                        >
                          <Braces size={15} aria-hidden="true" />
                          <span>Help write tests</span>
                          <ChevronRight size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <p>Open a request to start a conversation.</p>
                  )}
                </div>
              )}
              {conversation.length > 0 && (
                <details className="session-conversation">
                  <summary>Current session conversation</summary>
                  {conversation.map((m, i) => (
                    <div key={i}>
                      <strong>{m.role === 'user' ? 'You' : 'Assistant'}</strong>
                      <pre>{m.content}</pre>
                    </div>
                  ))}
                </details>
              )}
              {agentBusy && assistantStream && aiStreamPreview && (
                <div className="agent-stream-preview">
                  <strong>Draft response</strong>
                  <pre>{aiStreamPreview}</pre>
                  <small>
                    Tool JSON is assembled before local processing. Every model continuation still
                    needs exact approval.
                  </small>
                </div>
              )}
              {agent && agent.requestId === selected && (
                <div className="agent-answer">
                  <div className="assistant-turn-prompt">
                    <strong>You</strong>
                    <p>{answerPrompt}</p>
                  </div>
                  <h3>Assistant response</h3>
                  <pre>{agent.answer}</pre>
                  <details>
                    <summary>Investigation trace ({agent.steps.length} tools)</summary>
                    {agent.steps.map((s, i) => (
                      <div key={i} className="tool-step">
                        <strong>
                          {s.turn}. {s.tool}
                        </strong>
                        <pre>{JSON.stringify(s.result, null, 2)}</pre>
                      </div>
                    ))}
                  </details>
                  {agent.draft && (
                    <button
                      onClick={() => {
                        setModalText(JSON.stringify(agent.draft, null, 2));
                        setModal('aiDraft');
                      }}
                    >
                      Review new request draft
                    </button>
                  )}
                  {agent.proposal && (
                    <button className="primary" onClick={reviewPatch}>
                      Review proposed patch
                    </button>
                  )}
                </div>
              )}
            </div>
            <div
              className={rightTool === 'AI' ? 'agent-composer' : 'agent-composer right-ai-hidden'}
            >
              {request && (
                <div className="assistant-request-context">
                  <FileCode2 size={14} aria-hidden="true" />
                  <span title={request.name}>{request.name}</span>
                  <small
                    data-method={request.protocol === 'http' ? request.method : undefined}
                    data-protocol={request.protocol === 'http' ? undefined : request.protocol}
                  >
                    {requestTabLabel(request)}
                  </small>
                </div>
              )}
              <textarea
                ref={assistantPromptInput}
                aria-label="Ask assistant"
                rows={2}
                disabled={!request || agentBusy}
                value={prompt}
                onChange={(e) => {
                  setPrompt(e.target.value);
                  setAssistantIssue('');
                  setApprove(false);
                }}
                onKeyDown={(event) => {
                  if (
                    !event.nativeEvent.isComposing &&
                    matchesHotkey(event.nativeEvent, 'mod+enter')
                  ) {
                    event.preventDefault();
                    event.stopPropagation();
                    assistantSubmit.current?.click();
                  }
                }}
                placeholder={request ? 'Ask about this request…' : 'Select a request to begin'}
              />
              {assistantIssue && <p className="assistant-issue" role="alert">{assistantIssue}</p>}
              {request && (assistantResponse || includeResponse) && (
                <label className="assistant-response-option">
                  <input
                    type="checkbox"
                    checked={includeResponse}
                    disabled={agentBusy}
                    onChange={(e) => {
                      setIncludeResponse(e.target.checked);
                      setAssistantIssue('');
                      setApprove(false);
                    }}
                  />
                  {assistantResponse ? 'Include redacted JSON response' : 'Response changed. Remove its context.'}
                </label>
              )}
              <div className="assistant-composer-actions">
                {agentBusy ? (
                  <>
                    <span role="status">
                      {modelReview ? 'Waiting for your review' : 'Working on your request…'}
                    </span>
                    <button
                      onClick={() => command('cancel_agent').catch((e) => reportAssistantIssue(String(e)))}
                    >
                      Stop investigation
                    </button>
                  </>
                ) : (
                  <>
                    {request && Boolean(prompt.trim()) && (
                      <label className="consent">
                        <input
                          type="checkbox"
                          checked={approve}
                          onChange={(e) => {
                            approvedSnapshot.current = e.target.checked ? reviewFingerprint() : '';
                            setApprove(e.target.checked);
                          }}
                        />
                        <span>Review up to 4 model turns</span>
                      </label>
                    )}
                    <button
                      ref={assistantSubmit}
                      className="primary assistant-submit"
                      aria-label="Investigate request"
                      title="Investigate request (⌘/Ctrl+Enter)"
                      aria-keyshortcuts="Meta+Enter Control+Enter"
                      disabled={!request || !prompt.trim() || !approve || (includeResponse && !assistantResponse)}
                      onClick={ask}
                    >
                      <ArrowUpFromLine size={15} aria-hidden="true" />
                      <span>Review prompt</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </aside>
        }
      </main>
      <footer
        role="status"
        aria-live="polite"
        className={`statusbar ${/failed|error|rejected|could not|stale/i.test(notice) ? 'status-error' : ''}`}
      >
        <span>
          <span className="tiny-dot" />
          {notice || 'Local workspace'}
        </span>
        <div>
          <span>{workspace.requests.length} {workspace.requests.length === 1 ? 'request' : 'requests'}</span>
          {Object.keys(runIds).length > 0 && <span>{Object.keys(runIds).length} active</span>}
        </div>
      </footer>
      <input
        ref={importInput}
        hidden
        type="file"
        multiple
        accept=".json,.yaml,.yml,.bru,.har,.zip"
        onChange={async (e) => {
          const input = e.target;
          await reviewFiles(Array.from(input.files || []));
          input.value = '';
        }}
      />
      {onboardingActive && (
        <Onboarding
          workspace={workspace}
          onChoose={chooseOnboardingTask}
          onDismiss={dismissOnboarding}
        />
      )}
      {workflowPreview && (
        <Suspense fallback={null}>
          <WorkflowPreview onClose={() => setWorkflowPreview(false)} />
        </Suspense>
      )}
      {safetyPreview && (
        <Suspense fallback={null}>
          <SafetyPreview kind={safetyPreview} onClose={() => setSafetyPreview(null)} />
        </Suspense>
      )}
      {modelReview && (
        <div className="modal-backdrop" style={{ zIndex: 3000 }}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={
              modelReview.kind === 'mcp' ? 'Review exact MCP tool call' : 'Review exact model turn'
            }
          >
            <h2>
              {modelReview.kind === 'mcp'
                ? 'Review exact MCP tool call'
                : 'Review exact model turn'}
            </h2>
            <p>
              {modelReview.kind === 'mcp'
                ? 'The model requested a remote tool action. This is not permission to execute it. This exact call goes to '
                : 'This payload goes to '}{' '}
              {modelReview.endpoint}. {modelReview.credential}.{' '}
              {modelReview.kind === 'mcp'
                ? 'MCP calls may change remote data or incur charges.'
                : 'Provider usage may cost credits.'}{' '}
              Decline if anything should not leave this machine. Every later tool-result turn needs
              a separate review.
            </p>
            {modelReview.kind === 'mcp' && (
              <p>
                Transport: {modelReview.transport}. HTTP: {modelReview.httpMethod}. Session header:{' '}
                {modelReview.sessionHeader}. Session phase: {modelReview.sessionPhase}.{' '}
                {modelReview.transportNote}
              </p>
            )}
            <textarea
              aria-label={
                modelReview.kind === 'mcp' ? 'Exact MCP tool payload' : 'Exact model payload'
              }
              className="modal-json"
              readOnly
              value={JSON.stringify(modelReview.payload, null, 2)}
            />
            <label className="consent">
              <input
                aria-label={
                  modelReview.kind === 'mcp'
                    ? 'Approve exact MCP tool payload'
                    : 'Approve exact model payload'
                }
                type="checkbox"
                checked={modelReviewConsent}
                onChange={(e) => setModelReviewConsent(e.target.checked)}
              />
              I reviewed this exact payload, destination, remote effects and any cost.
            </label>
            <div className="modal-actions">
              <button
                onClick={async () => {
                  try {
                    await command('approve_model_review', { id: modelReview.id, approved: false });
                  } finally {
                    setModelReview(null);
                  }
                }}
              >
                {modelReview.kind === 'mcp' ? 'Decline MCP tool call' : 'Decline model turn'}
              </button>
              <button
                className="primary"
                disabled={!modelReviewConsent || Date.now() > modelReview.expiresAt}
                onClick={async () => {
                  try {
                    if (approvedSnapshot.current !== reviewFingerprint()) {
                      await command('cancel_agent');
                      throw Error('Context changed after review. Investigation cancelled.');
                    }
                    await command('approve_model_review', { id: modelReview.id, approved: true });
                    setModelReview(null);
                  } catch (e) {
                    setNotice(String(e));
                    setModelReview(null);
                  }
                }}
              >
                {modelReview.kind === 'mcp' ? 'Send this MCP tool call' : 'Send this model turn'}
              </button>
            </div>
          </div>
        </div>
      )}
      {contractReview && (
        <div className="modal-backdrop">
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Review frozen collection contracts"
          >
            <h2>Review frozen collection contracts</h2>
            <p>
              Private saved specs and examples below. No send yet. Approve these exact associations,
              then separately confirm the runner destinations/send count. Incomplete contract checks
              fail; association is not on-wire mapping proof.
            </p>
            <textarea
              className="modal-json"
              aria-label="Exact frozen contract review"
              readOnly
              value={contractReview.text}
            />
            <div className="modal-actions">
              <button onClick={() => contractReview.resolve(false)}>
                Cancel contract run review
              </button>
              <button onClick={() => contractReview.resolve(true)}>
                Approve exact saved contracts
              </button>
            </div>
          </div>
        </div>
      )}
      {sourceSelectionReview && (
        <div className="modal-backdrop">
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Review exact Java/Python source selection"
          >
            <h2>Review exact Java/Python source selection</h2>
            <p>
              Selected relative paths,byte counts and omitted reasons below. Local static analysis
              only,no execution/network/model. Inventory filters and bounds remain incomplete;not an
              atomic repository snapshot. Content hashes checked again before analysis. Ticket
              expires after2minutes.
            </p>
            <textarea
              aria-label="Exact Java/Python source selection"
              className="modal-json"
              readOnly
              value={sourceSelectionReview.data}
            />
            <div className="modal-actions">
              <button
                onClick={() => {
                  sourceSelectionReview.resolve(false);
                  setSourceSelectionReview(null);
                }}
              >
                Cancel source analysis review
              </button>
              <button
                className="primary"
                onClick={() => {
                  sourceSelectionReview.resolve(true);
                  setSourceSelectionReview(null);
                }}
              >
                Analyze exactly reviewed selection
              </button>
            </div>
          </div>
        </div>
      )}
      {workspaceReview && (
        <dialog
          ref={reviewDialog}
          className="modal workspace-review-dialog"
          aria-labelledby="workspace-review-title"
          aria-describedby="workspace-review-description"
          onClose={() => workspaceReview.resolve(null)}
        >
          <h2 id="workspace-review-title">{workspaceReview.title}</h2>
          <p id="workspace-review-description">{workspaceReview.description}</p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const value = new FormData(event.currentTarget).get('review-value');
              workspaceReview.resolve(typeof value === 'string' ? value : '');
            }}
          >
            {workspaceReview.input !== undefined && (
              <label>
                {workspaceReview.inputLabel || 'Collection name'}
                <input name="review-value" defaultValue={workspaceReview.input} required />
              </label>
            )}
            <div className="modal-actions">
              <button type="button" onClick={() => reviewDialog.current?.close()}>
                Cancel
              </button>
              <button type="submit" className="primary">
                {workspaceReview.action}
              </button>
            </div>
          </form>
        </dialog>
      )}
      {collectionToDelete && (
        <dialog
          ref={collectionDeleteDialog}
          className="modal collection-delete-dialog"
          aria-labelledby="collection-delete-title"
          aria-describedby="collection-delete-description"
          onClose={() => setCollectionToDelete(null)}
        >
          <div className="modal-title">
            <h2 id="collection-delete-title">Delete collection?</h2>
          </div>
          <p id="collection-delete-description">
            Remove <strong>{collectionToDelete}</strong> and its {collectionDeleteCount}{' '}
            {collectionDeleteCount === 1 ? 'request' : 'requests'}, including any in subfolders.
            Select <strong>Save changes</strong> afterward to save the removal.
          </p>
          {collectionDeleteError && <p role="alert">{collectionDeleteError}</p>}
          <div className="modal-actions">
            <button type="button" onClick={() => collectionDeleteDialog.current?.close()}>
              Cancel
            </button>
            <button
              type="button"
              className="delete-collection-confirm"
              onClick={() => {
                try {
                  applyCollectionChange(collectionToDelete, 'delete');
                  collectionDeleteDialog.current?.close();
                } catch (e) {
                  setCollectionDeleteError(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              Delete collection
            </button>
          </div>
        </dialog>
      )}
      {folderOpReview && (
        <div className="modal-backdrop">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="folder-op-title">
            <div className="modal-title">
              <h2 id="folder-op-title">
                {folderOpReview.operation === 'rename'
                  ? 'Move saved folder values too?'
                  : 'Delete saved folder values too?'}
              </h2>
            </div>
            <p className="muted">
              Workspace saved. Saved folder values are separate records and may be private
              plaintext. Choose whether they follow the collection change; nothing is sent either
              way. Keeping them leaves ancestor values applying to future explicit sends.
            </p>
            <p>
              {folderOpReview.operation === 'rename' ? 'Move' : 'Delete'}{' '}
              {folderOpReview.affectedFolders} saved record
              {folderOpReview.affectedFolders === 1 ? '' : 's'} at {folderOpReview.source}
              {folderOpReview.operation === 'rename' ? ' to ' + folderOpReview.target : ''}. The
              workspace change is already saved.
            </p>
            <label>
              Exact resulting saved records
              <textarea
                readOnly
                style={{ width: '100%', minHeight: 140 }}
                aria-label="Collection folder values result review"
                value={JSON.stringify(folderOpReview.snapshot, null, 2)}
              />
            </label>
            <div className="modal-actions">
              <button onClick={() => resolveFolderOp(false)}>Keep saved values unchanged</button>
              <button className="primary" onClick={() => resolveFolderOp(true)}>
                Apply saved-value change
              </button>
            </div>
          </div>
        </div>
      )}
      {modal && modal !== 'new' && (
        <div className={`modal-backdrop ${modal === 'settings' ? 'settings-page-backdrop' : ''}`}>
          <div
            className={`modal ${modal === 'settings' ? 'settings-modal' : modal === 'importStart' ? 'import-start-modal' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="workspace-dialog-title"
            tabIndex={-1}
          >
            <div className="modal-title">
              <h2 id="workspace-dialog-title">
                {
                  {
                    export: 'Review export',
                    import: 'Review import',
                    importStart: 'Import into workspace',
                    legacy: 'Legacy import preview',
                    settings: 'Settings',
                    patch: 'Review assistant patch',
                    curl: 'Import cURL command',
                    projects: 'Local projects',
                    report: modalText.includes('passive-security-v')
                      ? 'Review passive security report'
                      : 'Review run report',
                    snippet: 'Review cURL snippet',
                    aiDraft: 'Review new HTTP request draft',
                  }[modal]
                }
              </h2>
              <button
                className="icon"
                title="Close dialog"
                onClick={() => {
                  setEncryptionPassword('');
                  setFolderMerge(null);
                  setModal(null);
                }}
              >
                <X size={18} />
              </button>
            </div>
            {modalFeedback && !(modal === 'settings' && modalFeedback === hotkeyNotice) && (
              <p role="status" className="modal-feedback">
                {modalFeedback}
              </p>
            )}
            {modal === 'importStart' ? (
              <>
                <ImportStart
                  onFiles={() => importInput.current?.click()}
                  onFolder={() => directoryInput.current?.click()}
                  onPaste={reviewPastedSource}
                >
                  <button
                    onClick={async () => {
                      const url = window.prompt(
                        'Collection source URL (HTTPS). Fetches once without credentials, cookies or redirects, then shows an import review.',
                      );
                      if (
                        !url ||
                        !window.confirm(
                          `Fetch this collection source for review? ${url} No imported requests or scripts will run.`,
                        )
                      )
                        return;
                      const generation = sessionGeneration.current;
                      try {
                        const result = await command<{ text: string }>('fetch_import', {
                          url,
                          approved: true,
                        });
                        if (generation !== sessionGeneration.current) {
                          setNotice(
                            'Project changed during download. Start import review again in the intended project.',
                          );
                          return;
                        }
                        const { batchSources, identifySource } = await import('./lib/import-batch');
                        if (generation !== sessionGeneration.current) {
                          setNotice(
                            'Project changed while import tools loaded. Start import review again.',
                          );
                          return;
                        }
                        const incoming = batchSources([
                          { name: 'remote.json', text: result.text },
                        ]).workspace;
                        setMergeImport(false);
                        setMergeReview('');
                        setMergeChanges('');
                        setModalText(JSON.stringify(incoming, null, 2));
                        setReviewedImportFormat(identifySource(result.text));
                        setFolderMerge(null);
                        setModal('import');
                      } catch (e) {
                        setNotice(String(e));
                      }
                    }}
                  >
                    Import from URL
                  </button>
                </ImportStart>
                <input
                  ref={directoryInput}
                  hidden
                  type="file"
                  multiple
                  {...{ webkitdirectory: '' }}
                  onChange={async (e) => {
                    const input = e.target;
                    const files = Array.from(input.files || []).filter((f) =>
                      /\.(json|ya?ml|bru|har)$/i.test(f.name),
                    );
                    if (files.length) await reviewFiles(files);
                    else setNotice('No supported collection files in this folder.');
                    input.value = '';
                  }}
                />
              </>
            ) : modal === 'projects' ? (
              <>
                <p className="muted">
                  Each project has separate collections, requests and environments on your machine.
                  No accounts or cloud service.
                </p>
                <div className="project-cards">
                  {projects.map((p) => (
                    <div key={p.id}>
                      <div>
                        <Folder size={20} />
                        <h3>{p.name}</h3>
                        <p>{p.description || 'Local API project'}</p>
                        <small>{p.id === projectId ? 'Currently open' : 'Stored locally'}</small>
                      </div>
                      <button onClick={() => switchProject(p.id)}>Open project</button>
                      {p.id !== 'default' && (
                        <button
                          onClick={async () => {
                            if (projectTransition.current) return;
                            const name = window.prompt('New project name', p.name);
                            if (name) {
                              try {
                                await command('rename_project', {
                                  id: p.id,
                                  name,
                                  description: p.description,
                                });
                                setProjects(await command<Project[]>('list_projects'));
                                if (p.id === projectId) {
                                  workspaceRevision.current += 1;
                                  setWorkspace((w) => ({ ...w, name }));
                                  setDirty(true);
                                }
                                setNotice('Project renamed.');
                              } catch (e) {
                                setNotice(String(e));
                              }
                            }
                          }}
                        >
                          Rename
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="new-project-form">
                  <h3>Create a project</h3>
                  <input
                    aria-label="New project name"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    placeholder="Project name"
                  />
                  <input
                    aria-label="Project description"
                    value={projectDescription}
                    onChange={(e) => setProjectDescription(e.target.value)}
                    placeholder="What are you building?"
                  />
                  <button
                    className="primary"
                    disabled={!projectName.trim()}
                    onClick={createProject}
                  >
                    <Plus size={14} />
                    Create local project
                  </button>
                </div>
              </>
            ) : modal === 'settings' ? (
              <>
                <div className="settings-page-layout">
                  <nav aria-label="Settings categories" className="settings-page-nav">
                    <button
                      className={settingsSection === 'Account' ? 'selected' : ''}
                      onClick={() => setSettingsSection('Account')}
                    >
                      Account
                    </button>
                    <button
                      className={settingsSection === 'Extensions' ? 'selected' : ''}
                      onClick={() => setSettingsSection('Extensions')}
                    >
                      Extensions
                    </button>
                    <button
                      className={settingsSection === 'Appearance' ? 'selected' : ''}
                      onClick={() => setSettingsSection('Appearance')}
                    >
                      Appearance
                    </button>
                    <button
                      className={settingsSection === 'General' ? 'selected' : ''}
                      onClick={() => setSettingsSection('General')}
                    >
                      General
                    </button>
                    <button
                      className={settingsSection === 'Privacy and storage' ? 'selected' : ''}
                      onClick={() => setSettingsSection('Privacy and storage')}
                    >
                      Privacy and storage
                    </button>
                    <button
                      className={settingsSection === 'Keyboard shortcuts' ? 'selected' : ''}
                      onClick={() => setSettingsSection('Keyboard shortcuts')}
                    >
                      Keyboard shortcuts
                    </button>
                    <button
                      className={settingsSection === 'Updates' ? 'selected' : ''}
                      onClick={() => setSettingsSection('Updates')}
                    >
                      Updates
                    </button>
                    <button
                      className={settingsSection === 'Data and snapshots' ? 'selected' : ''}
                      onClick={() => setSettingsSection('Data and snapshots')}
                    >
                      Data and snapshots
                    </button>
                  </nav>
                  <div className="settings-page-content">
                    <h3>{settingsSection}</h3>
                    {settingsSection === 'Account' && (
                      <>
                        <AccountPanel
                          workspace={workspace}
                          onSource={(root) => {
                            sourceRevision.current++;
                            setSourceRoot(root as NonNullable<typeof sourceRoot>);
                            setSourceTabs([]);
                            setSourceSelected('');
                            setSourceSnippet('');
                            setSourceAnalysis('');
                            setSourceDraft('');
                            setSourceTreeAnalysis('');
                            setShareSource(false);
                            setShareSourceTree(false);
                            setPanel('Explorer');
                            setModal(null);
                          }}
                        />
                      </>
                    )}
                    {settingsSection === 'Extensions' && (
                      <>
                        <ExtensionsEditor
                          value={workspace.extensions || []}
                          disabled={Object.keys(runIds).length > 0 || runnerActive.current}
                          onChange={(extensions) => change((w) => ({ ...w, extensions }))}
                        />
                        <WorkspacePacksEditor
                          value={workspace.extensionPacks || []}
                          disabled={Object.keys(runIds).length > 0 || runnerActive.current}
                          onChange={(extensionPacks) => change((w) => ({ ...w, extensionPacks }))}
                        />
                      </>
                    )}
                    {settingsSection === 'Appearance' && (
                      <>
                        <Suspense fallback={null}>
                          <AppearanceEditor
                            value={appearance}
                            onChange={(a) => {
                              try {
                                localStorage.setItem('intend-appearance', JSON.stringify(a));
                                setAppearance(a);
                              } catch {
                                throw Error('Device storage unavailable. Appearance not changed.');
                              }
                            }}
                          />
                        </Suspense>
                      </>
                    )}
                    {settingsSection === 'General' && (
                      <>
                        <div className="info-box">
                          <strong>Make yourself at home</strong>
                          <p>
                            Review local and connected features, start a request, import a
                            collection, or explore a separate sample project.
                          </p>
                          <button onClick={openGettingStarted}>Restart onboarding</button>
                        </div>
                        <label>
                          Workspace name
                          <input
                            value={workspace.name}
                            onChange={(e) => change((w) => ({ ...w, name: e.target.value }))}
                          />
                        </label>
                        {!native() && (
                          <label>
                            Development gateway token
                            <input
                              aria-label="Development token"
                              type="password"
                              placeholder="Development only, session-scoped"
                              onBlur={(e) => {
                                if (e.target.value) {
                                  sessionStorage.setItem('intend-dev-token', e.target.value);
                                  window.location.reload();
                                }
                              }}
                            />
                          </label>
                        )}
                      </>
                    )}
                    {settingsSection === 'Privacy and storage' && (
                      <>
                        <div className="info-box">
                          <strong>Your data stays local</strong>
                          <p>
                            Requests, notes and regular variables are saved on this device. One
                            previous workspace save is kept for recovery.
                          </p>
                          <p>
                            Passwords, tokens and variables marked as secret stay in the current
                            session by default. Request bodies can contain private data and are
                            saved with your workspace.
                          </p>
                          <p>
                            No analytics, automatic cloud sync or background model requests. Sharing
                            and optional AI calls require a separate review.
                          </p>
                        </div>
                        <div className="info-box">
                          <strong>Encrypted local secret snapshot</strong>
                          <p>
                            Save an encrypted local copy of this project's session credentials. Use
                            the password to unlock it after restarting. Response capture values are
                            not included. Your password is never saved; if you lose it, the copy
                            cannot be recovered.
                          </p>
                          <details>
                            <summary>Encryption details</summary>
                            <p>
                              AES-256-GCM with PBKDF2-SHA256, 600,000 iterations and a fresh salt
                              and nonce. This is a local file, not the OS keychain, shared storage
                              or a password recovery service.
                            </p>
                          </details>
                          <label>
                            Encryption password
                            <input
                              aria-label="Encryption password"
                              type="password"
                              autoComplete="off"
                              value={encryptionPassword}
                              onChange={(e) => setEncryptionPassword(e.target.value)}
                            />
                          </label>
                          <button
                            disabled={encryptionBusy || encryptionPassword.length < 12}
                            onClick={async () => {
                              setEncryptionBusy(true);
                              try {
                                for (const r of workspace.requests)
                                  await syncSecrets(
                                    r,
                                    workspace.environments.find(
                                      (e) =>
                                        e.id === (r.environmentId || workspace.selectedEnvironment),
                                    ) || environment,
                                  );
                                await secret('ai:provider', aiKey);
                                const answer = await command<{ message: string }>(
                                  'save_encrypted_secrets',
                                  { password: encryptionPassword },
                                );
                                setNotice(answer.message);
                                setEncryptionPassword('');
                              } catch (e) {
                                setNotice(String(e));
                              } finally {
                                setEncryptionBusy(false);
                              }
                            }}
                          >
                            Encrypt current session secrets
                          </button>
                          <button
                            disabled={encryptionBusy || encryptionPassword.length < 12}
                            onClick={async () => {
                              setEncryptionBusy(true);
                              try {
                                const answer = await command<{ message: string }>(
                                  'unlock_encrypted_secrets',
                                  { password: encryptionPassword },
                                );
                                setUnlockedSnapshot(true);
                                setNotice(answer.message);
                                setEncryptionPassword('');
                              } catch (e) {
                                setNotice(String(e));
                              } finally {
                                setEncryptionBusy(false);
                              }
                            }}
                          >
                            Unlock encrypted snapshot
                          </button>
                          {encryptionPassword.length < 12 && (
                            <p className="muted">
                              Enter a password of at least 12 characters to encrypt or unlock a
                              snapshot.
                            </p>
                          )}
                          {unlockedSnapshot && (
                            <p>
                              Encrypted snapshot unlocked for this session. Blank secret inputs use
                              the unlocked values; entering a new value replaces it. Changing
                              projects or restarting locks the snapshot. To clear a secret rather
                              than reuse it, change projects/restart and re-enter only the values
                              you want.
                            </p>
                          )}
                        </div>
                      </>
                    )}
                    {settingsSection === 'Keyboard shortcuts' && (
                      <>
                        <details className="info-box keyboard-settings">
                          <summary>Keyboard shortcuts</summary>
                          <p>
                            mod means Command on Mac or Control elsewhere. Use mod+alt+letter/digit,
                            mod+s, or blank to disable. Shortcuts never send requests. Disabled
                            while a review dialog is open.
                          </p>
                          {(['save', 'newRequest', 'findRequest'] as HotkeyAction[]).map(
                            (action) => (
                              <label key={action}>
                                {
                                  {
                                    save: 'Save workspace',
                                    newRequest: 'New request',
                                    findRequest: 'Find request',
                                  }[action]
                                }
                                <input
                                  aria-label={'Shortcut ' + action}
                                  defaultValue={hotkeys[action]}
                                  key={action + hotkeys[action]}
                                  onBlur={(e) => {
                                    try {
                                      const next = changeHotkey(hotkeys, action, e.target.value);
                                      saveHotkeys(next);
                                      setHotkeys(next);
                                      setNotice('Keyboard shortcut saved on this device.');
                                      setHotkeyNotice('Saved on this device.');
                                    } catch (error) {
                                      e.target.value = hotkeys[action];
                                      setNotice(String(error));
                                      setHotkeyNotice(String(error));
                                    }
                                  }}
                                />
                              </label>
                            ),
                          )}
                          <button
                            onClick={() => {
                              saveHotkeys(defaultHotkeys);
                              setHotkeys({ ...defaultHotkeys });
                              setHotkeyNotice('Default shortcuts restored.');
                            }}
                          >
                            Reset shortcuts
                          </button>
                          {hotkeyNotice && <p role="status">{hotkeyNotice}</p>}
                        </details>
                      </>
                    )}
                    {settingsSection === 'Updates' && (
                      <>
                        <div className="info-box">
                          <strong>Application updates</strong>
                          <p>{updateState.message}</p>
                          {updateState.notes && (
                            <pre className="update-notes">{updateState.notes}</pre>
                          )}
                          <button disabled={updateBusy} onClick={checkUpdate}>
                            {updateBusy ? 'Checking or installing...' : 'Check for updates'}
                          </button>
                          {updateState.available && (
                            <button
                              className="primary"
                              disabled={updateBusy}
                              onClick={installUpdate}
                            >
                              Install {updateState.version}
                            </button>
                          )}
                          <p>
                            Publisher signing setup and native upgrade acceptance are not completed
                            for this development build. There is no automatic unsigned download.
                          </p>
                        </div>
                      </>
                    )}
                    {settingsSection === 'Data and snapshots' && (
                      <>
                        <div className="info-box">
                          <strong>Directory / Git snapshot</strong>
                          <p>
                            Create a reviewed folder snapshot for your own Git or Dropbox workflow.
                            This is not automatic two-way sync. No commit, push or upload is
                            performed. Choose a new or empty absolute local folder. Original and
                            existing files are never overwritten. Read workspace reads
                            workspace.json only. Read request mirrors reconciles JSON request files
                            by exact ID, retains baseline requests whose mirrors are absent, and
                            uses JSON collection/name fields rather than disk paths. Both open
                            ordinary import review without applying. Renamed identities may add
                            copies; inspect optional exact-match merge. No automatic sync or
                            deletion.
                          </p>
                          <label>
                            Export directory
                            <input
                              aria-label="Export directory"
                              value={directoryPath}
                              onChange={(e) => {
                                setDirectoryPath(e.target.value);
                                setDirectoryReview(null);
                              }}
                              placeholder="Absolute path to a new folder"
                            />
                          </label>
                          <button
                            disabled={directoryBusy || !directoryPath.trim()}
                            onClick={async () => {
                              setDirectoryBusy(true);
                              const generation = sessionGeneration.current;
                              try {
                                const result = await command<{
                                  workspace: Workspace;
                                  changedSinceExport: boolean;
                                  note: string;
                                }>('read_directory_snapshot', { path: directoryPath });
                                if (
                                  generation !== sessionGeneration.current ||
                                  projectTransition.current
                                )
                                  return;
                                setModalText(JSON.stringify(result.workspace, null, 2));
                                setMergeImport(false);
                                setMergeReview('');
                                setFolderMerge(null);
                                setModal('import');
                                setNotice(
                                  (result.changedSinceExport
                                    ? 'Workspace snapshot differs from original export marker. '
                                    : '') + result.note,
                                );
                              } catch (error) {
                                setNotice(String(error));
                              } finally {
                                setDirectoryBusy(false);
                              }
                            }}
                          >
                            Read directory workspace into import review
                          </button>
                          <button
                            disabled={directoryBusy || !directoryPath.trim()}
                            onClick={async () => {
                              setDirectoryBusy(true);
                              const generation = sessionGeneration.current;
                              try {
                                const result = await command<{
                                  workspace: Workspace;
                                  files: number;
                                  changed: number;
                                  added: number;
                                  retainedWithoutMirror: number;
                                  note: string;
                                }>('read_request_mirrors', { path: directoryPath });
                                if (
                                  generation !== sessionGeneration.current ||
                                  projectTransition.current
                                )
                                  return;
                                setModalText(JSON.stringify(result.workspace, null, 2));
                                setMergeImport(false);
                                setMergeReview('');
                                setMergeChanges('');
                                setFolderMerge(null);
                                setDirectoryReview(null);
                                setModal('import');
                                setNotice(
                                  `${result.files} mirror files: ${result.changed} changed, ${result.added} added, ${result.retainedWithoutMirror} baseline requests retained without mirrors. ` +
                                    result.note,
                                );
                              } catch (error) {
                                setNotice(String(error));
                              } finally {
                                setDirectoryBusy(false);
                              }
                            }}
                          >
                            Read request mirrors into import review
                          </button>
                          <button
                            disabled={directoryBusy || !directoryPath.trim()}
                            onClick={async () => {
                              setDirectoryBusy(true);
                              try {
                                setDirectoryReview(
                                  await command('preview_directory', {
                                    path: directoryPath,
                                    workspace,
                                  }),
                                );
                              } catch (e) {
                                setDirectoryReview(null);
                                setNotice(String(e));
                              } finally {
                                setDirectoryBusy(false);
                              }
                            }}
                          >
                            Review directory export
                          </button>
                          {!directoryPath.trim() && (
                            <p className="muted">
                              Enter an absolute folder path to review an import or export.
                            </p>
                          )}
                          {directoryReview && (
                            <>
                              <p>
                                {directoryReview.requests} requests to {directoryReview.path}
                              </p>
                              <p>{directoryReview.privacy}</p>
                              <button
                                className="primary"
                                disabled={directoryBusy}
                                onClick={async () => {
                                  setDirectoryBusy(true);
                                  try {
                                    const answer = await command<{ message: string }>(
                                      'export_directory',
                                      {
                                        path: directoryReview.path,
                                        revision: directoryReview.revision,
                                        workspace,
                                      },
                                    );
                                    setNotice(answer.message);
                                    setDirectoryReview(null);
                                  } catch (e) {
                                    setNotice(String(e));
                                  } finally {
                                    setDirectoryBusy(false);
                                  }
                                }}
                              >
                                Create reviewed snapshot
                              </button>
                            </>
                          )}
                        </div>
                        <button
                          onClick={() => {
                            setModal(null);
                            previewLegacy();
                          }}
                        >
                          Preview legacy data import
                        </button>
                      </>
                    )}
                    <footer className="settings-page-footer">
                      <button
                        className="primary"
                        onClick={async () => {
                          await save();
                          setModal(null);
                        }}
                      >
                        Save settings
                      </button>
                    </footer>
                  </div>
                </div>
              </>
            ) : (
              <>
                <p className="muted">
                  {modal === 'snippet'
                    ? 'Snippet is text only, never executed. Bodies, GraphQL variables, URL queries and named secrets are omitted or replaced. Paths and ordinary headers can still be private. Resolve placeholders and inspect before running outside INTEND.'
                    : modal === 'report'
                      ? modalText.includes('passive-security-v')
                        ? 'Passive heuristic report. No network scans. Review IDs and findings before downloading. No URL/header/body values are included.'
                        : 'Report includes request names, status, elapsed time, byte counts, assertion totals and optional saved-contract outcomes. Names may be private. No URLs, headers, bodies or captured values are included. Review before downloading.'
                      : modal === 'export'
                        ? 'Bodies, notes, GraphQL variables and URL queries are omitted by default. Named secrets are blanked. Paths, ordinary headers and parameter values can still be private. Inspect before downloading or sharing.'
                        : modal === 'curl'
                          ? 'Paste a cURL command to open a local request draft. Unsupported flags appear as errors.'
                          : modal === 'import'
                            ? 'Review the requests and variables below. Import adds them to the editor as local changes. Save the workspace to keep them.'
                            : modal === 'legacy'
                              ? 'Original files remain untouched. Verify request bodies, URLs and environment settings before importing. Old plaintext credentials are not migrated.'
                              : modal === 'aiDraft'
                                ? 'Review this new request. Adding leaves the original unchanged and does not send or save.'
                                : 'This edits the current request only. Review the full diff below. Applying does not send or save the request.'}
                </p>
                {(modal === 'import' || modal === 'curl') && reviewedImportFormat && (
                  <div className="import-detected" role="status">
                    <span>Detected source</span><ImportMark format={reviewedImportFormat} />
                  </div>
                )}
                {modal === 'curl' && reviewedCurl?.source === modalText && (
                  <div className="curl-review-target">
                    <RequestMark request={reviewedCurl.request} />
                    <code>{reviewedCurl.request.url}</code>
                  </div>
                )}
                {importSummary && (
                  <dl className="import-summary">
                    <div><dt>Requests</dt><dd>{importSummary.requests}</dd></div>
                    <div><dt>Collection paths</dt><dd>{importSummary.collections}</dd></div>
                    <div><dt>Environments</dt><dd>{importSummary.environments}</dd></div>
                  </dl>
                )}
                {importSummary && importSummary.requestNames.length > 0 && (
                  <div className="import-request-preview">
                    <strong>Requests to import</strong>
                    <ul>{importSummary.requestNames.map((name, index) => <li key={index}>{name}</li>)}</ul>
                    {importSummary.requests > importSummary.requestNames.length && (
                      <small>{importSummary.requests - importSummary.requestNames.length} more in this import</small>
                    )}
                  </div>
                )}
                {modal === 'import' && (
                  <details className="import-review-notes">
                    <summary>Import compatibility and data handling</summary>
                    <p>
                      Supported sources include INTEND, Postman v2, Insomnia HTTP, OpenAPI and
                      Swagger, Bruno data, and HAR 1.2 requests. HAR responses, cookies, and
                      browser state are omitted. Named secrets are blanked. Review other values,
                      which can still be private.
                    </p>
                    <p>
                      Unsupported auth and file modes require manual migration. Imported scripts
                      and external references stay inactive. Exact-match merge updates only the
                      records you review.
                    </p>
                  </details>
                )}
                {modal === 'import' && (
                  <div className="import-merge">
                    <label>
                      <input
                        type="checkbox"
                        checked={mergeImport}
                        onChange={(e) => {
                          setMergeImport(e.target.checked);
                          setMergeReview('');
                        }}
                      />
                      Merge re-import by exact folder, request name and protocol (no deletes)
                    </label>
                    {mergeImport && (
                      <>
                        <p>
                          Matching requests keep their IDs. Review all changed fields below;
                          incoming values start selected. Uncheck fields to retain existing values.
                          Duplicate identities reject. No deletes, sends or automatic save.
                        </p>
                        <button
                          onClick={async () => {
                            try {
                              const { parseSource } = await import('./lib/import-batch');
                              const { fieldReview } =
                                await import('./components/ImportFieldReview');
                              const raw = parseSource(modalText, 'review.json'),
                                incoming = {
                                  ...raw,
                                  requests: raw.requests.map((r) => ({
                                    ...r,
                                    environmentId: r.environmentId || raw.selectedEnvironment,
                                  })),
                                };
                              const audit = fieldReview(workspace, incoming, activeRequestIds());
                              setFieldRows(audit.rows);
                              const choices: Record<string, string[]> = {};
                              for (const c of audit.plan.changes)
                                if (c.kind === 'replace') choices[c.id] = c.fields;
                              setFieldChoices(choices);
                              fieldReviewAnchor.current = JSON.stringify({
                                workspace,
                                source: modalText,
                              });
                              setMergeReview(
                                JSON.stringify({ workspace, source: modalText, choices }),
                              );
                              setMergeChanges(
                                audit.plan.changes
                                  .map((x) => `${x.kind.toUpperCase()} ${x.collection}/${x.name}`)
                                  .join('\n'),
                              );
                            } catch (e) {
                              setMergeReview('');
                              setFieldRows([]);
                              setNotice(String(e));
                            }
                          }}
                        >
                          Review exact merge changes
                        </button>
                        {fieldRows.length > 0 &&
                          fieldReviewAnchor.current ===
                            JSON.stringify({ workspace, source: modalText }) && (
                            <Suspense fallback={null}>
                              <ImportFieldReview
                                rows={fieldRows}
                                choices={fieldChoices}
                                onChange={(choices) => {
                                  setFieldChoices(choices);
                                  setMergeReview(
                                    JSON.stringify({ workspace, source: modalText, choices }),
                                  );
                                }}
                              />
                            </Suspense>
                          )}
                        {mergeChanges && <pre className="merge-changes">{mergeChanges}</pre>}
                        <p>
                          {mergeReview
                            ? 'Merge reviewed. Any source or workspace change requires review again.'
                            : 'Merge not reviewed yet.'}
                        </p>
                      </>
                    )}
                  </div>
                )}
                {modal === 'import' && folderImportCount > 0 && (
                  <div className="import-merge">
                    <p>
                      This file carries {folderImportCount} saved folder value record
                      {folderImportCount === 1 ? '' : 's'}. They are plaintext and may be private.
                      Folder records save immediately on import, unlike requests, which stay in the
                      editor until you save. Existing folder records absent from this file are kept;
                      identical records stay unchanged.
                    </p>
                    <button onClick={reviewFolderMerge}>Review folder values merge</button>
                    {folderMerge && folderMerge.anchor === modalText ? (
                      <p>
                        {folderMerge.added} to add, {folderMerge.replaced} to replace,{' '}
                        {folderMerge.unchanged} unchanged across {folderMerge.existingFolders}{' '}
                        existing records. Import applies this exact merge; source edits require
                        review again.
                      </p>
                    ) : (
                      <p>Folder values merge not reviewed yet.</p>
                    )}
                  </div>
                )}
                {modal === 'import' && folderImportCount < 0 && (
                  <p className="modal-feedback">
                    The folderValues in this file are invalid. Fix them before importing; nothing is
                    applied.
                  </p>
                )}
                {modal === 'export' && (
                  <label className="export-folder-values">
                    <input
                      type="checkbox"
                      checked={includeFolderValues}
                      onChange={async (e) => {
                        const on = e.target.checked;
                        try {
                          if (on) {
                            const snap = await command<{ records: FolderValues }>(
                              'export_folder_snapshot',
                            );
                            setModalText((text) => withFolderValues(text, snap.records));
                            setNotice(
                              'Saved folder values added to the export review. Plaintext values may be private; inspect before downloading.',
                            );
                          } else setModalText((text) => withFolderValues(text, undefined));
                          setIncludeFolderValues(on);
                        } catch (error) {
                          setNotice(String(error));
                        }
                      }}
                    />
                    Include saved folder values (plaintext, may be private)
                  </label>
                )}
                {modal === 'export' && (
                  <ExportSafety
                    text={modalText}
                    onChange={setModalText}
                    onApprove={setExportSafetyApproval}
                  />
                )}
                {modal === 'aiDraft' && (
                  <p>
                    New HTTP request in the current collection/environment. No
                    auth,headers,params,uploads,cookies,proxy,certificates or tests copied. Original
                    unchanged. Nothing sent or saved. Review endpoint/body for private data.
                  </p>
                )}
                {modal === 'patch' && agent?.proposal?.assertions && (
                  <p>
                    Applying REPLACES all existing assertions. Review current and proposed lists in
                    full. Expected values and property names may be private. No test was executed or
                    validated against the API.
                  </p>
                )}
                {modal === 'patch' && request && (
                  <div className="patch-before">
                    <span className="eyebrow">CURRENT VALUES</span>
                    <pre>
                      {JSON.stringify(
                        Object.fromEntries(
                          Object.keys(agent?.proposal || {}).map((k) => [
                            k,
                            request[k as keyof ApiRequest],
                          ]),
                        ),
                        null,
                        2,
                      )}
                    </pre>
                  </div>
                )}
                <textarea
                  aria-label={modal === 'curl' ? 'cURL command' : 'Review JSON'}
                  placeholder={modal === 'curl' ? 'curl https://example.com' : undefined}
                  className="modal-json"
                  readOnly={modal === 'snippet'}
                  spellCheck={false}
                  value={modalText}
                  onChange={(e) => {
                    setModalText(e.target.value);
                    setMergeReview('');
                    setMergeChanges('');
                  }}
                />
                <div className="modal-actions">
                  <button
                    onClick={() => {
                      setFolderMerge(null);
                      setModal(null);
                    }}
                  >
                    Cancel
                  </button>
                  {modal === 'report' && !modalText.includes('passive-security-v') && (
                    <button
                      onClick={() => {
                        try {
                          const report = JSON.parse(modalText);
                          downloadLocal(runnerHtml(report), 'intend-run-report.html', 'text/html');
                          setModal(null);
                        } catch (e) {
                          setNotice(String(e));
                        }
                      }}
                    >
                      Download reviewed HTML report
                    </button>
                  )}
                  {modal === 'aiDraft' ? (
                    <button
                      className="primary"
                      onClick={() => {
                        try {
                          if (
                            !agent?.draft ||
                            agent.requestId !== selected ||
                            JSON.stringify({ request, environment }) !== agentFingerprint.current
                          )
                            throw Error('Source context changed. Generate again.');
                          const d = reviewedAssistantDraft(JSON.parse(modalText)),
                            r = {
                              ...blankRequest(request?.collection),
                              ...d,
                              environmentId: request?.environmentId,
                            };
                          change((w) => ({ ...w, requests: [...w.requests, r] }));
                          select(r.id);
                          setModal(null);
                          setNotice(
                            'Reviewed draft added to editor only. Save separately. Nothing sent.',
                          );
                        } catch (e) {
                          setNotice(String(e));
                        }
                      }}
                    >
                      Add reviewed draft to editor
                    </button>
                  ) : modal === 'snippet' ? (
                    <button
                      className="primary"
                      onClick={() => {
                        downloadLocal(modalText, 'intend-request.sh', 'text/plain');
                        setModal(null);
                      }}
                    >
                      Download reviewed snippet
                    </button>
                  ) : modal === 'report' ? (
                    <button
                      className="primary"
                      onClick={() => {
                        try {
                          JSON.parse(modalText);
                          downloadLocal(modalText, 'intend-run-report.json', 'application/json');
                          setModal(null);
                        } catch (e) {
                          setNotice(String(e));
                        }
                      }}
                    >
                      Download reviewed report
                    </button>
                  ) : modal === 'curl' ? (
                    <button
                      className="primary"
                      disabled={!modalText.trim()}
                      onClick={async () => {
                        try {
                          const { fromCurl } = await import('./lib/importers');
                          const r = reviewedCurl?.source === modalText ? reviewedCurl.request : fromCurl(modalText);
                          focusRequestUrl.current = true;
                          change((w) => ({ ...w, requests: [...w.requests, r] }));
                          select(r.id);
                          setModal(null);
                          setNotice('cURL parsed into editor. No shell or request executed.');
                        } catch (e) {
                          setNotice(String(e));
                        }
                      }}
                    >
                      Import into editor
                    </button>
                  ) : modal === 'export' ? (
                    <button
                      className="primary"
                      disabled={exportSafetyApproval !== modalText}
                      onClick={download}
                    >
                      Download reviewed file
                    </button>
                  ) : modal === 'import' ? (
                    <button
                      className="primary"
                      disabled={
                        (mergeImport && !mergeReview) ||
                        (folderImportCount > 0 &&
                          !(folderMerge && folderMerge.anchor === modalText))
                      }
                      onClick={importWorkspace}
                    >
                      Import reviewed workspace
                    </button>
                  ) : modal === 'legacy' ? (
                    <button
                      className="primary"
                      onClick={() => {
                        try {
                          const data = JSON.parse(modalText);
                          if (!Array.isArray(data.requests)) throw Error('Invalid preview');
                          const incoming = parseWorkspace(
                            JSON.stringify({
                              ...emptyWorkspace,
                              requests: data.requests,
                              environments: data.environments?.length
                                ? data.environments
                                : emptyWorkspace.environments,
                            }),
                          );
                          if (
                            incoming.environments.some((env) =>
                              workspace.environments.some((x) => x.id === env.id),
                            )
                          )
                            throw Error(
                              'Legacy preview IDs already imported. Close this preview and generate a new one.',
                            );
                          change((w) => ({
                            ...w,
                            requests: [...w.requests, ...incoming.requests],
                            environments: [...w.environments, ...incoming.environments],
                          }));
                          setModal(null);
                          setNotice(
                            'Legacy copies added. Originals untouched. Save the workspace when reviewed.',
                          );
                        } catch (e) {
                          setNotice(String(e));
                        }
                      }}
                    >
                      Import legacy copies
                    </button>
                  ) : (
                    <button className="primary" onClick={applyPatch}>
                      Apply reviewed patch to editor
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
function PairEditor({
  rows,
  onChange,
  secretMode = false,
}: {
  rows: Pair[];
  onChange: (rows: Pair[]) => void;
  secretMode?: boolean;
}) {
  const table = useRef<HTMLDivElement>(null);
  const nextFocus = useRef<number | null>(null);
  useEffect(() => {
    if (nextFocus.current === null) return;
    const keys = table.current?.querySelectorAll<HTMLInputElement>('input[aria-label="Key"]');
    (keys?.[nextFocus.current] ?? table.current?.querySelector<HTMLButtonElement>('.add-row'))?.focus();
    nextFocus.current = null;
  }, [rows.length]);
  return (
    <div ref={table} className={secretMode ? 'pair-table pair-table-secrets' : 'pair-table'}>
      {rows.length > 0 && (
        <div className="pair-header" aria-hidden="true">
          <span />
          <span>Key</span>
          <span>Value</span>
          {secretMode && <span>Secret</span>}
          <span />
        </div>
      )}
      {rows.map((p, i) => (
        <div className="pair-row" key={i}>
          <input
            aria-label="Enabled"
            type="checkbox"
            checked={p.enabled}
            onChange={(e) =>
              onChange(rows.map((x, j) => (j === i ? { ...x, enabled: e.target.checked } : x)))
            }
          />
          <input
            aria-label="Key"
            value={p.key}
            onChange={(e) =>
              onChange(
                rows.map((x, j) =>
                  j === i
                    ? { ...x, key: e.target.value, secret: x.secret || sensitive(e.target.value) }
                    : x,
                ),
              )
            }
            placeholder="Key"
            list="intend-common-header-names"
          />
          <VariableField
            label="Value"
            type={p.secret ? 'password' : 'text'}
            value={p.value}
            onValue={(value) =>
              onChange(rows.map((x, j) => (j === i ? { ...x, value } : x)))
            }
            placeholder={p.secret ? 'Session secret' : 'Value or {{VARIABLE}}'}
          />
          {secretMode && (
            <input
              aria-label="Secret value"
              type="checkbox"
              checked={p.secret}
              onChange={(e) =>
                onChange(
                  rows.map((x, j) =>
                    j === i ? { ...x, secret: e.target.checked || sensitive(x.key) } : x,
                  ),
                )
              }
            />
          )}
          <button
            className="icon"
            title="Remove row"
            onClick={() => {
              nextFocus.current = Math.min(i, rows.length - 2);
              onChange(rows.filter((_, j) => j !== i));
            }}
          >
            <X size={12} />
          </button>
        </div>
      ))}
      <button className="text-button add-row" onClick={() => {
        nextFocus.current = rows.length;
        onChange([...rows, pair()]);
      }}>
        <Plus size={13} />
        Add row
      </button>
    </div>
  );
}
function pretty(text: string) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
