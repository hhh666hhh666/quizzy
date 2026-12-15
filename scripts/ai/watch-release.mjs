import { setTimeout as sleep } from 'node:timers/promises';
import { cli } from './preflight.mjs';
import { checkRun } from './watch-ci.mjs';
import { gh, readRemote, remoteRefs, sha, text, versionOf } from './release-lib.mjs';

export const releaseJobs = ['版本 · tag 与两处对齐', '迁移 · 临时库重放', '镜像 · 构建并推 ACR', '部署 · SSH 到服务器'];
export const stages = [['跑 scripts/check-version.sh'], ['按顺序重放迁移脚本'],
  ['登录 ACR', '构建并推后端镜像', '构建并推前端镜像（PC + 移动端 H5）'],
  ['准备 SSH 凭据', '送 compose 与脚本', '执行部署', '清理私钥']];

// gh 可能丢失步骤名。只接受同一部署任务中目标 SSH 命令的输出，不能跨步骤拼接证据。
function deploymentLines(log, version) {
  const rows = [];
  for (const line of log.split(/\r?\n/)) {
    const fields = /^\uFEFF?([^\t]+)\t([^\t]+)\t(.*)$/.exec(line);
    if (!fields || fields[1] !== releaseJobs[3]) continue;
    const text = fields[3].replace(/^\uFEFF?(?:\d{4}-\d\d-\d\dT[\d:.]+Z )?/, '');
    rows.push({ step: fields[2], text });
  }
  const named = '执行部署';
  const eligible = row => row.step === named || row.step === 'UNKNOWN STEP';
  const group = row => row.text.startsWith('##[group]');
  if (!rows.some(group)) return rows.filter(row => row.step === named).map(row => row.text);

  const command = `"bash /srv/quizzy/compose/scripts/server-deploy.sh '${version}'"`;
  const matches = [];
  for (let i = 0; i < rows.length; i++) {
    if (!eligible(rows[i]) || !rows[i].text.startsWith('##[group]Run ssh ')) continue;
    let found = false;
    let j = i + 1;
    for (; j < rows.length && eligible(rows[j]) && !group(rows[j]); j++) {
      if (rows[j].text === '##[endgroup]') break;
      // gh 将颜色转义码显示为字面量 ^[[ 或原始 ESC 序列。
      const line = rows[j].text.replace(/(?:\^\[|\x1b)\[[\d;]*m/g, '').trim();
      if (line === command) found = true;
    }
    if (!found || rows[j]?.text !== '##[endgroup]' || !eligible(rows[j])) continue;
    const output = [];
    for (j++; j < rows.length && eligible(rows[j]) && !group(rows[j]); j++) output.push(rows[j].text);
    matches.push(output);
  }
  if (matches.length !== 1) throw Error('无法定位唯一的目标版本部署步骤');
  return matches[0];
}

// 仅提取本次部署步骤的受控证据，不打印原始日志。
export function deployEvidence(log, version) {
  const lines = deploymentLines(log, version);
  const start = lines.indexOf('==> 部署 ' + version + '（范围：server web）');
  const db = lines.indexOf('应用数据库账号及库级权限检查通过');
  const dumps = lines.map(s => s.match(/^已导出 \/srv\/quizzy\/backup\/(quizzy-\d{4}-\d\d-\d\d-\d{6}\.sql)（([1-9]\d*) 字节）$/)).filter(Boolean);
  const end = lines.indexOf('已上线版本：' + version + '（记录在 /srv/quizzy/compose/.current-version）');
  if (start < 0 || db <= start || dumps.length !== 1 || lines.indexOf(dumps[0][0]) <= db ||
      end <= lines.indexOf(dumps[0][0])) throw Error('缺少整套部署、账号或唯一备份证据，请核实线上状态，勿重复发布');
  return { backup: dumps[0][1], bytes: Number(dumps[0][2]) };
}

export function checkRelease(run, head, tag) {
  if (run.headSha !== head || run.headBranch !== tag || run.event !== 'push' || run.workflowName !== 'Release') {
    throw Error('发布流水线、标签或提交不匹配');
  }
  if (run.status !== 'completed') return false;
  const failed = run.jobs.filter(j => j.status !== 'completed' || j.conclusion !== 'success');
  const missing = releaseJobs.some((name, i) => {
    const steps = run.jobs.find(j => j.name === name)?.steps ?? [];
    return stages[i].some(n => !steps.some(s => s.name === n && s.conclusion === 'success'));
  });
  if (run.conclusion !== 'success' || failed.length || missing) {
    throw Error(`发布任务缺失或未通过 ${failed.map(j => j.name).join(', ')} ${run.url}`);
  }
  const deploy = run.jobs.find(j => j.name === releaseJobs[3]);
  return deploy;
}

export async function watchPush({ head, tag, timeout = '4800' }, query = gh) {
  sha(head);
  if (!/^[1-9]\d{0,4}$/.test(timeout)) throw Error('超时应为正整数秒');
  const branch = tag ? 'v' + versionOf(tag) : 'master';
  const workflow = tag ? 'release.yml' : 'ci.yml';
  const deadline = Date.now() + Number(timeout) * 1000;
  let last = '', id;
  do {
    if (!id) {
      const runs = await readRemote('工作流列表', () => JSON.parse(query('run', 'list', '--workflow', workflow,
        '--event', 'push', '--branch', branch, '--commit', head, '--json', 'databaseId', '--limit', '2')));
      if (runs.length > 1) throw Error('同一提交匹配多次推送，请人工核对运行记录');
      id = runs[0]?.databaseId;
    }
    let interval = 5;
    if (id) {
      const run = await readRemote('任务状态', () => JSON.parse(query('run', 'view', String(id), '--json',
        'headSha,headBranch,event,workflowName,status,conclusion,jobs,url,attempt')));
      if (run.headBranch !== branch || run.headSha !== head || run.event !== 'push') throw Error('运行对象已变化');
      const current = run.jobs.find(j => j.status === 'in_progress');
      const step = current?.steps?.find(s => s.status === 'in_progress')?.name;
      const stage = [current?.name, step].filter(Boolean).join(' / ') || run.status;
      if (stage !== last) console.error(`${run.url} ${stage}`);
      last = stage;
      if (run.status === 'completed') {
        const result = { head, branch, url: run.url, jobs: run.jobs.map(j => j.name) };
        if (!tag) {
          checkRun(run, head, 'push');
          return result;
        }
        const deploy = checkRelease(run, head, branch);
        const log = await readRemote('部署与备份证据', () =>
          query('run', 'view', '--job', String(deploy.databaseId), '--log'));
        return { ...result, ...deployEvidence(log, versionOf(tag)) };
      }
      interval = current?.name === releaseJobs[2] ? 30 : current?.name === releaseJobs[3] ? 20 : 12;
    }
    await sleep(Math.min(interval * 1000, Math.max(0, deadline - Date.now())));
  } while (Date.now() < deadline);
  throw Error(`等待 ${workflow} 超时，运行号 ${id || '尚未分配'}，请核对远端状态再继续`);
}

export async function watchRelease({ tag, head, timeout }) {
  const version = versionOf(tag);
  const assertTag = () => {
    if (remoteRefs().tags[version] !== sha(head)) throw Error('远端标签与指定提交不一致');
  };
  assertTag();
  const result = await watchPush({ tag: 'v' + version, head, timeout });
  assertTag();
  return result;
}

cli(import.meta.url, { tag: text, head: text, timeout: text }, watchRelease);
