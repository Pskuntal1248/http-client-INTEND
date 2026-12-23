// Build the Java business runtime. Native packages include a target-platform jlink runtime.
import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// macOS temp paths can contain symlink ancestors, which workspace safety checks reject.
const javaOptions = process.env.JAVA_TOOL_OPTIONS || '';
const env = {
  ...process.env,
  JAVA_TOOL_OPTIONS: javaOptions.includes('-Djava.io.tmpdir=')
    ? javaOptions
    : `${javaOptions} -Djava.io.tmpdir="${realpathSync(tmpdir())}"`.trim(),
};
const javaHome = process.env.JAVA_HOME;
const tool = (name) =>
  javaHome ? join(javaHome, 'bin', name + (process.platform === 'win32' ? '.exe' : '')) : name;
const run = (cmd, args, options = {}) => {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: false, env, ...options });
  if (r.error) throw r.error;
  if (r.status) process.exit(r.status);
};
const version = spawnSync(tool('java'), ['-version'], { encoding: 'utf8' });
const match = (version.stderr || version.stdout || '').match(/version "(\d+)/);
if (version.error || !match || Number(match[1]) < 17)
  throw Error('Java 17+ JDK is required. Set JAVA_HOME to its installation directory.');
const wrapper = join(root, '..', process.platform === 'win32' ? 'mvnw.cmd' : 'mvnw');
const args = [
  '-f',
  join(root, 'java-backend', 'pom.xml'),
  '-q',
  process.argv.includes('--test') ? 'test' : 'package',
];
if (process.platform === 'win32') run('cmd.exe', ['/d', '/s', '/c', wrapper, ...args]);
else run('sh', [wrapper, ...args]);
if (process.argv.includes('--bundle')) {
  const out = join(root, 'java-backend', 'target', 'runtime');
  rmSync(out, { recursive: true, force: true });
  run(tool('jlink'), [
    '--add-modules',
    'java.base,java.compiler,jdk.compiler,java.desktop,java.logging,java.management,java.naming,java.net.http,java.sql,jdk.httpserver,jdk.unsupported,jdk.crypto.ec,jdk.security.auth',
    '--strip-debug',
    '--no-header-files',
    '--no-man-pages',
    '--compress=2',
    '--output',
    out,
  ]);
  if (!existsSync(join(out, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')))
    throw Error('Bundled runtime was not created');
}
