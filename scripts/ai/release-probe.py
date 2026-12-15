"""经 SSH 标准输入运行。只读本站状态，仅输出固定字段，不转发原始配置或错误。"""
import hashlib
import json
import os
import pathlib
import re
import stat
import subprocess
import sys

ROOT = pathlib.Path('/srv/quizzy')
BACKUP = re.compile(r'quizzy-\d{4}-\d\d-\d\d-\d{6}\.sql')


def run(*args):
    return subprocess.check_output(args, stderr=subprocess.DEVNULL, timeout=15)


def require(ok, stage):
    if not ok:
        raise ValueError(stage)


def inspect_backup(directory, expected):
    require(not directory.is_symlink(), 'BACKUP_DIR')
    if expected:
        require(BACKUP.fullmatch(expected), 'BACKUP_NAME')
    else:
        names = sorted(p.name for p in directory.iterdir() if BACKUP.fullmatch(p.name))
        require(names, 'BACKUP_MISSING')
        expected = names[-1]
    path = directory / expected
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as f:
        info = os.fstat(f.fileno())
        require(stat.S_ISREG(info.st_mode) and info.st_uid == os.geteuid()
                and stat.S_IMODE(info.st_mode) == 0o600 and info.st_size > 0, 'BACKUP_MODE')
        require(f.readline(256).startswith(b'-- MySQL dump '), 'BACKUP_HEADER')
        f.seek(max(0, info.st_size - 512))
        require(f.read().rstrip().splitlines()[-1].startswith(b'-- Dump completed on '), 'BACKUP_END')
        return {'backup': expected, 'bytes': info.st_size}


def inspect(expected):
    version = (ROOT / 'compose/.current-version').read_text().strip()
    require(re.fullmatch(r'\d+\.\d+\.\d+', version), 'VERSION')
    script = ROOT / 'compose/scripts/server-app-db.sh'
    require(script.is_file() and not script.is_symlink(), 'ACCOUNT_SETUP')
    run('bash', str(script), '--check')
    require(run('docker', 'inspect', '-f', '{{.State.Health.Status}}', 'quizzy-mysql').strip() == b'healthy', 'MYSQL')
    images = {}
    for service in ('server', 'web'):
        name = 'quizzy-' + service
        fmt = '{{.Config.Image}} {{.Image}} {{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}'
        image, ident, state = run('docker', 'inspect', '-f', fmt, name).decode().split()
        require(image.endswith('/quizzy/' + name + ':' + version) and re.fullmatch(r'sha256:[a-f0-9]{64}', ident), 'IMAGE')
        require(state == ('healthy' if service == 'server' else 'running'), 'HEALTH')
        require(run('docker', 'image', 'inspect', '-f', '{{.Id}}', image).decode().strip() == ident, 'LOCAL_IMAGE')
        images[service] = ident
    run('docker', 'exec', 'quizzy-server', 'curl', '-fsS', '--max-time', '5', '-o', '/dev/null', 'http://127.0.0.1:8080/v3/api-docs')
    assets = {}
    for prefix in ('/', '/m/'):
        def web(path):
            return run('docker', 'exec', 'quizzy-web', 'cat', '/usr/share/nginx/html' + path)
        html = web(prefix + 'index.html')
        entry = re.search(r'<script\b[^>]*\bsrc=["\'](' + re.escape(prefix) + r'assets/[\w.-]+\.js)["\']', html.decode())
        require(entry, 'ENTRY')
        assets[prefix] = hashlib.sha256(html).hexdigest()
        assets[entry[1]] = hashlib.sha256(web(entry[1])).hexdigest()
    return dict(version=version, images=images, assets=assets, healthy=True,
                **inspect_backup(ROOT / 'backup', expected))


if __name__ == '__main__':
    try:
        result = inspect(sys.argv[1] if len(sys.argv) > 1 else None)
    except Exception as error:
        code = error.args[0] if isinstance(error, ValueError) and error.args else ''
        result = {'error': code if re.fullmatch('[A-Z_]+', str(code)) else 'HOST_CHECK'}
    print(json.dumps(result))
