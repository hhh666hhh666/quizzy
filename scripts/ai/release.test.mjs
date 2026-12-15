import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { git } from './preflight.mjs';
import { compare, parseRefs, versionOf } from './release-lib.mjs';
import { impact, pendingNotes, requireHistory } from './release-preflight.mjs';
import { checkVersion, prepare, releaseState } from './prepare-release.mjs';
import { assertCheckout, pushTag, release } from './release.mjs';
import { jobs } from './watch-ci.mjs';
import { checkRelease, releaseJobs, deployEvidence, watchPush } from './watch-release.mjs';
import { hostStatus, publicStatus } from './verify-release.mjs';

const head = 'a'.repeat(40), tag = 'v1.2.3', version = '1.2.3';
const backup = 'quizzy-2026-12-15-000000.sql';
const output = ['==> 部署 1.2.3（范围：server web）', '应用数据库账号及库级权限检查通过',
  '已导出 /srv/quizzy/backup/' + backup + '（123 字节）', '已上线版本：1.2.3（记录在 /srv/quizzy/compose/.current-version）',
];
const format = (rows, step = 'UNKNOWN STEP') => rows.map(text =>
  '部署 · SSH 到服务器\t' + step + '\t\uFEFF2026-12-15T13:28:19.3931914Z ' + text).join('\r\n');
const header = ['##[group]Run ssh "user@host" \\',
  '^[[36;1m  "bash /srv/quizzy/compose/scripts/server-deploy.sh \'1.2.3\'"^[[0m', '##[endgroup]'];
const cleanup = ['##[group]Run rm -f key', '##[endgroup]'];
const log = format([...header, ...output, ...cleanup]);
const steps = [['跑 scripts/check-version.sh'], ['按顺序重放迁移脚本'],
  ['登录 ACR', '构建并推后端镜像', '构建并推前端镜像（PC + 移动端 H5）'],
  ['准备 SSH 凭据', '送 compose 与脚本', '执行部署', '清理私钥']];
const run = { status: 'completed', conclusion: 'success', event: 'push', workflowName: 'Release',
  headBranch: tag, headSha: head, url: 'fixture', jobs: releaseJobs.map((name, i) => ({
    name, databaseId: i + 1, status: 'completed', conclusion: 'success',
    steps: steps[i].map(name => ({ name, conclusion: 'success' })),
  })) };

test('数字版本比较、附注标签解引用、无发布内容及破坏兼容的提示', () => {
  const refs = parseRefs(`${head}\trefs/heads/master\n${head}\trefs/tags/v1.9.0\n${'b'.repeat(40)}\trefs/tags/v1.10.0\n${head}\trefs/tags/v1.10.0^{}`);
  assert.equal(refs.latest, '1.10.0');
  assert.equal(refs.tags[refs.latest], head);
  for (const bad of ['0.1', '01.2.3', '1.2.3-rc', '1.2.3 x', '--help']) assert.throws(() => versionOf(bad));
  assert.ok(compare('v1.10.0', '1.9.9') > 0);
  const notes = pendingNotes('## [Unreleased]\r\n### Added\r\n- 新功能\r\n## [1.2.3]\r\n- 旧功能');
  const result = impact(version, ['android-shell/x', 'quizzy-server/src/main/resources/db/migration/V1.sql'], [], notes);
  assert.equal(result.suggested, '1.3.0');
  assert.ok(result.androidShell && result.server && result.migrations.length === 1);
  assert.equal(impact(version, [], ['docs: 更新'], '').suggested, null);
  assert.equal(impact(version, [], ['feat!: 变更'], notes).suggested, null);
  assert.equal(impact(version, [], ['fix: 修复'], '- 修复').suggested, '1.2.4');
});

test('部署须提供本站唯一备份、专用账号和整套上线的证据', () => {
  assert.deepEqual(deployEvidence(log, version), { backup, bytes: 123 });
  for (const broken of [log.replace('123 字节', '0 字节'), log.replace('server web', 'web'),
    log.replace('检查通过', '失败'), log.replace('已上线版本', '跳过'), log + '\n' + log]) {
    assert.throws(() => deployEvidence(broken, version));
  }
});

