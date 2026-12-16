// 第九十七輪：CI 變慢的對策（docs/ci-scaling.md 第 8 節）。
//   1. content-pr 的完整 npm test 在背景先跑，與 lint／建置／預覽／axe 重疊；「Tests (governance rules)」（id: test）等它結束並用它的結束碼。
//   2. scripts/a11y.mjs 以 A11Y_CONCURRENCY 個工作者平行掃描，報告順序維持「視窗 → 頁面」。
// 本機沒辦法跑 GitHub Actions：這裡檢查步驟順序，並把「等結果」那一段 shell 真的跑一遍（通過、失敗、背景沒留下結束碼三種情況）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/content-pr.yml'), 'utf8');
const testJob = wf.split(/\n {2}test:\n/)[1].split(/\n {2}lane:\n/)[0];
const steps = [];
for (const line of testJob.split('\n')) {
  if (/^ {6}- /.test(line)) steps.push(line);
  else if (steps.length) steps[steps.length - 1] += `\n${line}`;
}
const idx = (re) => steps.findIndex((s) => re.test(s));
const runOf = (step) => {
  const m = step.split('\n');
  const i = m.findIndex((l) => /^ {8}run: \|\s*$/.test(l));
  return m.slice(i + 1).filter((l) => /^ {10}/.test(l) || l.trim() === '').map((l) => l.replace(/^ {10}/, '')).join('\n');
};

test('#97 content-pr：npm test 在背景先啟動，早於 lint 與預覽建置；等結果的步驟（id: test）在 axe 之後、收集結果之前', () => {
  const start = idx(/id: test_start\n/);
  const wait = idx(/id: test\n/);
  assert.ok(start > idx(/run: npm ci/), '背景測試要在 npm ci 之後');
  assert.ok(start < idx(/id: lint\n/) && start < idx(/id: preview_build\n/), '背景測試要早於 lint 與預覽建置，才重疊得到');
  assert.ok(wait > idx(/id: a11y\n/), '等結果的步驟在 axe 之後');
  assert.ok(wait < idx(/name: Collect results/), '等結果的步驟在收集結果之前（outcome 才收得到）');
  const s = steps[start];
  assert.ok(s.includes("if: steps.scope.outputs.content_only != 'true'"), '只在程式 PR 跑');
  assert.ok(!s.includes('continue-on-error'), '啟動失敗要直接讓 job 紅，不悄悄略過');
  const r = runOf(s);
  assert.match(r, /nohup bash -c 'npm test > "\$RUNNER_TEMP\/npm-test\.log" 2>&1; echo \$\? > "\$RUNNER_TEMP\/npm-test\.exit"' > \/dev\/null 2>&1 &/, '輸出寫進檔案、不接這一步的 stdout（否則這一步會等到測試跑完）');
  assert.ok(!/GITHUB_TOKEN|secrets\./.test(s), '背景測試不拿權杖');
  assert.ok(steps[wait].includes('continue-on-error: true') && steps[wait].includes('name: Tests (governance rules)'));
});

/** 跑「等結果」的 shell；把 1800 秒上限換成 2 秒，免得測「沒有結束碼」時真的等半小時 */
function runWait(setup) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r97-'));
  setup(dir);
  const script = runOf(steps[idx(/id: test\n/)]).replace('seq 1 1800', 'seq 1 2');
  const r = spawnSync('bash', ['-c', script], { env: { ...process.env, RUNNER_TEMP: dir }, encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true, force: true });
  return r;
}

test('#97 等結果的步驟：沿用 npm test 的結束碼、印出完整輸出；背景沒留下結束碼就失敗（不會被當成通過）', () => {
  const ok = runWait((d) => { fs.writeFileSync(path.join(d, 'npm-test.log'), 'ℹ pass 9\n'); fs.writeFileSync(path.join(d, 'npm-test.exit'), '0\n'); });
  assert.equal(ok.status, 0);
  assert.ok(ok.stdout.includes('ℹ pass 9'));
  const bad = runWait((d) => { fs.writeFileSync(path.join(d, 'npm-test.log'), 'ℹ fail 1\n'); fs.writeFileSync(path.join(d, 'npm-test.exit'), '1\n'); });
  assert.equal(bad.status, 1);
  assert.ok(bad.stdout.includes('ℹ fail 1'));
  const none = runWait(() => {});
  assert.notEqual(none.status, 0);
  assert.ok(none.stdout.includes('沒有結束'));
});

test('#97 a11y.mjs：平行工作者數可由 A11Y_CONCURRENCY 調整；結果依格子原本位置攤平；任一格例外仍讓整個檢測失敗', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts/a11y.mjs'), 'utf8');
  assert.match(src, /process\.env\.A11Y_CONCURRENCY/);
  assert.match(src, /Math\.min\(4, os\.availableParallelism\(\)\)/, '預設不超過 4（GitHub 標準 runner 是 4 vCPU）');
  assert.match(src, /Execution context was destroyed\|navigat/, '轉址打斷 axe 時重掃（後台頁未登入會轉到登入頁）');
  assert.match(src, /results\[i\] = await scanCell\(cells\[i\]\)/, '結果放回各格原本的位置，報告順序與逐一掃描相同');
  assert.match(src, /if \(failed\) throw failed;/);
  assert.match(src, /for \(const vp of VIEWPORTS\) \{[\s\S]*?for \(const p of PAGES_RUN\) cells\.push/, '格子順序：視窗 → 頁面');
});
