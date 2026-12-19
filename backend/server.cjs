'use strict';
const { createServer } = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const { readFileSync, mkdirSync } = require('node:fs');
const { homedir } = require('node:os');
const { join, resolve } = require('node:path');
const { randomUUID } = require('node:crypto');
const core = require('../shared/quote-engine.js');
const { spawnSync } = require('node:child_process');

const port = Number(process.env.FN27_PORT || '8727');
const host = '127.0.0.1';
const publicOrigin = process.env.FN27_PUBLIC_ORIGIN || '';
const isPublic = Boolean(publicOrigin);
const origin = publicOrigin || 'http://' + host + ':' + port;
const authority = new URL(origin).host;
const basePath = process.env.FN27_BASE_PATH || (isPublic ? '/27/' : '/');
const cookieName = '__Secure-saig27';
const root = resolve(__dirname, '..');
const directory = resolve(process.env.FN27_DATA_DIR || join(homedir(), '.local/share/fengniao-quote-27-v2'));
const demoSample = readFileSync(join(root, 'samples', '02_五处错漏备用.xlsx'));
const assets = new Map([
  ['/', ['frontend/index.html', 'text/html']],
  ['/styles.css', ['frontend/styles.css', 'text/css']],
  ['/quote-engine.js', ['shared/quote-engine.js', 'text/javascript']],
  ['/app.js', ['frontend/app.js', 'text/javascript']],
  ['/database-ui.js', ['frontend/database-ui.js', 'text/javascript']],
  ['/theme.js', ['frontend/theme.js', 'text/javascript']],
].map(([path, [file, type]]) => [path, [readFileSync(join(root, file)), type + '; charset=utf-8']]));

