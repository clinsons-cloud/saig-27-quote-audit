#!/bin/zsh
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd -- "$(dirname -- "$0")"
if ! command -v node >/dev/null || ! node -e "require('node:sqlite')" >/dev/null 2>&1; then
    print '需要 Node.js 22.13 或更新版本。'
    exit 1
fi
if ! command -v python3 >/dev/null; then
    print '需要 Python 3，用于读取 Excel。'
    exit 1
fi
url="http://127.0.0.1:${FN27_PORT:-8727}"
if /usr/bin/curl --silent --fail --max-time 1 "$url/api/health" | /usr/bin/grep -q '"app":"FN27-local","sqlite":true'; then
    /usr/bin/open "$url"
    exit 0
fi
node server.cjs &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true' EXIT
trap 'exit 0' INT TERM
for attempt in {1..30}; do
    kill -0 "$server_pid" 2>/dev/null || exit 1
    if /usr/bin/curl --silent --fail --max-time 1 "$url/api/health" | /usr/bin/grep -q '"app":"FN27-local","sqlite":true'; then
        /usr/bin/open "$url"
        print '关闭此窗口会停止本地服务。SQLite 项目档案会保留。'
        wait "$server_pid"
        exit $?
    fi
    sleep 0.15
done
print '本机服务未能启动，请查看终端的错误提示。'
exit 1

