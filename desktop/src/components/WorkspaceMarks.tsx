import {
  Activity,
  Braces,
  Cable,
  CloudDownload,
  Code2,
  FileCode2,
  FileText,
  GitBranch,
  Globe,
  History,
  Image,
  MessageSquare,
  Radio,
  Sparkles,
} from 'lucide-react';
import type { ApiRequest } from '../types';
import type { ResponseView } from '../lib/response-view';
import { requestTabLabel } from '../lib/request-label';

const marks = {
  http: Globe,
  graphql: GitBranch,
  grpc: Cable,
  ai: Sparkles,
  websocket: MessageSquare,
  sse: Activity,
  socketio: Cable,
  mqtt: Radio,
};

// Simple Icons (CC0). Render the original silhouettes in the workspace palette.
const brandMarks: Partial<Record<ApiRequest['protocol'], string>> = {
  graphql: new URL('../assets/graphql.svg', import.meta.url).href,
  socketio: new URL('../assets/socketdotio.svg', import.meta.url).href,
  mqtt: new URL('../assets/mqtt.svg', import.meta.url).href,
};

export function ProtocolMark({ protocol }: { protocol: ApiRequest['protocol'] }) {
  const brand = brandMarks[protocol];
  if (brand) return <i className="protocol-symbol" data-protocol={protocol} aria-hidden="true" style={{ maskImage: 'url("' + brand + '")' }} />;
  const Icon = marks[protocol];
  return (
    <Icon size={13} aria-hidden="true" data-protocol={protocol === 'http' ? undefined : protocol} />
  );
}

export function RequestMark({ request }: { request: Pick<ApiRequest, 'protocol' | 'method'> }) {
  return (
    <span
      className="method-text request-mark"
      data-method={request.protocol === 'http' ? request.method : undefined}
      data-protocol={request.protocol === 'http' ? undefined : request.protocol}
    >
      {request.protocol !== 'http' && <ProtocolMark protocol={request.protocol} />}
      {requestTabLabel(request)}
    </span>
  );
}

// Format marks sourced from Simple Icons. Their brand identities belong to their respective owners.
const postman = new URL('../assets/importers/postman.svg', import.meta.url).href;
const insomnia = new URL('../assets/importers/insomnia.svg', import.meta.url).href;
const openapi = new URL('../assets/importers/openapiinitiative.svg', import.meta.url).href;
const curl = new URL('../assets/importers/curl.svg', import.meta.url).href;

export const importFormats = {
  postman: { name: 'Postman', mark: postman },
  insomnia: { name: 'Insomnia', mark: insomnia },
  openapi: { name: 'OpenAPI / Swagger', mark: openapi },
  curl: { name: 'cURL', mark: curl },
  har: { name: 'HAR', mark: '' },
  bruno: { name: 'Bruno', mark: '' },
  intend: { name: 'INTEND', mark: '' },
  zip: { name: 'ZIP archive', mark: '' },
  batch: { name: 'File batch', mark: '' },
};

export type ImportFormat = keyof typeof importFormats;

export function ImportMark({ format }: { format: ImportFormat }) {
  const { name, mark } = importFormats[format];
  return (
    <span className="import-mark" data-format={format}>
      {mark ? (
        <span
          className="import-mark-icon"
          aria-hidden="true"
          style={{ maskImage: `url("${mark}")` }}
        />
      ) : (
        <CloudDownload size={14} aria-hidden="true" />
      )}
      <span>{name}</span>
    </span>
  );
}

export const responseViews = {
  json: { name: 'Pretty JSON', icon: Braces },
  html: { name: 'HTML source', icon: Code2 },
  image: { name: 'Image preview', icon: Image },
  sse: { name: 'Event stream', icon: Activity },
  stream: { name: 'Messages', icon: History },
  text: { name: 'Formatted text', icon: FileText },
  raw: { name: 'Raw', icon: FileCode2 },
};

export function ResponseMark({ view }: { view: ResponseView }) {
  const { name, icon: Icon } = responseViews[view];
  return (
    <span className="response-mark">
      <Icon size={14} aria-hidden="true" />
      {name}
    </span>
  );
}
