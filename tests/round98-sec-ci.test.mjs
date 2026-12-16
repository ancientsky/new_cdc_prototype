// 第九十八輪（#195）：pages.yml 的 build job 不持有寫入憑證；快照回寫拆成只處理 artifact 的 snapshot-writeback job。
// 說明：docs/deploy.md §29.1、§41；ARCHITECTURE.md 99.1。後半段用本機 git 實際跑一次回寫腳本（有人在建置期間合併、artifact 被竄改）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const WF = '.github/workflows';
const pages = read(`${WF}/pages.yml`);

function jobsOf(text) {
  const out = {};
  let cur = null;
  for (const line of (text.split(/^jobs:\n/m)[1] ?? '').split('\n')) {
    const m = line.match(/^ {2}([\w-]+):\s*$/);
    if (m) out[(cur = m[1])] = '';
    else if (cur) out[cur] += `${line}\n`;
  }
  return out;
}
const stepsOf = (job) => {
  const steps = [];
  for (const line of job.split('\n')) {
    if (/^ {6}- /.test(line)) steps.push(line);
    else if (steps.length) steps[steps.length - 1] += `\n${line}`;
  }
  return steps;
};
function runOf(step) {
  const lines = step.split('\n');
  const i = lines.findIndex((l) => /^ {8}run:/.test(l));
  if (i < 0) return null;
  const body = [];
  for (const l of lines.slice(i + 1)) {
    if (l.trim() && !/^ {10}/.test(l)) break;
    body.push(l.replace(/^ {10}/, ''));
  }
  return body.join('\n');
}
const code = (s) => s.split('\n').filter((x) => !x.trim().startsWith('#')).join('\n');
const jobs = jobsOf(pages);

