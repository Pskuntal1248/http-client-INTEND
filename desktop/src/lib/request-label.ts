import type { ApiRequest } from '../types';

const protocolLabels = {
  graphql: 'GQL',
  websocket: 'WS',
  sse: 'SSE',
  socketio: 'SIO',
  mqtt: 'MQTT',
  grpc: 'RPC',
  ai: 'AI',
};

export function requestTabLabel(request: Pick<ApiRequest, 'protocol' | 'method'>): string {
  return request.protocol === 'http' ? request.method : protocolLabels[request.protocol];
}