test('兼容步骤名和 UNKNOWN STEP，拒绝错误任务、版本、分组和跨步骤证据', () => {
  for (const sample of [format(output, '执行部署'), format([...header, ...output], '执行部署'),
    log.replaceAll('^[[', '\x1b['), format([...cleanup, ...output, ...header, ...output, ...cleanup, ...output])]) {
    assert.deepEqual(deployEvidence(sample, version), { backup, bytes: 123 });
  }
  for (const bad of [format(output), log.replaceAll('部署 · SSH 到服务器', '其他任务'),
    log.replace("'1.2.3'", "'1.2.4'"), log.replace('##[endgroup]', '缺失'),
    log.replace('123 字节）', '123 字节）\t额外内容'), log.replace('Run ssh ', 'Run echo '),
    format([...header, ...output.slice(0, 3), ...cleanup, output[3]]),
    format([...header, ...output, ...header, ...output])]) {
    assert.throws(() => deployEvidence(bad, version));
  }
});

test('监控绑定标签、提交、事件和全部步骤，主线 CI 按 push 核验', async () => {
  const yaml = fs.readFileSync(new URL('../../.github/workflows/release.yml', import.meta.url), 'utf8');
  assert.deepEqual([...yaml.matchAll(/^    name: (.+)$/gm)].map(m => m[1]), releaseJobs);
  for (const step of steps.flat()) assert.ok(yaml.includes('name: ' + step));
  for (const patch of [{ headSha: 'other' }, { headBranch: 'v1.2.4' }, { event: 'pull_request' },
    { jobs: run.jobs.slice(1) }, { conclusion: 'cancelled' }]) {
    assert.throws(() => checkRelease({ ...run, ...patch }, head, tag));
  }
  const skipped = structuredClone(run);
  skipped.jobs.at(-1).steps.at(-1).conclusion = 'skipped';
  assert.throws(() => checkRelease(skipped, head, tag));
  const outputs = ['[{"databaseId":11}]', JSON.stringify(run), log];
  assert.equal((await watchPush({ tag, head }, () => outputs.shift())).backup, backup);
  const ci = { ...run, workflowName: 'CI', headBranch: 'master',
    jobs: jobs.map(name => ({ name, status: 'completed', conclusion: 'success' })) };
  const query = (...args) => args[1] === 'list' ? '[{"databaseId":1}]' : JSON.stringify(ci);
  ci.jobs.find(j => j.name.includes('PR 增量')).conclusion = 'skipped';
  assert.equal((await watchPush({ head }, query)).jobs.length, jobs.length);
  ci.jobs[0].conclusion = 'skipped';
  await assert.rejects(watchPush({ head }, query), /未完整通过/);
  ci.jobs[0].conclusion = 'success';
  ci.jobs.pop();
  await assert.rejects(watchPush({ head }, query), /未完整通过/);
});

test('PC 和 H5 的入口与脚本均须匹配容器，拒绝错误备份名', async () => {
  const data = { '/': '<script src="/assets/a.js">', '/m/': '<script src="/m/assets/b.js">',
    '/assets/a.js': 'web', '/m/assets/b.js': 'mobile' };
  const assets = Object.fromEntries(Object.entries(data).map(([path, content]) =>
    [path, createHash('sha256').update(content).digest('hex')]));
  const get = async path => data[path];
  assert.deepEqual(await publicStatus({ assets }, get), ['/assets/a.js', '/m/assets/b.js']);
  data['/m/assets/b.js'] = 'old';
  await assert.rejects(publicStatus({ assets }, get), /不一致/);
  data['/m/'] = data['/'];
  await assert.rejects(publicStatus({ assets }, get), /入口/);
  await assert.rejects(hostStatus(backup, () => '{"healthy":true,"backup":"other"}'), /BACKUP/);
  await assert.rejects(hostStatus('../x'), /文件名/);
});

test('默认只读，远端已有标签时恢复绝不写入，停在主线 CI 失败处', async () => {
  const io = { plan: () => 'plan', refs: () => ({ tags: { [version]: head } }), accept: ({ head }) => head };
  assert.equal(await release({}, io), 'plan');
  assert.equal(await release({ resume: tag, apply: true }, io), head);
  await assert.rejects(release({ version, apply: true }, io), /标签已存在/);
  await assert.rejects(release({ verify: tag, apply: true }, io), /冲突/);
  const state = { head, branch: 'task', base: 'b'.repeat(40), committed: true };
  let writes = 0;
  const fail = { refs: () => ({ tags: {}, latest: '1.2.2', master: head }), state: () => state,
    guard: () => ({ images: {}, master: head }), prepare: () => ({ verified: { tree: 'tree' } }),
    git: cmd => cmd === 'rev-parse' ? head : head + ' ' + state.base, assertCheckout() {},
    ci: () => { throw Error('CI failed'); }, pushTag: () => { writes++; } };
  await assert.rejects(release({ resume: version, apply: true }, fail), /CI failed/);
  assert.equal(writes, 0);
});

