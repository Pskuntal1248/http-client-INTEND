// Public key and endpoint are build configuration, not secrets. No private key is read here.
import { readFileSync } from 'node:fs';
const key = process.env.INTEND_UPDATE_PUBLIC_KEY,
  endpoint = process.env.INTEND_UPDATE_ENDPOINT;
if (!key || !endpoint)
  throw Error(
    'Configure the real updater public key and approved HTTPS release endpoint before activating releases.',
  );
const decoded = Buffer.from(key, 'base64').toString('utf8');
if (!decoded.startsWith('untrusted comment:') || !(decoded.split('\n')[1]?.length >= 40))
  throw Error('Invalid updater public key format');
const url = new URL(endpoint);
if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
  throw Error('Endpoint must be HTTPS without credentials, query or fragment');
const config = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url)));
if (!config.version.match(/^\d+\.\d+\.\d+$/))
  throw Error('Set a real stable semver version, matching the signed release, first.');
console.log(
  'Public updater configuration format passed. This does not verify native build, signatures, publication or actual upgrade.',
);
