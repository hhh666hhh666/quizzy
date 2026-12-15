#!/usr/bin/env bash
# 宿主只渲染示例编排。容器内用临时凭据和 Docker 替身，不接触实际业务环境。
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $# == 0 ]]; then
  export APP_VERSION=fixture ACR_REGISTRY=example.invalid ACR_NAMESPACE=test
  export MYSQL_ROOT_PASSWORD=host-only QUIZZY_JWT_SECRET=unused-in-test MYSQL_DATABASE=quizzy
  compose() { docker compose --env-file deploy/.env.cloud.example -f docker-compose.prod.yml config --format json; }
  if QUIZZY_DB_PASSWORD='' compose >/dev/null 2>&1; then exit 1; fi
  QUIZZY_DB_PASSWORD=app-only compose | "${PYTHON:-python3}" -c '
import json,sys
s=json.load(sys.stdin)["services"]
e=s["server"]["environment"]
assert e["SPRING_DATASOURCE_USERNAME"]=="quizzy_service"
assert e["SPRING_DATASOURCE_PASSWORD"]=="app-only"
assert "host-only" not in str(s["server"]) and "app-only" not in str(s["web"])
assert s["mysql"]["environment"]["MYSQL_ROOT_PASSWORD"]=="host-only"
'
  scripts="$PWD/scripts"
  if command -v cygpath >/dev/null; then scripts=$(cygpath -m "$scripts"); fi
  docker run --rm --network none -v "$scripts:/src/scripts:ro" python:3.12-slim bash /src/scripts/test-app-db.sh deploy
  name="quizzy-test-db-$$"
  docker run -d --network none --name "$name" -e MYSQL_ROOT_PASSWORD -v "$scripts:/src/scripts:ro" mysql:8 >/dev/null
  trap 'docker rm -f "$name" >/dev/null' EXIT
  docker exec "$name" bash /src/scripts/test-app-db.sh mysql
  exit
fi

[[ -f /.dockerenv && $PWD == /src && ( $1 == deploy || $1 == mysql ) ]]
export SERVER_ROOT=/tmp/test-site ENV_FILE=/tmp/test-site/.env
export COMPOSE_FILE=/tmp/test-site/compose.yml VERSION_FILE=/tmp/test-site/version
mkdir -m 700 "$SERVER_ROOT"
cd "$SERVER_ROOT"
umask 077
touch "$COMPOSE_FILE"
printf 'MYSQL_ROOT_PASSWORD=host-only\nMYSQL_DATABASE=quizzy\nQUIZZY_DB_PASSWORD=\n' >.env
export PATH="$SERVER_ROOT:$PATH"
deny() {
  if "$@" >result 2>&1; then echo '操作未按预期被拒绝' >&2; exit 1; fi
  if grep -Eq 'host-only|[a-f0-9]{64}' result; then echo '输出含凭据' >&2; exit 1; fi
}
account() { bash /src/scripts/server-app-db.sh "$@"; }

if [[ $1 == mysql ]]; then
  [[ $MYSQL_ROOT_PASSWORD == host-only ]]
  root() { MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot "$@"; }
  for i in {1..90}; do
    if [[ $(cat /proc/1/comm) == mysqld ]] && root -e 'SELECT 1' >/dev/null 2>&1; then break; fi
    sleep 1
  done
  cat >docker <<'EOF'