test('隔离仓库模拟版本准备、主线推送后中断、继续打标签和重复恢复', async t => {
  const cwd = process.cwd();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quizzy-release-'));
  t.after(() => { process.chdir(cwd); fs.rmSync(root, { recursive: true, force: true }); });
  process.chdir(root);
  git('init', '--bare', '-q', 'remote.git');
  fs.mkdirSync('task');
  process.chdir('task');
  git('init', '-q', '-b', 'topic');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'core.autocrlf', 'false');
  git('remote', 'add', 'origin', path.join(root, 'remote.git'));
  for (const file of ['scripts/check-version.sh', 'docker-compose.prod.yml']) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(path.join(cwd, file), file);
  }
  fs.mkdirSync('quizzy-server');
  fs.writeFileSync('quizzy-server/pom.xml', '    <version>1.2.2-SNAPSHOT</version>\n');
  fs.mkdirSync('quizzy-web');
  const pkg = { name: 'fixture', version: '1.2.2', type: 'module' };
  fs.writeFileSync('quizzy-web/package.json', JSON.stringify(pkg, null, 2) + '\n');
  fs.writeFileSync('quizzy-web/package-lock.json', JSON.stringify({ name: pkg.name, version: pkg.version,
    lockfileVersion: 3, requires: true, packages: { '': { name: pkg.name, version: pkg.version } } }, null, 2) + '\n');
  fs.cpSync('quizzy-web', 'quizzy-mobile', { recursive: true });
  fs.writeFileSync('CHANGELOG.md', '## [Unreleased]\n\n### Fixed\n\n- 修复测试\n\n## [1.2.2] - 2026-01-01\n');
  git('add', '.');
  git('commit', '-qm', 'fixture');
  git('tag', 'v1.2.2');
  git('push', 'origin', 'HEAD:master', 'refs/tags/v1.2.2');
  const refs = () => parseRefs(git('ls-remote', 'origin'));
  const start = refs().master;
  requireHistory(start, start);
  for (const pair of [[start, head], [head, start]]) {
    assert.throws(() => requireHistory(...pair), /git fetch origin master --tags/);
  }
  const io = { refs, state: releaseState, git, checkVersion, assertCheckout, pushTag,
    guard: () => ({ images: {}, master: refs().master }),
    prepare: (opts, state) => prepare(opts, state, () => ({ tree: git('write-tree'), results: [] })),
    ci: () => { throw Error('interrupted'); }, monitor: () => ({}), accept: ({ head }) => ({ head }) };
  const state = releaseState(version, false, refs());
  assert.equal((await prepare({ version }, state)).dryRun, true);
  assert.equal(git('status', '--porcelain'), '');
  fs.writeFileSync('other', 'unrelated');
  assert.throws(() => releaseState(version, true, refs()), /无关改动/);
  fs.unlinkSync('other');
  git('tag', tag);
  assert.throws(() => releaseState(version, true, refs()), /冲突的版本标签/);
  git('tag', '-d', tag);
  fs.cpSync('quizzy-web', 'quizzy-mobile', { recursive: true });
  fs.writeFileSync('CHANGELOG.md', state.expected['CHANGELOG.md']);
  assert.equal(releaseState(version, true, refs()).date, state.date);
  await assert.rejects(release({ resume: tag, apply: true }, io), /interrupted/);
  const pushed = refs().master;
  assert.notEqual(pushed, start);
  assert.equal(refs().tags[version], undefined);
  assert.equal((await release({ resume: tag }, io)).pushed, true);
  io.ci = () => ({ ok: true });
  assert.equal((await release({ resume: tag, apply: true }, io)).head, pushed);
  assert.equal(refs().tags[version], pushed);
  assert.equal((await release({ resume: tag, apply: true }, io)).head, pushed);
  assert.equal(git('rev-list', '--count', 'HEAD'), '2');
  assert.equal(git('status', '--porcelain'), '');
});
