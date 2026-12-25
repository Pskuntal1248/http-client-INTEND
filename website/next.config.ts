import nextra from 'nextra';

const withNextra = nextra({
  contentDirBasePath: '/docs',
});

export default withNextra({
  outputFileTracingRoot: process.cwd(),
  experimental: { cpus: 1, webpackBuildWorker: true },
  async redirects() {
    return [
      {
        source: '/docs/installation',
        destination: '/docs/getting-started/download',
        permanent: true,
      },
      {
        source: '/docs/features/zero-config-headers',
        destination: '/docs/api-client/sending-requests',
        permanent: true,
      },
      {
        source: '/docs/features/idempotency',
        destination: '/docs/deep-dive/idempotency',
        permanent: true,
      },
      {
        source: '/docs/features/response-chaining',
        destination: '/docs/api-client/chaining-responses',
        permanent: true,
      },
      {
        source: '/docs/features/template-variables',
        destination: '/docs/api-client/variables-environments',
        permanent: true,
      },
      {
        source: '/docs/features/environments',
        destination: '/docs/api-client/variables-environments',
        permanent: true,
      },
      {
        source: '/docs/features/file-uploads',
        destination: '/docs/api-client/sending-requests',
        permanent: true,
      },
      {
        source: '/docs/features/streaming',
        destination: '/docs/api-client/sending-requests',
        permanent: true,
      },
      {
        source: '/docs/features/request-history',
        destination: '/docs/api-client/organizing-apis',
        permanent: true,
      },
      {
        source: '/docs/api-reference/architecture',
        destination: '/docs/deep-dive/architecture',
        permanent: true,
      },
      {
        source: '/docs/api-reference',
        destination: '/docs/deep-dive/architecture',
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: '/_pagefind/:path*',
        destination: '/_next/static/chunks/_pagefind/:path*',
      },
    ];
  },
});