test('#195 build job：contents 只讀、checkout 不留權杖、拿不到部署金鑰；整個 pages.yml 沒有 contents: write', () => {
  const b = jobs.build;
  assert.match(b, /\n {4}permissions:\n {6}contents: read\n {6}pull-requests: read/);
  assert.match(b, /actions\/checkout@[0-9a-f]{40} # v[\d.]+\n {8}with:\n {10}persist-credentials: false/);
  assert.ok(!code(b).includes('SNAPSHOT_DEPLOY_KEY'), 'build job 不得引用部署金鑰（註解除外）');
  assert.ok(!/git push|git commit/.test(code(b)), 'build job 不得 commit／push');
  assert.ok(!/contents: write/.test(code(pages)), 'pages.yml 任何 job 都不需要 contents: write');
  assert.match(b, /\n {4}outputs:\n {6}refresh: \$\{\{ steps\.refresh\.outputs\.refresh \}\}/);
  // artifact 只含兩個資料目錄、只在重抓那次上傳、放在建置之後（建置閘門失敗就不回寫）
  const up = stepsOf(b).find((s) => s.includes('name: snapshots'));
  assert.ok(up, '有上傳 snapshots artifact');
  assert.match(up, /if: steps\.refresh\.outputs\.refresh == 'true'/);
  assert.match(up, /path: \|\n {12}data\/snapshots\n {12}content\/datasets\n/);
  assert.ok(b.indexOf('run: npm run build') < b.indexOf('name: snapshots'), '上傳在建置之後');
});

test('#195 所有 workflow 的 npm ci 都加 --ignore-scripts（只有 esbuild 有 postinstall，且不需要）', () => {
  for (const f of fs.readdirSync(path.join(ROOT, WF)).filter((x) => x.endsWith('.yml'))) {
    for (const m of code(read(`${WF}/${f}`)).matchAll(/run: npm ci\b[^\n]*/g)) assert.equal(m[0], 'run: npm ci --ignore-scripts', `${f}：${m[0]}`);
  }
  const lock = JSON.parse(read('package-lock.json'));
  const withScripts = Object.entries(lock.packages).filter(([, v]) => v.hasInstallScript).map(([k]) => k);
  assert.deepEqual(withScripts, ['node_modules/esbuild'], '新增有 install script 的套件時，要確認 --ignore-scripts 下仍可用並更新 docs/deploy.md §41.2');
});

test('#195 snapshot-writeback job：只下載 artifact、驗證、用部署金鑰推；不 setup-node、不 npm、不執行 repo 內程式', () => {
  const w = jobs['snapshot-writeback'];
  assert.ok(w, '有 snapshot-writeback job');
  assert.match(w, /^ {4}needs: build$/m);
  assert.match(w, /^ {4}if: needs\.build\.outputs\.refresh == 'true'$/m);
  assert.match(w, /^ {4}environment: production$/m);
  assert.match(w, /\n {4}permissions:\n {6}contents: read\n {4}steps:/);
  const uses = [...code(w).matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
  assert.deepEqual(uses, ['actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333', 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1']);
  assert.match(w, /ref: \$\{\{ github\.sha \}\}\n {10}persist-credentials: false/);
  const runs = stepsOf(w).map(runOf).filter(Boolean).map(code).join('\n');
  assert.ok(!/\bnpm\b|\bnpx\b|\bnode\b|\byarn\b|\bpnpm\b|setup-node/.test(runs + code(w)), '不得出現 npm／node');
  assert.ok(!/(^|\s)(\.\/)?scripts\//m.test(runs), '不得呼叫 repo 內的 scripts/');
  assert.ok(!/\bsource\b|\bbash\s+[^-]|\bsh\s+[^-]|\bmake\b/.test(runs), '不得執行檔案');
  assert.ok(!runs.includes('git push origin'), '不用 GITHUB_TOKEN 推');
  // 部署不依賴回寫：回寫失敗不影響上線
  assert.match(jobs.deploy, /^ {4}needs: build$/m);
});

// ───────── 實際執行回寫腳本（本機 git 模擬 GitHub） ─────────
const hasGit = spawnSync('git', ['--version']).status === 0 && spawnSync('jq', ['--version']).status === 0;
const [validateSh, writebackSh] = stepsOf(jobs['snapshot-writeback'] ?? '').map(runOf).filter(Boolean);
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).toString();
const put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
const bash = (script, cwd, env) => spawnSync('bash', ['-e', '-c', script], { cwd, env: { ...process.env, ...env }, encoding: 'utf8' });

function fixture() {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'r98-wb-'));
  sh(T, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  const seed = path.join(T, 'seed');
  sh(T, 'clone', '-q', path.join(T, 'origin.git'), 'seed');
  sh(seed, 'checkout', '-q', '-B', 'main');
  put(path.join(seed, 'data/snapshots/a.json'), '{"a":1}\n');
  put(path.join(seed, 'data/snapshots/x.json'), '{"x":1}\n');
  put(path.join(seed, 'content/datasets/d.json'), '{"d":1}\n');
  put(path.join(seed, 'src/c.js'), 'one\n');
  sh(seed, 'add', '-A');
  sh(seed, 'commit', '-qm', 'init');
  sh(seed, 'push', '-q', 'origin', 'main');
  const sha = sh(seed, 'rev-parse', 'HEAD').trim();
  // build job 的成果：a 改了、b 新增、x 刪除
  const snap = path.join(T, 'rt/snap');
  fs.cpSync(path.join(seed, 'data'), path.join(snap, 'data'), { recursive: true });
  fs.cpSync(path.join(seed, 'content'), path.join(snap, 'content'), { recursive: true });
  put(path.join(snap, 'data/snapshots/a.json'), '{"a":2}\n');
  put(path.join(snap, 'data/snapshots/b.json'), '{"b":1}\n');
  fs.rmSync(path.join(snap, 'data/snapshots/x.json'));
  return { T, seed, sha, snap };
}

test('#195 回寫腳本：建置期間有人合併 ⇒ 快照差異（改／增／刪）三方合併套到最新 main，別人的變更保留', (tc) => {
  if (!hasGit) return tc.skip('沒有 git／jq');
  const { T, seed, sha } = fixture();
  try {
    // 建置期間另一個 PR 合併：改程式、也改了另一個資料集
    put(path.join(seed, 'src/c.js'), 'two\n');
    put(path.join(seed, 'content/datasets/d.json'), '{"d":2}\n');
    sh(seed, 'commit', '-qam', 'race');
    sh(seed, 'push', '-q', 'origin', 'main');
    const env = { RUNNER_TEMP: path.join(T, 'rt') };
    const v = bash(validateSh, T, env);
    assert.equal(v.status, 0, v.stdout + v.stderr);
    const work = path.join(T, 'work');
    sh(T, 'clone', '-q', path.join(T, 'origin.git'), 'work');
    sh(work, 'checkout', '-q', sha);
    const script = writebackSh.replace('REMOTE="git@github.com:${GITHUB_REPOSITORY}.git"', `REMOTE="${path.join(T, 'origin.git')}"`).replace(/^mkdir -p ~\/\.ssh.*$/m, '');
    const r = bash(script, work, { ...env, SNAPSHOT_DEPLOY_KEY: 'dummy-key' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /快照已以部署金鑰回寫 main/);
    assert.ok(!fs.existsSync(path.join(T, 'rt/snapshot_key')), '私鑰檔已刪除');
    sh(seed, 'pull', '-q', 'origin', 'main');
    assert.equal(fs.readFileSync(path.join(seed, 'data/snapshots/a.json'), 'utf8'), '{"a":2}\n');
    assert.ok(fs.existsSync(path.join(seed, 'data/snapshots/b.json')));
    assert.ok(!fs.existsSync(path.join(seed, 'data/snapshots/x.json')), '刪除也回寫');
    assert.equal(fs.readFileSync(path.join(seed, 'content/datasets/d.json'), 'utf8'), '{"d":2}\n', '別人在建置期間的資料變更不被蓋掉');
    assert.equal(fs.readFileSync(path.join(seed, 'src/c.js'), 'utf8'), 'two\n');
    assert.match(sh(seed, 'log', '-1', '--format=%s'), /^data: 官方資料快照更新/);
  } finally { fs.rmSync(T, { recursive: true, force: true }); }
});

test('#195 回寫腳本：沒有部署金鑰 ⇒ 只警告、不推', (tc) => {
  if (!hasGit) return tc.skip('沒有 git／jq');
  const { T, sha } = fixture();
  try {
    const work = path.join(T, 'work');
    sh(T, 'clone', '-q', path.join(T, 'origin.git'), 'work');
    sh(work, 'checkout', '-q', sha);
    const r = bash(writebackSh, work, { RUNNER_TEMP: path.join(T, 'rt'), SNAPSHOT_DEPLOY_KEY: '' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /::warning::沒有設定部署金鑰/);
    assert.equal(sh(work, 'ls-remote', path.join(T, 'origin.git'), 'main').slice(0, 40), sha, 'main 沒有被改');
  } finally { fs.rmSync(T, { recursive: true, force: true }); }
});

test('#195 artifact 驗證：白名單外路徑、符號連結、壞 JSON、缺目錄 ⇒ 整批拒絕', (tc) => {
  if (!hasGit) return tc.skip('沒有 git／jq');
  const cases = {
    'workflow 檔': (s) => put(path.join(s, '.github/workflows/x.json'), '{}'),
    '腳本': (s) => put(path.join(s, 'data/snapshots/run.sh'), 'echo'),
    '子目錄穿越': (s) => put(path.join(s, 'data/snapshots/sub/a.json'), '{}'),
    '符號連結': (s) => fs.symlinkSync('/etc/hostname', path.join(s, 'data/snapshots/p.json')),
    '壞 JSON': (s) => put(path.join(s, 'data/snapshots/bad.json'), '{x'),
    '缺 content/datasets': (s) => fs.rmSync(path.join(s, 'content/datasets'), { recursive: true }),
  };
  for (const [name, mutate] of Object.entries(cases)) {
    const T = fs.mkdtempSync(path.join(os.tmpdir(), 'r98-wbv-'));
    try {
      const s = path.join(T, 'snap');
      put(path.join(s, 'data/snapshots/ok.json'), '{}');
      put(path.join(s, 'content/datasets/d.json'), '{}');
      mutate(s);
      const r = bash(validateSh, T, { RUNNER_TEMP: T });
      assert.notEqual(r.status, 0, `${name} 應被拒`);
      assert.match(r.stdout, /::error::/, name);
    } finally { fs.rmSync(T, { recursive: true, force: true }); }
  }
});