#!/bin/bash
set -eu
while [[ $1 != quizzy-mysql ]]; do shift; done
shift
[[ $* != *host-only* && $* != *"$MYSQL_PWD"* ]]
exec "$@"
EOF
  chmod +x docker
  deny account --provision
  root -e 'CREATE DATABASE quizzy; CREATE DATABASE unrelated'
  deny account --check
  deny account --provision extra
  chmod 644 .env
  deny account --provision
  chmod 600 .env
  account --provision
  deny account --provision
  [[ $(stat -c %a .env) == 600 ]]
  account --check
  app() {
    MYSQL_PWD="$(sed -n 's/^QUIZZY_DB_PASSWORD=//p' .env)" mysql --protocol=tcp -h127.0.0.1 -uquizzy_service quizzy "$@"
  }
  app -e 'CREATE TABLE example(id INT); INSERT INTO example VALUES (1)'
  deny app -e 'DROP TABLE example'
  deny app -e 'USE unrelated'
  deny app -e 'SELECT COUNT(*) FROM mysql.user'
  cp .env good
  sed -i 's/^QUIZZY_DB_PASSWORD=.*/QUIZZY_DB_PASSWORD=/' .env
  deny account --check
  sed -i "s/^QUIZZY_DB_PASSWORD=.*/QUIZZY_DB_PASSWORD=$(printf '%064d' 1)/" .env
  deny account --check
  cp good .env
  echo MYSQL_DATABASE=unrelated >>.env
  deny account --check
  cp good .env
  root -e "CREATE USER 'quizzy_service'@'localhost'"
  deny account --check
  root -e "DROP USER 'quizzy_service'@'localhost'; GRANT REPLICATION SLAVE ON *.* TO 'quizzy_service'@'%'"
  deny account --check
  root -e "REVOKE REPLICATION SLAVE ON *.* FROM 'quizzy_service'@'%'; GRANT SELECT ON unrelated.* TO 'quizzy_service'@'%'"
  deny account --check
  root -e "REVOKE SELECT ON unrelated.* FROM 'quizzy_service'@'%'; CREATE ROLE 'extra'; GRANT 'extra' TO 'quizzy_service'@'%'"
  deny account --check
  root -e "REVOKE 'extra' FROM 'quizzy_service'@'%'"
  account --check
  umask 000
  BACKUP_DIR="$SERVER_ROOT/backup" bash /src/scripts/backup-mysql.sh >/dev/null
  grep -q 'INSERT INTO `example`' backup/*.sql
  [[ $(stat -c %a backup/*.sql) == 600 ]]
  root -e 'DELETE FROM quizzy.example'
  root < backup/*.sql
  [[ $(app -Nse 'SELECT id FROM example') == 1 ]]
  echo 'MySQL 专用账号与管理员备份隔离通过'
  exit
fi

# 模拟部署与回退，拒绝任何未预期的容器操作。
export fixture_pw
fixture_pw=$(printf '%064d' 1)
sed -i "s/QUIZZY_DB_PASSWORD=/QUIZZY_DB_PASSWORD=$fixture_pw/" .env
echo "BACKUP_DIR=$SERVER_ROOT/backup" >> .env
printf '#!/bin/sh\nexit 0\n' >curl
cat >docker <<'MOCK'
#!/bin/bash
set -eu
env_server() {
  printf 'SPRING_DATASOURCE_USERNAME=%s\nSPRING_DATASOURCE_PASSWORD=%s\nSPRING_DATASOURCE_URL=jdbc:mysql://mysql:3306/quizzy?useSSL=false\n' "$1" "$2"
}
case "$*" in
  ps\ *) echo quizzy-mysql ;;
  inspect\ *'json .Config.Env'*) env_server "${LIVE_USER:-quizzy_service}" "$fixture_pw" | python3 -c 'import json,sys;print(json.dumps(sys.stdin.read().splitlines()))' ;;
  inspect\ *) echo healthy ;;
  compose\ *"config --format json")
    env_server "${PLAN_USER:-quizzy_service}" "${PLAN_PW:-$fixture_pw}" | python3 -c 'import json,sys;print(json.dumps({"services":{"server":{"environment":dict(x.split("=",1) for x in sys.stdin.read().splitlines())}}}))' ;;
  compose\ *" pull "*) echo pull >>"$SERVER_ROOT/events" ;;
  compose\ *" up -d --no-deps "*) args="$*";echo "up ${args##*--no-deps }" >>"$SERVER_ROOT/events" ;;
  compose\ version|compose\ *" version"|compose\ *" ps"|exec\ *" curl "*) ;;
  exec\ *" mysqldump "*)
    [[ $MYSQL_PWD == host-only && $* != *host-only* ]]
    [[ $(stat -Lc %a /proc/$$/fd/1) == 600 ]]
    case "${DUMP_RESULT:-ok}" in
      error) echo partial; exit 1 ;;
      empty) exit 0 ;;
      truncated) echo partial; exit 0 ;;
    esac
    echo backup >>"$SERVER_ROOT/events";echo 'SELECT 1;'; echo '-- Dump completed on fixture' ;;
  exec\ *'mysql --no-defaults'*'-uroot'*) printf '1\t1\n1\n' ;;
  exec\ *'mysql --no-defaults'*'-uquizzy_service'*)
    [[ $MYSQL_PWD == "$fixture_pw" && ${NO_LOGIN:-0} == 0 ]]
    cat <<'GRANTS'
quizzy_service@%
GRANT USAGE ON *.* TO `quizzy_service`@`%`
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, INDEX, ALTER ON `quizzy`.* TO `quizzy_service`@`%`
GRANTS
    ;;
  *) exit 2 ;;
esac
MOCK
# 显式控制时间，确保同秒冲突和独立部署均可复现。
printf '#!/bin/sh\necho "2026-12-15-00000$SECOND"\n' >date
export SECOND=1
chmod +x docker curl date
umask 000
for mode in error empty truncated; do
  deny env DUMP_RESULT="$mode" bash /src/scripts/backup-mysql.sh
  [[ -z $(ls -A backup) ]]
done
# 只读探测仅接触容器内的测试文件，不依赖真实 SSH / Docker。
python3 -IB - <<'PY'
import runpy, tempfile
from pathlib import Path
probe = runpy.run_path('/src/scripts/ai/release-probe.py')['inspect_backup']
with tempfile.TemporaryDirectory() as temp:
    directory = Path(temp)
    backup = directory / 'quizzy-2026-12-15-000000.sql'
    data = b'-- MySQL dump 10.13\n-- Dump completed on fixture\n'
    for mode, content, valid in [(0o644, data, False), (0o600, data[:20], False), (0o600, data, True)]:
        backup.write_bytes(content)
        backup.chmod(mode)
        try:
            result = probe(directory, backup.name)
        except ValueError:
            assert not valid
        else:
            assert valid and result == probe(directory, None) and result['bytes'] == len(data)
PY
echo old >version
deploy=/src/scripts/server-deploy.sh
rollback=/src/scripts/server-rollback.sh
for bad in PLAN_USER=root PLAN_PW=wrong NO_LOGIN=1; do
  deny env "$bad" bash "$rollback" 1.9.0
done
deny env LIVE_USER=root bash "$deploy" 1.9.0 web
[[ ! -e events && $(<version) == old ]]
deny env LIVE_USER=root bash "$deploy" 1.9.0 server
[[ $(<version) == old ]]
first=backup/quizzy-2026-12-15-000001.sql
[[ $(stat -c %a "$first") == 600 ]]
inode=$(stat -c %i "$first")
deny bash /src/scripts/backup-mysql.sh
[[ $(stat -c %i "$first") == "$inode" && $(ls -A backup | wc -l) == 1 ]]
export SECOND=2
: >events
bash "$deploy" 1.9.0 server >/dev/null
printf 'backup\npull\nup server\n' | cmp - events
: >events
export SECOND=3
bash "$rollback" v1.9.0 >/dev/null
printf 'backup\npull\nup server web\n' | cmp - events
echo '部署、单端切换与回退检查通过'