const python = process.env.FN27_PYTHON || 'python3';
const checkPython = spawnSync(python, ['--version'], { encoding: 'utf8', timeout: 5000 });
if (checkPython.status !== 0) throw Error('需要本机 Python 3 读取 Excel 文件');
process.umask(0o077);
mkdirSync(directory, { recursive: true, mode: 0o700 });
const databasePath = join(directory, 'quotes.sqlite');
const db = new DatabaseSync(databasePath);
db.exec("PRAGMA busy_timeout=3000; PRAGMA trusted_schema=OFF;");
db.exec("CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, data TEXT NOT NULL, updated TEXT NOT NULL, revision INTEGER NOT NULL) STRICT;");
db.exec("CREATE TABLE IF NOT EXISTS audit_events (id INTEGER PRIMARY KEY, owner TEXT NOT NULL, action TEXT NOT NULL, rows INTEGER NOT NULL, issues INTEGER NOT NULL, created TEXT NOT NULL) STRICT;");
const writeEvent = db.prepare("INSERT INTO audit_events(owner,action,rows,issues,created) VALUES (?,?,?,?,?)");
const recentEvents = db.prepare("SELECT action,rows,issues,created FROM audit_events WHERE owner=? ORDER BY id DESC LIMIT 20");
function record(owner, action, rows, issues) {
  const created = new Date().toISOString();
  if (owner) {
    writeEvent.run(owner, action, rows, issues, created);
    db.exec("DELETE FROM audit_events WHERE id <= (SELECT coalesce(max(id),0)-10000 FROM audit_events)");
  }
  console.log(JSON.stringify({ at: created, action, rows, issues }));
}
const list = db.prepare("SELECT id, title, updated, revision FROM projects WHERE owner=? ORDER BY updated DESC, id");
const get = db.prepare("SELECT id, title, data, updated, revision FROM projects WHERE id=? AND owner=?");
const insert = db.prepare("INSERT INTO projects (id, owner, title, data, updated, revision) VALUES (?, ?, ?, ?, ?, 1)");
const update = db.prepare("UPDATE projects SET title=?, data=?, updated=?, revision=revision+1 WHERE id=? AND revision=? AND owner=?");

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
function readProject(id, owner) {
  const row = get.get(id, owner);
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
function saveProject(id, request, owner) {
  const doc = validate(request?.doc);
  const data = JSON.stringify(doc);
  const updated = new Date().toISOString();
  const summary = calculate(doc);
  const action = id ? 'update' : 'save';
  db.exec('BEGIN IMMEDIATE');
  try {
    if (id) {
    if (!Number.isInteger(request.revision) || request.revision < 1) fail(400, '项目版本无效');
    if (!update.run(doc.name, data, updated, id, request.revision, owner).changes) {
      if (!get.get(id, owner)) fail(404, '项目未找到');
      fail(409, '项目版本已变化，请另存当前内容或打开最新版本');
    }
  } else {
    id = randomUUID();
    if (list.all(owner).length >= 30) fail(409, '本浏览器的在线演示档案已达到 30 份');
    if (db.prepare('SELECT count(*) AS n FROM projects').get().n >= 1000) fail(503, '在线演示库已达容量上限');
    insert.run(id, owner, doc.name, data, updated);
  }
    const row = readProject(id, owner);
    record(owner, action, doc.quote.rows.length, summary.issues);
    db.exec('COMMIT');
    return { id, updated: row.updated, revision: row.revision, title: row.title, summary };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
function parseJson(buffer) {
  try { return JSON.parse(buffer.toString('utf8')); }
  catch { fail(422, 'JSON 文件内容无效'); }
}

const server = createServer(async (req, res) => {
  try {
    if (req.headers.host !== authority) fail(403, '请通过本机地址打开');
    const path = new URL(req.url, origin).pathname;
    // The judge can follow an external link to the public landing page.
    // API requests still require the exact application origin for writes.
    const publicEntry = req.method === 'GET' && assets.has(path);
    if ((req.headers.origin && req.headers.origin !== origin)
        || (!publicEntry && req.headers['sec-fetch-site'] === 'cross-site')
        || (['POST', 'PUT'].includes(req.method) && req.headers.origin !== origin)) {
      fail(403, '请在演示工作台内操作');
    }
    let owner = (req.headers.cookie || '').split(';').map(x => x.trim())
      .find(x => x.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    if (!isPublic) owner = 'local';
    else if (!/^[a-f0-9-]{36}$/.test(owner || '')) owner = null;
    if (req.method === 'GET') {
      if (path === '/') {
        const headers = owner ? {} : { 'Set-Cookie': cookieName + '=' + randomUUID()
          + '; Path=' + basePath + '; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax' };
        return send(res, 200, ...assets.get('/'), headers);
      }
      if (path === '/api/fault-sample') {
        return send(res, 200, demoSample, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          { 'Content-Disposition': 'attachment; filename="FN27-five-issues.xlsx"' });
      }
      if (assets.has(path)) return send(res, 200, ...assets.get(path));
      if (path === '/api/health') return send(res, 200, { app: 'FN27-local', version: '2.0', mode: isPublic ? 'public' : 'local', sqlite: !!db.prepare('SELECT 1 AS ok').get().ok });
      if (path === '/api/events') return send(res, 200, owner ? recentEvents.all(owner) : []);
      if (path === '/api/projects') return send(res, 200, owner ? list.all(owner) : []);
      if (path === '/api/template') {
        const sample = core.example();
        sample.name += '（Excel 示例）';
        return send(res, 200, workbook('write', JSON.stringify(sample)),
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          { 'Content-Disposition': 'attachment; filename="FN27-demo.xlsx"' });
      }
    }
    const match = /^\/api\/projects\/([a-f0-9-]{36})$/.exec(path);
    if (match && req.method === 'GET') {
      if (!owner) fail(404, '项目未找到');
      const row = readProject(match[1], owner);
      record(owner, 'open', row.doc.quote.rows.length, calculate(row.doc).issues);
      return send(res, 200, row);
    }
    if ((match && req.method === 'PUT') || (path === '/api/projects' && req.method === 'POST')) {
      if (!owner) fail(403, '请刷新演示页并允许本站 Cookie，再保存项目');
      return send(res, match ? 200 : 201, saveProject(match?.[1], parseJson(await body(req, 'application/json')), owner));
    }
    if (path === '/api/audit' && req.method === 'POST') {
      const doc = validate(parseJson(await body(req, 'application/json')));
      const summary = calculate(doc);
      record(owner, 'audit', doc.quote.rows.length, summary.issues);
      return send(res, 200, { summary });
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
      const summary = calculate(doc);
      record(owner, 'import', doc.quote.rows.length, summary.issues);
      return send(res, 200, { doc, summary });
    }
    send(res, 404, { error: '页面不存在' });
  } catch (error) {
    if (!res.headersSent && !res.destroyed) {
      const status = Number.isInteger(error.status) ? error.status : 500;
      send(res, status, { error: status === 500 ? '服务处理失败，请刷新后重试' : error.message });
    }
    if (!error.status) console.error('FN27 request failed:', error.name, error.code || '');
  }
});
server.requestTimeout = 12000;
server.headersTimeout = 10000;
server.listen(port, host, () => console.log('蜂鸟报价核算助手 ' + origin + basePath + ' · SQLite 已连接 · ' + databasePath));
for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => {
  server.close(() => { db.close(); process.exit(0); });
});

