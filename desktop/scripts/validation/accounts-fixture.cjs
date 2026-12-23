// Controlled identity fixture only. No real Google/GitHub accounts.
const http = require('http'),
  crypto = require('crypto'),
  fs = require('fs'),
  { spawn } = require('child_process'),
  path = require('path');
const base = 'http://127.0.0.1:4331',
  codes = new Map(),
  { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
let traffic = [],
  blobReads = 0,
  tokenGrants = 0;
const source = Buffer.from(
    "from fastapi import FastAPI\napp=FastAPI()\n@app.get('/private-fixture')\ndef fixture(): return {}\n",
  ),
  blob = crypto
    .createHash('sha1')
    .update(Buffer.from('blob ' + source.length + '\0'))
    .update(source)
    .digest('hex'),
  commit = 'a'.repeat(40),
  tree = 'b'.repeat(40);
function appAuth(req) {
  const jwt = req.headers.authorization?.slice(7).split('.');
  if (
    !jwt ||
    jwt.length !== 3 ||
    !crypto.verify(
      'RSA-SHA256',
      Buffer.from(jwt[0] + '.' + jwt[1]),
      publicKey,
      Buffer.from(jwt[2], 'base64url'),
    )
  )
    throw Error('App signature');
}
const provider = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, base);
    const json = (x) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(x));
    };
    if (url.pathname === '/authorize') {
      const code = crypto.randomBytes(16).toString('hex');
      codes.set(code, Object.fromEntries(url.searchParams));
      res.writeHead(302, {
        Location:
          url.searchParams.get('redirect_uri') +
          '?code=' +
          code +
          '&state=' +
          url.searchParams.get('state'),
      });
      res.end();
    } else if (url.pathname === '/token') {
      let body = '';
      for await (const b of req) body += b;
      const form = new URLSearchParams(body),
        a = codes.get(form.get('code'));
      codes.delete(form.get('code'));
      if (
        !a ||
        crypto.createHash('sha256').update(form.get('code_verifier')).digest('base64url') !==
          a.code_challenge
      )
        throw Error('PKCE mismatch');
      traffic.push({ scope: a.scope, redirect: a.redirect_uri });
      const h = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'fixture' })).toString('base64url'),
        now = Math.floor(Date.now() / 1000),
        c = Buffer.from(
          JSON.stringify({
            iss: base,
            aud: 'fixture',
            sub: a.fixture_user || 'fixture-stable',
            name: 'Fixture Google',
            nonce: a.nonce,
            iat: now,
            exp: now + 60,
          }),
        ).toString('base64url'),
        signed = h + '.' + c;
      json({
        access_token: 'fixture-not-real',
        scope: 'read:user',
        id_token:
          signed +
          '.' +
          crypto.sign('RSA-SHA256', Buffer.from(signed), privateKey).toString('base64url'),
      });
    } else if (url.pathname === '/keys')
      json({
        keys: [
          { ...publicKey.export({ format: 'jwk' }), kid: 'fixture', use: 'sig', alg: 'RS256' },
        ],
      });
    else if (url.pathname === '/identity') {
      if (req.headers.authorization !== 'Bearer fixture-not-real') throw Error('Token missing');
      json({ id: 42, login: 'Fixture GitHub' });
    } else if (url.pathname === '/traffic') json({ traffic, blobReads, tokenGrants });
    else if (url.pathname === '/repos/fixture/repo/installation') {
      appAuth(req);
      json({ id: 7, account: { type: 'User', id: 42 } });
    } else if (url.pathname === '/app/installations/7/access_tokens') {
      appAuth(req);
      let body = '';
      for await (const b of req) body += b;
      const v = JSON.parse(body);
      if (
        v.repositories.length !== 1 ||
        v.repositories[0] !== 'repo' ||
        v.permissions.contents !== 'read' ||
        v.permissions.metadata !== 'read' ||
        Object.keys(v.permissions).length !== 2
      )
        throw Error('Broader repo grant');
      tokenGrants++;
      res.statusCode = 201;
      json({
        token: 'fixture-installation',
        permissions: v.permissions,
        repositories: [{ full_name: 'fixture/repo' }],
        expires_at: new Date(Date.now() + 3500000).toISOString(),
      });
    } else if (url.pathname.startsWith('/repos/fixture/repo')) {
      if (req.method !== 'GET' || req.headers.authorization !== 'Bearer fixture-installation')
        throw Error('Repo token/method');
      if (url.pathname.endsWith('/commits/main'))
        json({ sha: commit, commit: { tree: { sha: tree } } });
      else if (url.pathname.includes('/git/trees/'))
        json({
          truncated: false,
          tree: [
            { type: 'blob', mode: '100644', path: 'fixture.py', sha: blob, size: source.length },
            { type: 'blob', mode: '100644', path: 'README.md', sha: 'd'.repeat(40), size: 20 },
          ],
        });
      else if (url.pathname.includes('/git/blobs/')) {
        blobReads++;
        json({
          sha: blob,
          size: source.length,
          encoding: 'base64',
          content: source.toString('base64'),
        });
      } else json({ default_branch: 'main' });
    } else {
      res.statusCode = 404;
      res.end();
    }
  } catch (e) {
    res.statusCode = 400;
    res.end('Fixture refused');
  }
});
const config = path.join(process.env.INTEND_TEST_OUTPUT, 'accounts-config.json');
const keyPath = path.join(process.env.INTEND_TEST_OUTPUT, 'fixture-app-key.pem');
fs.writeFileSync(keyPath, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 });
fs.writeFileSync(
  config,
  JSON.stringify({
    teamDirectory: path.join(process.env.INTEND_TEST_OUTPUT, 'team-store'),
    githubApp: { api: base, appId: '123', privateKeyPath: keyPath },
    providers: ['google', 'github'].map((id) => ({
      id,
      clientId: 'fixture',
      authorize: base + '/authorize',
      token: base + '/token',
      identity: base + '/identity',
      issuer: base,
      jwks: base + '/keys',
    })),
  }),
);
provider.listen(4331, '127.0.0.1', () => {
  const child = spawn(
    process.env.INTEND_TEST_JAVA || path.join(process.env.JAVA_HOME, 'bin/java'),
    ['-jar', 'java-backend/target/intend-runtime.jar', 'account-service'],
    {
      stdio: 'inherit',
      env: { ...process.env, INTEND_ACCOUNT_PORT: '4330', INTEND_ACCOUNT_CONFIG: config },
    },
  );
  child.on('exit', (code) => {
    provider.close();
    process.exit(code || 0);
  });
  process.on('SIGTERM', () => {
    child.kill();
    provider.close();
  });
});
