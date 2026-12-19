'use strict';
const { createServer } = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const { readFileSync, mkdirSync } = require('node:fs');
const { homedir } = require('node:os');
const { join, resolve } = require('node:path');
const { randomUUID } = require('node:crypto');
const { runInNewContext } = require('node:vm');
const { spawnSync } = require('node:child_process');

const port = Number(process.env.FN27_PORT || '8727');
const host = '127.0.0.1';
const authority = host + ':' + port;
const origin = 'http://' + authority;
const directory = resolve(process.env.FN27_DATA_DIR || join(homedir(), '.local/share/fengniao-quote-27'));
const source = readFileSync(join(__dirname, '报价工作台.html'), 'utf8');
const client = readFileSync(join(__dirname, 'database-ui.js'), 'utf8');
const coreCode = source.split('<script>')[1].split('const $=id=>')[0];
const core = runInNewContext(coreCode + '; ({ parseLocal, example, audit, fillRow, fmt })');
const page = source
  .replace("connect-src 'none'", "connect-src 'self'")
  .replace(/<\/body>/, '<script src="/database-ui.js"></script></body>')
  .replace("script-src 'unsafe-inline'", "script-src 'self' 'unsafe-inline'");

const python = process.env.FN27_PYTHON || 'python3';
const checkPython = spawnSync(python, ['--version'], { encoding: 'utf8', timeout: 5000 });
if (checkPython.status !== 0) throw Error('需要本机 Python 3 读取 Excel 文件');
process.umask(0o077);
mkdirSync(directory, { recursive: true, mode: 0o700 });
const databasePath = join(directory, 'quotes.sqlite');
const db = new DatabaseSync(databasePath);
db.exec("PRAGMA busy_timeout=3000; PRAGMA trusted_schema=OFF;");
db.exec("CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, title TEXT NOT NULL, data TEXT NOT NULL, updated TEXT NOT NULL, revision INTEGER NOT NULL) STRICT;");
const list = db.prepare("SELECT id, title, updated, revision FROM projects ORDER BY updated DESC, id");
const get = db.prepare("SELECT id, title, data, updated, revision FROM projects WHERE id=?");
const insert = db.prepare("INSERT INTO projects (id, title, data, updated, revision) VALUES (?, ?, ?, ?, 1)");
const update = db.prepare("UPDATE projects SET title=?, data=?, updated=?, revision=revision+1 WHERE id=? AND revision=?");

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
function send(res, status, data, type = 'application/json; charset=utf-8', headers = {}) {
  res.writeHead(status, {
    'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', ...headers,
  });
  res.end(type.startsWith('application/json') ? JSON.stringify(data) : data);
}
async function body(req, mime) {
  if ((req.headers['content-type'] || '').split(';')[0] !== mime) fail(415, '文件格式不支持');
  const maxSize = 4 * 1024 * 1024;
  if (Number(req.headers['content-length']) > maxSize) fail(413, '文件须小于或等于 4 MB');
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > maxSize) fail(413, '文件须小于或等于 4 MB');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
function workbook(action, input) {
  const result = spawnSync(python, [join(__dirname, 'xlsx_io.py'), action], {
    input, timeout: 5000, maxBuffer: 4 * 1024 * 1024,
  });
  if (result.status === 0) return result.stdout;
  if (result.status === 2) fail(422, JSON.parse(result.stdout.toString()).error);
  fail(500, '本机 Excel 处理失败，请检查 Python 3');
}
function validate(doc) {
  try { return core.parseLocal(JSON.stringify(doc)); }
  catch (error) {
    const message = error.name === 'TypeError' ? '项目文件字段不完整' : error.message;
    fail(422, message);
  }
}
function readProject(id) {
  const row = get.get(id);
  if (!row) fail(404, '项目未找到');
  const { data, ...meta } = row;
  return { ...meta, doc: JSON.parse(data) };
}
function calculate(doc) {
  const result = core.audit(doc);
  return {
    base: core.fmt(result.calc.base),
    tax: core.fmt(result.calc.tax),
    total: core.fmt(result.calc.total),
    upper: result.calc.upper,
    issues: result.issues.length,
  };
}
function saveProject(id, request) {
  const doc = validate(request?.doc);
  const data = JSON.stringify(doc);
  const updated = new Date().toISOString();
  const summary = calculate(doc);
  if (id) {
    if (!Number.isInteger(request.revision) || request.revision < 1) fail(400, '项目版本无效');
    if (!update.run(doc.name, data, updated, id, request.revision).changes) {
      fail(get.get(id) ? 409 : 404, '项目版本已变化，请另存当前内容或打开最新版本');
    }
  } else {
    id = randomUUID();
    insert.run(id, doc.name, data, updated);
  }
  const row = readProject(id);
  return { id, updated: row.updated, revision: row.revision, title: row.title, summary };
}
function parseJson(buffer) {
  try { return JSON.parse(buffer.toString('utf8')); }
  catch { fail(422, 'JSON 文件内容无效'); }
}

