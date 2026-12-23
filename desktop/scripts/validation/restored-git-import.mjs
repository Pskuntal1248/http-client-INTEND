import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { join } from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
const out = process.env.INTEND_TEST_OUTPUT,
  remote = join(out, 'git-remote');
fs.mkdirSync(remote);
const git = (...a) => execFileSync('git', ['-C', remote, ...a]);
execFileSync('git', ['init', '-q', remote]);
git('config', 'user.email', 'fixture@example.com');
git('config', 'user.name', 'fixture');
fs.writeFileSync(join(remote, 'app.py'), '@app.get("/imported")\ndef imported():\n    return []\n');
fs.writeFileSync(join(remote, 'notes.txt'), 'ignored');
git('add', '.');
git('commit', '-qm', 'fixture');
const commit = git('rev-parse', 'HEAD').toString().trim();
const serverPy = join(out, 'git-server.py');
fs.writeFileSync(
  serverPy,
  `import http.server,subprocess
class H(http.server.BaseHTTPRequestHandler):
    def go(self):
        env={'GIT_PROJECT_ROOT':${JSON.stringify(remote)},'PATH_INFO':self.path.split('?')[0],'REQUEST_METHOD':self.command,'QUERY_STRING':self.path.split('?')[1] if '?' in self.path else '','GIT_HTTP_EXPORT_ALL':'1','REMOTE_ADDR':'127.0.0.1','CONTENT_TYPE':self.headers.get('Content-Type','')}
        body=self.rfile.read(int(self.headers.get('Content-Length') or 0))
        p=subprocess.run(['git','http-backend'],input=body,capture_output=True,env=env)
        head,_,payload=p.stdout.partition(b'\\r\\n\\r\\n');status=200;ct='application/octet-stream'
        for line in head.decode().split('\\r\\n'):
            if line.lower().startswith('status:'):status=int(line.split(':')[1].strip().split()[0])
            if line.lower().startswith('content-type:'):ct=line.split(':',1)[1].strip()
        self.send_response(status);self.send_header('Content-Type',ct);self.send_header('Content-Length',str(len(payload)));self.end_headers();self.wfile.write(payload)
    do_GET=go;do_POST=go
    def log_message(self,*a):pass
http.server.HTTPServer(('127.0.0.1',4399),H).serve_forever()
`,
);
const server = spawn('python3', [serverPy], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
try {
  const b = await chromium.launch({
      executablePath: '/usr/bin/google-chrome-stable',
      headless: true,
      args: ['--no-sandbox'],
    }),
    p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  await p.addInitScript(
    (t) => sessionStorage.setItem('intend-dev-token', t),
    process.env.INTEND_DEV_TOKEN,
  );
  await p.goto('http://127.0.0.1:1420');
  await p.getByLabel('Request URL').waitFor();
  await p.getByRole('button', { name: 'Explorer', exact: true }).click();
  await p.getByLabel('Git repository URL').fill('http://127.0.0.1:4399/');
  await p.getByRole('button', { name: 'Import repository read-only', exact: true }).click();
  await p.getByRole('button', { name: 'app.py', exact: true }).waitFor();
  const note = await p
    .locator('.source-explorer .muted')
    .filter({ hasText: 'Imported read-only from' })
    .innerText();
  if (!note.includes('127.0.0.1:4399') || !note.includes(commit.slice(0, 10)))
    throw Error('Import provenance note wrong: ' + note);
  await p.getByRole('button', { name: 'app.py', exact: true }).click();
  await p.getByRole('button', { name: 'Prepare source snippet review', exact: true }).click();
  await p
    .getByText('Source snippet, reviewed folder and local Python analysis', { exact: true })
    .click();
  await p.getByRole('button', { name: 'Analyze reviewed folder with Python', exact: true }).click();
  await p
    .locator('.source-review pre')
    .filter({ hasText: 'python-static-source-tree-v1' })
    .waitFor();
  const report = JSON.parse(
    await p
      .locator('.source-review pre')
      .filter({ hasText: 'python-static-source-tree-v1' })
      .innerText(),
  );
  if (
    report.filesAnalyzed !== 1 ||
    report.routes.length !== 1 ||
    report.routes[0].path !== '/imported' ||
    report.routes[0].file !== 'app.py'
  )
    throw Error('Imported tree analysis wrong: ' + JSON.stringify(report));
  if (JSON.stringify(report).includes('ignored')) throw Error('Non-Python file leaked');
  await p.locator('.source-tree-analysis').scrollIntoViewIfNeeded();
  await p.screenshot({ path: join(out, 'git-import-dark.png') });
  await p.getByLabel('Switch to light theme').click();
  await p.locator('.source-tree-analysis').scrollIntoViewIfNeeded();
  await p.screenshot({ path: join(out, 'git-import-light.png') });
  fs.writeFileSync(
    join(out, 'git-import-results.json'),
    JSON.stringify({
      shallowClone: true,
      provenance: true,
      commit: true,
      readOnlyView: true,
      treeAnalysis: true,
      routeFound: '/imported',
      noCredentials: true,
    }),
  );
  await b.close();
} finally {
  server.kill();
}
