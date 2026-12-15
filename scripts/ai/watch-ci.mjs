import { setTimeout as sleep } from 'node:timers/promises';
import { cli, command } from './preflight.mjs';

// 与 ci.yml 的 job.name 一一核对。单独检查运行结论会漏掉 skipped。
export const jobs = [
  '文档 · 链接与引用自检',
  '依赖 · 提交后端快照（填 dependency graph）',
  '依赖 · 已知漏洞（PR 增量）',
  '后端 · Maven 单测',
  '接口 · 契约与数据边界（Testcontainers）',
  '前端 · 类型检查与构建',
  '移动端 · 类型检查与构建（H5）',
  '端到端 · 全栈主链路（Playwright）',
  '镜像 · 后端冒烟构建',
  '镜像 · 前端冒烟构建',
];

export function inspect(pr, head) {
  if (pr.headRefOid !== head) throw Error('PR 提交已变化，请复核新差异');
  if (pr.state !== 'OPEN') throw Error('PR 已关闭或合并');
  const checks = (pr.statusCheckRollup ?? []).filter(c => c.workflowName === 'CI');
  const missing = jobs.filter(name => !checks.some(c => c.name === name));
  const failed = checks.filter(c => c.status === 'COMPLETED' && c.conclusion !== 'SUCCESS');
  if (failed.length) throw Error(failed.map(c => `${c.name} ${c.conclusion} ${c.detailsUrl}`).join('\n'));
  const pending = checks.filter(c => c.status !== 'COMPLETED').map(c => c.name);
  if (missing.length || pending.length) return { pending: [...missing, ...pending] };
  const ids = new Set(checks.map(c => c.detailsUrl?.match(/\/actions\/runs\/(\d+)/)?.[1]));
  if (ids.size !== 1 || ids.has(undefined)) throw Error('无法确定唯一的 CI 运行');
  return { id: [...ids][0] };
}

export function checkRun(run, head, event = 'pull_request') {
  if (run.headSha !== head || run.event !== event || run.workflowName !== 'CI') {
    throw Error('CI 事件、工作流或提交号不匹配');
  }
  if (run.status !== 'completed') return false;
  // 漏洞增量仅针对 PR，主线 push 由 ci.yml 明确跳过。其余任务均须成功。
  const bad = run.jobs.filter(j => j.status !== 'completed' ||
    (j.conclusion !== 'success' && !(event === 'push' && j.name === '依赖 · 已知漏洞（PR 增量）' && j.conclusion === 'skipped')));
  if (run.conclusion !== 'success' || bad.length || jobs.some(name => !run.jobs.some(j => j.name === name))) {
    throw Error(`CI 未完整通过 ${run.url} ${bad.map(j => j.name).join(', ')}`);
  }
  return true;
}

export const watchOptions = { timeout: { type: 'string', default: '1200' } };

export async function watch({ pr, head, timeout = '1200' }, gh = args => JSON.parse(command('gh', args))) {
  if (!/^[1-9]\d*$/.test(pr) || !/^[0-9a-f]{40}$/.test(head) || !/^[1-9]\d{0,4}$/.test(timeout)) {
    throw Error('需要 --pr 编号、--head 完整提交号，--timeout 使用正整数秒');
  }
  const deadline = Date.now() + Number(timeout) * 1000;
  const read = () => inspect(gh(['pr', 'view', String(pr), '--json', 'headRefOid,state,statusCheckRollup']), head);
  let waiting;
  do {
    const state = read();
    waiting = state.pending?.join(', ') || '运行结束';
    if (state.id) {
      const run = gh(['run', 'view', state.id, '--json', 'headSha,event,workflowName,status,conclusion,jobs,url']);
      if (checkRun(run, head) && read().id === state.id) {
        return { head, url: run.url, jobs: run.jobs.map(({ name, conclusion }) => ({ name, conclusion })) };
      }
    }
    await sleep(Math.max(0, Math.min(12000, deadline - Date.now())));
  } while (Date.now() < deadline);
  throw Error('CI 等待超时，仍需核对 ' + waiting);
}

cli(import.meta.url, { ...watchOptions, pr: { type: 'string' }, head: { type: 'string' } }, watch);