const server = createServer(async (req, res) => {
  try {
    if (req.headers.host !== authority) fail(403, '请通过本机地址打开');
    if ((req.headers.origin && req.headers.origin !== origin)
        || (req.headers['sec-fetch-site'] === 'cross-site')
        || (['POST', 'PUT'].includes(req.method) && req.headers.origin !== origin)) {
      fail(403, '仅接受本机工作台操作');
    }
    const path = new URL(req.url, origin).pathname;
    if (req.method === 'GET') {
      if (path === '/') return send(res, 200, page, 'text/html; charset=utf-8');
      if (path === '/database-ui.js') return send(res, 200, client, 'text/javascript; charset=utf-8');
      if (path === '/api/health') return send(res, 200, { app: 'FN27-local', sqlite: !!db.prepare('SELECT 1 AS ok').get().ok });
      if (path === '/api/projects') return send(res, 200, list.all());
      if (path === '/api/template') {
        const sample = core.example();
        sample.name += '（Excel 示例）';
        return send(res, 200, workbook('write', JSON.stringify(sample)),
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          { 'Content-Disposition': 'attachment; filename="FN27-demo.xlsx"' });
      }
    }
    const match = /^\/api\/projects\/([a-f0-9-]{36})$/.exec(path);
    if (match && req.method === 'GET') return send(res, 200, readProject(match[1]));
    if ((match && req.method === 'PUT') || (path === '/api/projects' && req.method === 'POST')) {
      return send(res, match ? 200 : 201, saveProject(match?.[1], parseJson(await body(req, 'application/json'))));
    }
    if (path === '/api/import' && req.method === 'POST') {
      let doc;
      if ((req.headers['content-type'] || '').startsWith('application/json')) {
        doc = validate(parseJson(await body(req, 'application/json')));
      } else {
        const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        const raw = parseJson(workbook('read', await body(req, mime)));
        // 先验证独立依据，再从它生成报价。手填值与实际报价可独立保留。
        const generated = !raw.quote.rows.length;
        const checked = validate(raw);
        if (generated) checked.quote.rows = checked.basis.points.map(point => core.fillRow(checked.basis, point));
        doc = validate(checked);
      }
      return send(res, 200, { doc, summary: calculate(doc) });
    }
    send(res, 404, { error: '页面不存在' });
  } catch (error) {
    if (!res.headersSent && !res.destroyed) {
      const status = Number.isInteger(error.status) ? error.status : 500;
      send(res, status, { error: status === 500 ? '服务处理失败，请检查程序和数据库' : error.message });
    }
    if (!error.status) console.error('FN27 request failed:', error.name, error.code || '');
  }
});
server.requestTimeout = 12000;
server.headersTimeout = 10000;
server.listen(port, host, () => console.log('蜂鸟报价核算助手 ' + origin + ' · SQLite 已连接'));
for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => {
  server.close(() => { db.close(); process.exit(0); });
});

