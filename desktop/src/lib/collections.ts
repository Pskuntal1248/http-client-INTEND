import { ApiRequest } from '../types';
export type CollectionNode = {
  path: string;
  name: string;
  children: CollectionNode[];
  requests: ApiRequest[];
};
export function normalizeCollection(path: string): string {
  const parts = path.split('/').map((x) => x.trim());
  if (parts.length > 12 || parts.some((x) => !x || x === '.' || x === '..' || x.length > 100))
    throw Error('Use up to 12 folder names separated by /, without empty, . or .. names.');
  return parts.join('/');
}
export function collectionContains(path: string, collection: string): boolean {
  return collection === path || collection.startsWith(path + '/');
}
export function collectionTree(requests: ApiRequest[]): CollectionNode[] {
  const roots: CollectionNode[] = [],
    map = new Map<string, CollectionNode>();
  for (const request of requests) {
    const original = request.collection.split('/').filter(Boolean);
    const parts =
      original.length > 12 ? [...original.slice(0, 11), original.slice(11).join(' / ')] : original;
    if (!parts.length) parts.push('Unfiled');
    let children = roots,
      path = '';
    for (const name of parts) {
      path = path ? path + '/' + name : name;
      let node = map.get(path);
      if (!node) {
        node = { path, name, children: [], requests: [] };
        map.set(path, node);
        children.push(node);
      }
      children = node.children;
    }
    map.get(path)!.requests.push(request);
  }
  return roots;
}
