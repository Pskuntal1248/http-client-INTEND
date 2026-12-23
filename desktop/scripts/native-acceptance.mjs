// Target-owned acceptance preparation. No Git mutation, signing, deployment or automatic launch.
import { spawn } from 'node:child_process';
import {
  existsSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  mkdirSync,
  readdirSync,
  statSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export function plan(platform, arch, npmCli) {
  if (platform === 'darwin' && arch !== 'arm64')
    throw Error('Use native ARM64 Node on Apple Silicon,not Rosetta.');
  if (!['darwin', 'win32'].includes(platform))
    throw Error(
      'Run on the Apple Silicon Mac or Windows11 PC. Linux/browser cannot establish native acceptance.',
    );
  if (platform === 'win32' && !['x64', 'arm64'].includes(arch))
    throw Error('Windows requires x64 or ARM64 Node matching its JDK/Rust target.');
  const target =
      platform === 'darwin'
        ? 'aarch64-apple-darwin'
        : arch === 'arm64'
          ? 'aarch64-pc-windows-msvc'
          : 'x86_64-pc-windows-msvc',
    npm = (args) => [process.execPath, [npmCli, ...args]];
  return {
    target,
    bundle: platform === 'darwin' ? 'app' : 'nsis',
    steps: [
      npm(['ci']),
      npm(['test', '--', '--maxWorkers=1']),
      npm(['run', 'build']),
      npm(['run', 'backend:bundle']),
      ['cargo', ['test', '--manifest-path', 'src-tauri/Cargo.toml', '--jobs', '1']],
      npm([
        'run',
        'tauri',
        '--',
        'build',
        '--features',
        'desktop',
        '--target',
        target,
        '--bundles',
        platform === 'darwin' ? 'app' : 'nsis',
      ]),
    ],
  };
}
async function main() {
  const flags = process.argv.slice(2);
  if (flags.some((x) => !['--build', '--self-test'].includes(x)))
    throw Error('Usage:npm run native:acceptance [-- --build].');
  if (flags.includes('--self-test')) {
    assert.equal(plan('darwin', 'arm64', 'npm-cli.js').target, 'aarch64-apple-darwin');
    assert.equal(plan('win32', 'x64', 'npm-cli.js').bundle, 'nsis');
    assert.equal(plan('darwin', 'arm64', 'npm-cli.js').steps[1][1].at(-1), '--maxWorkers=1');
    assert.equal(plan('win32', 'x64', 'npm-cli.js').steps.at(-1)[1].at(-1), 'nsis');
    assert.equal(plan('win32', 'arm64', 'npm-cli.js').target, 'aarch64-pc-windows-msvc');
    assert.throws(() => plan('darwin', 'x64', 'x'));
    assert.throws(() => plan('linux', 'x64', 'x'));
    assert.throws(() => plan('win32', 'ia32', 'x'));
    assert(
      plan('win32', 'x64', 'C:/Program Files/nodejs/npm-cli.js').steps.every((x) =>
        Array.isArray(x[1]),
      ),
    );
    console.log('Native acceptance plan self-test passed. No native process or build executed.');
    return;
  }
  const npmCli = process.env.npm_execpath;
  if (!npmCli || !existsSync(npmCli))
    throw Error(
      'Run through npm run native:acceptance so npm-cli.js is resolved without Windows .cmd spawning.',
    );
  const p = plan(process.platform, process.arch, npmCli);
  const config = JSON.parse(readFileSync(join(root, 'src-tauri/tauri.conf.json'), 'utf8'));
  if (
    config.plugins?.updater?.pubkey ||
    config.plugins?.updater?.endpoints?.length ||
    config.bundle?.createUpdaterArtifacts
  )
    throw Error(
      'Updater/release configuration is active. This handoff covers unsigned local acceptance only.',
    );
  for (const key of [
    'TAURI_SIGNING_PRIVATE_KEY',
    'TAURI_SIGNING_PRIVATE_KEY_PASSWORD',
    'APPLE_CERTIFICATE',
    'APPLE_CERTIFICATE_PASSWORD',
    'APPLE_SIGNING_IDENTITY',
    'APPLE_ID',
    'APPLE_PASSWORD',
    'APPLE_API_KEY',
    'APPLE_API_ISSUER',
    'INTEND_UPDATE_PUBLIC_KEY',
    'INTEND_UPDATE_ENDPOINT',
  ])
    if (process.env[key])
      throw Error(
        'Signing/updater environment present. Use a clean acceptance terminal;do not print its values.',
      );
  for (const f of [
    '../mvnw',
    '../mvnw.cmd',
    '../.mvn/wrapper/maven-wrapper.properties',
    'package-lock.json',
    'src-tauri/Cargo.lock',
  ])
    if (!existsSync(join(root, f)))
      throw Error(
        'Missing preserved build input:' +
          f +
          '.Do not copy only desktop without its parent Maven wrapper.',
      );
  if (!process.env.JAVA_HOME)
    throw Error('Set JAVA_HOME to the native target JDK17+ installation before running.');
  const java = join(
      process.env.JAVA_HOME,
      'bin',
      process.platform === 'win32' ? 'java.exe' : 'java',
    ),
    jlink = join(
      process.env.JAVA_HOME,
      'bin',
      process.platform === 'win32' ? 'jlink.exe' : 'jlink',
    );
  if (!existsSync(java) || !existsSync(jlink))
    throw Error('JAVA_HOME must be a full JDK with java and jlink.');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-'),
    out = join(root, 'java-backend', 'target', 'native-acceptance-' + stamp);
  mkdirSync(out, { recursive: true });
  const log = join(out, 'build.log'),
    summary = {
      format: 'intend-native-acceptance-v1',
      platform: process.platform,
      arch: process.arch,
      target: p.target,
      mode: flags.includes('--build') ? 'build' : 'preflight',
      memoryGiB: Math.round((os.totalmem() / 1073741824) * 10) / 10,
      state: 'incomplete',
      steps: [],
      notice:
        'Private local diagnostic paths/logs,review before sharing. Build is not runtime/install acceptance. No user app launch,Git mutation,signing,release or deployment.',
    };
  const env = {
    ...process.env,
    CARGO_BUILD_JOBS: '1',
    MAVEN_OPTS: process.env.MAVEN_OPTS || '-Xmx1024m',
  };
  const save = () => writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2));
  save();
  console.log(
    'Private local evidence:',
    out,
    '\nTarget:',
    p.target,
    'RAMGiB:',
    summary.memoryGiB,
    '\nOne Cargo/frontend test worker. Close unrelated heavy apps on8GB Mac. Existing data is not deleted or reset.',
  );
  async function run(cmd, args, check) {
    console.log('\nChecking:', cmd, ...args);
    appendFileSync(log, '\nCOMMAND ' + cmd + ' ' + args.join(' ') + '\n');
    let text = '';
    const exit = await new Promise((done, reject) => {
      const child = spawn(cmd, args, { cwd: root, env, shell: false });
      child.on('error', reject);
      for (const stream of [child.stdout, child.stderr])
        stream.on('data', (d) => {
          text += d.toString();
          process.stdout.write(d);
          appendFileSync(log, d);
        });
      child.on('close', done);
    });
    summary.steps.push({ command: cmd, args, exit });
    save();
    if (exit !== 0) throw Error('Step failed:' + cmd + ';keep private log.');
    if (check) check(text);
    return text;
  }
  try {
    await run(java, ['-XshowSettings:properties', '-version'], (text) => {
      const major = Number(text.match(/java\.specification\.version\s*=\s*(\d+)/)?.[1]);
      if (!major || major < 17) throw Error('JDK17+ required.');
      const a = text.match(/os\.arch\s*=\s*(\S+)/)?.[1];
      if (
        (process.arch === 'arm64' && !['aarch64', 'arm64'].includes(a)) ||
        (process.arch === 'x64' && !['amd64', 'x86_64'].includes(a))
      )
        throw Error('JDK architecture does not match native Node target.');
    });
    await run(jlink, ['--version']);
    await run(process.execPath, ['--version'], (text) => {
      if (Number(text.trim().slice(1).split('.')[0]) < 22) throw Error('Node22+ required.');
    });
    await run('python3', [
      '-I',
      '-c',
      'import sys;print(sys.version);assert sys.version_info >= (3,9)',
    ]);
    await run('git', ['--version']);
    await run('cargo', ['--version']);
    await run('rustc', ['-vV'], (text) => {
      if (!text.includes('host: ' + p.target))
        throw Error('Rust host does not match native target:' + p.target);
    });
    await run('rustup', ['target', 'list', '--installed'], (text) => {
      if (!text.split(/\s+/).includes(p.target))
        throw Error('Install reviewed target manually:rustup target add ' + p.target);
    });
    if (process.platform === 'darwin') {
      await run('sw_vers', []);
      await run('xcode-select', ['-p']);
      await run('xcrun', ['--find', 'clang']);
    } else {
      await run('powershell.exe', [
        '-NoProfile',
        '-Command',
        '$v=Get-CimInstance Win32_OperatingSystem;Write-Output $v.Caption;if([int]$v.BuildNumber -lt 22000){exit 1}',
      ]);
      const vs = join(
        process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)',
        'Microsoft Visual Studio/Installer/vswhere.exe',
      );
      if (!existsSync(vs))
        throw Error(
          'Install Visual Studio C++ Build Tools with Desktop development with C++,MSVC and Windows SDK.',
        );
      await run(
        vs,
        [
          '-latest',
          '-products',
          '*',
          '-requires',
          'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
          '-property',
          'installationPath',
        ],
        (text) => {
          if (!text.trim()) throw Error('C++ tools workload not found.');
        },
      );
      console.log(
        'Confirm Microsoft Edge WebView2 Evergreen Runtime installed before build/launch. See WINDOWS-ACCEPTANCE.md.',
      );
    }
    if (flags.includes('--build')) {
      for (const [cmd, args] of p.steps) await run(cmd, args);
      const bundle = join(root, 'src-tauri', 'target', p.target, 'release', 'bundle');
      const files =
        process.platform === 'darwin'
          ? [join(bundle, 'macos', 'INTEND.app', 'Contents', 'MacOS', 'intend-desktop')]
          : existsSync(join(bundle, 'nsis'))
            ? readdirSync(join(bundle, 'nsis'))
                .filter((f) => f.endsWith('.exe'))
                .map((f) => join(bundle, 'nsis', f))
            : [];
      if (!files.length)
        throw Error('Build returned success without an actual expected target artifact.');
      summary.artifacts = files.map((file) => {
        const stat = statSync(file);
        return {
          file,
          bytes: stat.size,
          modifiedAt: stat.mtime.toISOString(),
          sha256: createHash('sha256').update(readFileSync(file)).digest('hex'),
        };
      });
      if (process.platform === 'darwin')
        for (const file of ['intend-runtime.jar', 'runtime/bin/java'])
          if (
            !existsSync(join(bundle, 'macos', 'INTEND.app', 'Contents', 'Resources', 'java', file))
          )
            throw Error('Mac bundle missing expected Java resource:' + file);
      save();
      console.log('Actual artifacts:', JSON.stringify(summary.artifacts, null, 2));
    }
    summary.state = 'passed';
    summary.runtimeAcceptance = 'not-run';
    save();
    console.log(
      '\n' +
        summary.mode +
        ' passed. Native install/launch is NOT accepted. Follow docs/NATIVE-ACCEPTANCE-HANDOFF.md. Output below is an expected path until actual artifact verified:\nsrc-tauri/target/' +
        p.target +
        '/release/bundle/' +
        (process.platform === 'darwin'
          ? 'macos/INTEND.app'
          : 'nsis/ (inspect actual installer filename)') +
        '\nEvidence:' +
        out,
    );
  } catch (e) {
    summary.state = 'failed';
    summary.error = String(e);
    save();
    throw e;
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(String(e));
    process.exitCode = 1;
  });
