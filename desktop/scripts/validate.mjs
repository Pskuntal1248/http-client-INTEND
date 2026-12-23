import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const cwd = join(dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const steps = [
  [npm, ['test']],
  [npm, ['run', 'build']],
  [npm, ['run', 'backend:build']],
  ['cargo', ['test', '--manifest-path', 'src-tauri/Cargo.toml']],
];
if (process.argv.includes('--browser')) {
  if (process.platform === 'win32') {
    console.error(
      'Browser fixture runner currently requires Linux/macOS. Native Windows acceptance is open.',
    );
    process.exit(1);
  }
  for (const script of [
    'interaction.mjs',
    'projects.mjs',
    'race-tests.mjs',
    'workflows.mjs',
    'updates.mjs',
    'native-ui-guards.mjs',
    'reference-themes.mjs',
    'import-folders.mjs',
    'response-query.mjs',
    'directory.mjs',
    'merge.mjs',
    'jwt.mjs',
    'encrypted-secrets.mjs',
    'large-workspace.mjs',
    'import-url-folder.mjs',
    'oauth.mjs',
    'snippet.mjs',
    'catalog-consent.mjs',
    'capture-warning.mjs',
    'json-breadcrumbs.mjs',
    'media-preview.mjs',
    'run-history.mjs',
    'json-comments.mjs',
    'graphql-schema.mjs',
    'environment-options.mjs',
    'drop-import.mjs',
    'hotkeys.mjs',
    'modal-contrast.mjs',
    'template-values.mjs',
    'postman-variables.mjs',
    'folder-import-race.mjs',
    'curl-data.mjs',
    'update-project-coherence.mjs',
    'openapi-examples.mjs',
    'modal-keyboard.mjs',
    'custom-api-header.mjs',
    'postman-bodies.mjs',
    'graphql-variables.mjs',
    'attachment-race.mjs',
    'graphql-editor.mjs',
    'lazy-imports.mjs',
    'lazy-panels.mjs',
    'postman-query.mjs',
    'auth-clear-race.mjs',
    'header-assertions.mjs',
    'insomnia-modern.mjs',
    'import-validation.mjs',
    'history-race.mjs',
    'socketio.mjs',
    'mqtt.mjs',
    'grpc.mjs',
    'grpc-descriptor-race.mjs',
    'mcp-appearance.mjs',
  ])
    steps.push([
      'python3',
      ['scripts/validation/run.py', script],
      script.startsWith('lazy-') ? { ...process.env, INTEND_PRODUCTION_PREVIEW: '1' } : undefined,
    ]);
}
for (const [command, args, env] of steps) {
  console.log('\nChecking:', command, ...args);
  const actual =
    command === npm && process.env.npm_execpath
      ? [process.execPath, [process.env.npm_execpath, ...args]]
      : [command, args];
  const result = spawnSync(actual[0], actual[1], {
    cwd,
    stdio: 'inherit',
    shell: false,
    env: env || process.env,
  });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status || 1);
}
console.log('\nDevelopment checks passed. Native desktop and real-model acceptance are separate.');
