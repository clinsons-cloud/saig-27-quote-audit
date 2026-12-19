#!/bin/zsh
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd -- "$(dirname -- "$0")"
export FN27_PORT="${FN27_PORT:-8737}"
url="http://127.0.0.1:${FN27_PORT}/"
if /usr/bin/curl -fsS --max-time 1 "${url}api/health" 2>/dev/null | /usr/bin/grep -q '"version":"2.0"'; then
    /usr/bin/open "$url"
    exit 0
fi
./deploy.sh &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true' EXIT
trap 'exit 0' INT TERM
for attempt in {1..60}; do
    kill -0 "$server_pid" 2>/dev/null || exit 1
    if /usr/bin/curl -fsS --max-time 1 "${url}api/health" 2>/dev/null | /usr/bin/grep -q '"version":"2.0"'; then
        /usr/bin/open "$url"
        print '关闭窗口会停止本机服务，SQLite 档案保留。'
        wait "$server_pid"
        exit $?
    fi
    sleep 0.15
done
print '服务未能启动，请查看终端日志。'
exit 1
