import type { MetadataRoute } from 'next';
export default function sitemap(): MetadataRoute.Sitemap {
  const base = 'https://intend-1.vercel.app';
  return [
    '/',
    '/download',
    '/docs',
    '/docs/troubleshooting',
    '/docs/changelog',
    '/docs/deep-dive/auth-resolution',
    '/docs/deep-dive/idempotency',
    '/docs/deep-dive/architecture',
    '/docs/quick-start',
    '/docs/quick-start/workspace',
    '/docs/quick-start/desktop-app-setup',
    '/docs/getting-started/download',
    '/docs/api-client/organizing-apis',
    '/docs/api-client/getting-started',
    '/docs/api-client/chaining-responses',
    '/docs/api-client/variables-environments',
    '/docs/api-client/sending-requests',
    '/docs/api-client/overview',
  ].map((path) => ({
    url: base + (path === '/' ? '' : path),
    changeFrequency: 'monthly' as const,
    priority: path === '/' ? 1 : 0.7,
  }));
}
