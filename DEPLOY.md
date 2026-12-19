# 安装、部署与复现

## 1. 本机运行

依赖为 Node.js 22.13 或更高版本（内置 SQLite）、Python 3.6 或更高版本、Chrome 等现代浏览器，无需 npm/pip 下载业务依赖。首次运行在指定目录自动初始化项目及操作日志表。

在仓库目录中运行：

```bash
chmod +x deploy.sh
./deploy.sh --check
FN27_PORT=8737 ./deploy.sh
```

另开终端验证：

```bash
curl -fsS http://127.0.0.1:8737/api/health
```

浏览器访问 http://127.0.0.1:8737/ 。运行终端会输出启动和操作记录（仅动作、条数、差异数和时间）。按 Ctrl+C 停止服务。

默认运行 SQLite：`~/.local/share/fengniao-quote-27-v2/quotes.sqlite`。可通过 `FN27_DATA_DIR` 指定独立目录；本仓库 `data/demo.sqlite` 是实际保存的纯虚构示例，不会覆盖运行数据库。复现示例库可先复制到一个空目录的 quotes.sqlite，再配置该目录，原示例库保持可复核。服务重启后打开「项目档案」核验。

## 2. 云端运行（现有 SAIG Nginx /27/ 路由）

先备份线上程序、SQLite、systemd 单元和 Nginx 当前配置，核对生产库完整性。用新版本独立目录或备份可恢复的应用目录部署；保留现有 /var/lib/saig27 运行数据库及 owner 字段。生产进程不使用仓库示例库。

```bash
FN27_PUBLIC_ORIGIN=https://saig.lantian.online \
FN27_BASE_PATH=/27/ FN27_PORT=8727 \
FN27_DATA_DIR=/var/lib/saig27 \
FN27_NODE=/opt/saig27/runtime/bin/node FN27_PYTHON=/usr/bin/python3 \
./deploy.sh
```

现有 `saig27.service` 通过 systemd 的版本覆盖配置，以 `deploy.sh` 启动，监听 127.0.0.1:8727；每次部署设置 WorkingDirectory 与版本对应的 ExecStart。Nginx 的 `location /27/` 使用 `proxy_pass http://127.0.0.1:8727/;` 并传递原 Host，站点证书继续由现有 Nginx 管理。先校验 Nginx 配置，切换批准的版本后重新加载服务。

```bash
systemctl status saig27 --no-pager
journalctl -u saig27 -n 30 --no-pager
curl -fsS https://saig.lantian.online/27/api/health
```

公网现场验收：打开首页，切换主题；导入两个虚构 XLSX，依次核对正常报价和五处错漏；保存、重开，确认日志。另开独立浏览器应看不到上个浏览器的档案。在线版仅允许同源写入，运行数据库不得通过 Nginx 静态公开。

## 3. 停止与回滚

本机 Ctrl+C 或关闭启动终端。云端如验证不通过，停止新服务，恢复前一份已验证的应用与单元环境，重新启动并访问原健康接口。数据库新版本只增加 audit_events 表，已有 projects 行与结构保持兼容。只有发现运行数据受损时才在服务已停止并备份当前数据后恢复数据库快照，以免覆盖后续项目。

## 4. 数据与验收

数据库示例用于评委核验：

```bash
sqlite3 data/demo.sqlite '.tables'
sqlite3 data/demo.sqlite 'SELECT title,revision FROM projects;'
sqlite3 data/demo.sqlite 'PRAGMA integrity_check;'
```

项目保存、更新、打开和后台核算日志可从界面核验。演示及截图必须使用虚构资料，禁止外传历史报价单。
