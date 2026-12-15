import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { cli, command } from './preflight.mjs';
import { readRemote, remoteRefs, sha, text, versionOf } from './release-lib.mjs';
import { watchRelease } from './watch-release.mjs';

export async function hostStatus(backup, query = command) {
  if (backup && !/^quizzy-\d{4}-\d\d-\d\d-\d{6}\.sql$/.test(backup)) throw Error('备份文件名无效');
  const input = readFileSync(new URL('./release-probe.py', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  const host = await readRemote('生产只读探测', () => JSON.parse(query('ssh',
    ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=12', 'aliyun', 'python3 -IB -', ...(backup ? [backup] : [])],
    { input })));
  if (host.error || !host.healthy || !host.backup || (backup && host.backup !== backup)) {
    throw Error('生产检查未通过 ' + (host.error || 'BACKUP'));
  }
  return host;
}

function download(path) {
  return readRemote('公网资源 ' + path, () => execFileSync('curl',
    ['--fail', '--silent', '--max-time', '30', '--proto', '=https', 'https://11-2.cn' + path],
    { maxBuffer: 32 * 1024 * 1024, timeout: 35000, windowsHide: true }));
}

export async function publicStatus({ assets }, get = download) {
  return Promise.all(['/', '/m/'].map(async prefix => {
    const html = await get(prefix);
    const entry = html.toString().match(/<script\b[^>]*\bsrc=["']((?:\/m)?\/assets\/[\w.-]+\.js)["']/)?.[1];
    if (!entry?.startsWith(prefix + 'assets/')) throw Error('网页入口异常 ' + prefix);
    const hash = data => createHash('sha256').update(data).digest('hex');
    if (hash(html) !== assets[prefix] || hash(await get(entry)) !== assets[entry]) {
      throw Error('公网资源与在用镜像不一致 ' + prefix);
    }
    return entry;
  }));
}

export async function verifyRelease({ version, head, timeout }, evidence) {
  version = versionOf(version);
  const target = remoteRefs().tags[version];
  if (!target || (head && target !== sha(head))) throw Error('未找到匹配的远端标签');
  const release = evidence || await watchRelease({ tag: 'v' + version, head: target, timeout });
  if (!release.backup || release.head !== target) throw Error('缺少本次部署的备份证据');
  const host = await hostStatus(release.backup);
  if (host.version !== version || host.bytes !== release.bytes) throw Error('主机版本或备份大小不符');
  const client = await publicStatus(host);
  return { release, host, client, restoreTested: false };
}

cli(import.meta.url, { version: text, head: text, timeout: text }, verifyRelease);
