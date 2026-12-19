'use strict';
const publicMode = location.protocol === 'https:';
let savedProject = null;
let pendingImport = null;
let saveBusy = false;
const localStatus = document.createElement('span');
localStatus.className = 'db-status';
localStatus.setAttribute('role', 'status');
$('kicker').after(localStatus);

function updateStorageStatus() {
  localStatus.dataset.dirty = String(changed());
  if (saveBusy) {
    localStatus.textContent = '正在保存到演示数据库…';
  } else if (!savedProject) {
    localStatus.textContent = '当前报价尚未存入数据库';
  } else if (changed()) {
    localStatus.textContent = '有未保存的修改 · 当前数据库版本 ' + savedProject.revision;
  } else {
    localStatus.textContent = '已存入演示 SQLite · 版本 ' + savedProject.revision
      + ' · ' + new Date(savedProject.updated).toLocaleString('zh-CN');
  }
}

const oldRender = renderButtons;
renderButtons = function () {
  oldRender();
  $('kicker').innerHTML = $('kicker').innerHTML.replace('　·　未导出', '');
  for (const el of $('tools').querySelectorAll('button')) {
    el.disabled = saveBusy || (silent && el.dataset.act !== 'help');
  }
  updateStorageStatus();
};

const originalCommitBasis = commitBase;
commitBase = function (sync) {
  const creating = draft.fresh;
  if (creating && changed() && !window.confirm('新建项目会离开当前未保存的修改，是否继续？')) return;
  originalCommitBasis(sync);
  if (creating && !pop.open) {
    savedProject = null;
    past = [];
    next = [];
    lastData = '';
    draw();
  }
};

set('offline', icon('shield') + 'SQLite 数据库');
set('tools', button('db-projects', '项目档案', 'folder') +
  button('db-events', '操作日志', 'doc') +
  button('db-import', '导入文件', 'doc') +
  button('db-save', '保存项目', 'save', 'primary') +
  button('print', '<span class="wideText">打印</span>', 'print', '', 'aria-label="打印报价"'));
set('safety', icon('lock') + (publicMode ? '此浏览器的在线档案独立保存' : '数据保存在本机 SQLite') + ' · 现场只用虚构报价，历史报价不得上传');

async function endpoint(path, options) {
  const response = await fetch(path, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '操作未完成');
  return result;
}
function canSwitch() {
  if (saveBusy) { toast('请等当前保存完成'); return false; }
  return !changed() || window.confirm('当前修改尚未保存，是否离开？');
}
function setWorkspace(doc, meta, needsSave = false) {
  savedProject = meta;
  state = doc;
  lastData = needsSave ? '' : JSON.stringify(doc);
  past = [];
  next = [];
  tab = 0;
  closeModalIfOpen();
  draw();
  window.scrollTo(0, 0);
}
function closeModalIfOpen() {
  if (pop.open) closeModal();
}
async function saveToDatabase(copyProject = false) {
  if (saveBusy || silent) return;
  const dataAtClick = JSON.stringify(state);
  const target = copyProject ? null : savedProject;
  saveBusy = true;
  renderButtons();
  try {
    const meta = await endpoint(target ? 'api/projects/' + target.id : 'api/projects', {
      method: target ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doc: JSON.parse(dataAtClick), revision: target?.revision }),
    });
    savedProject = meta;
    lastData = dataAtClick;
    closeModalIfOpen();
    toast('SQLite 已保存 · 版本 ' + meta.revision + ' · 含税合计 ' + meta.summary.total + ' 元');
  } catch (error) {
    if (pop.open) modalError(error.message);
    else openModal('项目未保存', '<p>' + esc(error.message) + '</p>');
  } finally {
    saveBusy = false;
    renderButtons();
  }
}

async function projectList() {
  openModal(publicMode ? '此浏览器的项目档案' : '本机项目档案', '<p id="db-jobs">正在读取 SQLite…</p>',
    button('db-export', '导出 JSON') + button('db-copy', '另存当前为新项目', 'save'));
  const holder = $('db-jobs');
  try {
    const items = await endpoint('api/projects');
    if ($('db-jobs') !== holder) return;
    if (!items.length) { holder.textContent = '数据库还没有项目。录入或导入后点击「保存项目」。'; return; }
    holder.outerHTML = '<div class="db-list">' + items.map(item =>
      button('db-open', esc(item.title) + '<small>版本 ' + item.revision + ' · '
        + esc(new Date(item.updated).toLocaleString('zh-CN')) + '</small>', '', '', 'data-id="' + esc(item.id) + '"')
    ).join('') + '</div>';
  } catch (error) {
    if ($('db-jobs') === holder) holder.textContent = error.message;
  }
}
async function reopenProject(id) {
  if (!canSwitch()) return;
  const holder = pop.querySelector('.db-list');
  try {
    const meta = await endpoint('api/projects/' + id);
    if (!holder?.isConnected) return;
    setWorkspace(meta.doc, meta);
    toast('已从 SQLite 打开项目 · 版本 ' + meta.revision);
  } catch (error) {
    if (holder?.isConnected) modalError(error.message);
  }
}
function importDialog() {
  pendingImport = null;
  openModal('导入文件', '<p>支持本工具的 Excel 工作簿和旧版导出的 FN27 JSON。Excel 按工作表和表头读取，模板内有虚构示例。请勿导入真实报价或个人资料。</p>'
    + '<div class="db-links"><a href="api/template" download>下载正常示例 Excel</a> <a href="api/fault-sample" download>下载五处错漏示例</a></div>'
    + '<p class="hint">已有表格可把列复制到模板。请粘贴数值。税率按百分数填写，例如 6 表示 6%。待核报价留空时，按点位和价格表生成。</p>'
    + '<input id="db-file" type="file" accept=".xlsx,.json" aria-label="选择 Excel 或 JSON">'
    + '<div id="db-import-result" role="status" class="helpBox" hidden></div>',
    button('close', '取消') + button('db-use-import', '载入工作台', 'check', 'primary', 'id="db-use" disabled'));
}
async function readImport(input) {
  const currentFile = input.files[0];
  const info = $('db-import-result');
  const apply = $('db-use');
  pendingImport = null;
  apply.disabled = true;
  modalError('');
  info.hidden = true;
  if (!currentFile) return;
  const smallName = currentFile.name.toLowerCase();
  const type = smallName.endsWith('.xlsx') ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    : smallName.endsWith('.json') ? 'application/json' : '';
  if (!type) return modalError('请选择 .xlsx 或本工具导出的 .json 文件');
  if (currentFile.size > 4 * 1024 * 1024) return modalError('文件须小于或等于 4 MB');
  info.hidden = false;
  info.textContent = '正在解析虚构样例…';
  const stillSelected = () => $('db-file') === input && input.files[0] === currentFile;
  try {
    const result = await endpoint('api/import', {
      method: 'POST', body: currentFile, headers: { 'Content-Type': type },
    });
    if (!stillSelected()) return;
    pendingImport = result.doc;
    info.textContent = result.doc.name + ' · ' + result.doc.quote.rows.length + ' 条报价'
      + ' · 含税合计 ' + result.summary.total + ' 元 · ' + result.summary.issues + ' 处差异';
    apply.disabled = false;
  } catch (error) {
    if (!stillSelected()) return;
    info.hidden = true;
    modalError(error.message);
  }
}
function exportOffline() {
  const previousMarker = lastData;
  save(); // 原有快速 JSON 导出依旧兼容离线工具
  lastData = previousMarker;
  closeModalIfOpen();
  renderButtons();
}

document.addEventListener('change', event => {
  if (event.target.id === 'db-file') readImport(event.target);
});
document.addEventListener('click', event => {
  const target = event.target.closest('button[data-act]');
  if (!target || target.disabled) return;
  const action = target.dataset.act;
  if (action === 'reveal') {
    const doc = JSON.parse(JSON.stringify(state));
    endpoint('api/audit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(doc) })
      .catch(error => toast('后台复核未完成：' + error.message));
  }
  if (action === 'help') {
    event.stopImmediatePropagation();
    openModal('使用说明', '<h3>录入和核算</h3><p>可新建报价，也可导入 Excel 模板或旧版 JSON。点位清单和价格表是独立依据，报价修改即时重算。</p>'
      + '<h3>保存与恢复</h3><p>确认内容后点击「保存项目」。项目写入 SQLite，重开可从「项目档案」打开。在线版以浏览器 Cookie 区分档案，需保留时请导出 JSON。多个窗口编辑同一项目时，旧版本不能覆盖新版本。</p>'
      + '<h3>现场查错</h3><p>点「现场改单」，完成后点击「显示核对结果」。打印可另存 PDF。演示只用虚构数据。</p>');
    return;
  }
  if (action === 'reset' || action === 'try') {
    event.stopImmediatePropagation();
    const trial = action === 'try';
    ask(trial ? '载入五处错漏示例？' : '恢复虚构示例？',
      '当前页面将切换到新示例。已经存入 SQLite 的版本可以从项目档案打开。',
      '打开示例', () => {
        if (canSwitch()) setWorkspace(trial ? disturbed(example()) : example(), null);
      });
    return;
  }
  if (!action.startsWith('db-')) return;
  event.stopImmediatePropagation();
  if (action === 'db-projects') projectList();
  if (action === 'db-events') showEvents();
  if (action === 'db-import') importDialog();
  if (action === 'db-save') saveToDatabase();
  if (action === 'db-copy') saveToDatabase(true);
  if (action === 'db-open') reopenProject(target.dataset.id);
  if (action === 'db-export') exportOffline();
  if (action === 'db-use-import' && pendingImport && canSwitch()) setWorkspace(pendingImport, null, true);
}, true);

renderButtons();


async function showEvents() {
  openModal('SQLite 操作日志', '<p id="db-event-list">正在读取后台记录…</p>');
  const holder = $('db-event-list');
  try {
    const entries = await endpoint('api/events');
    if ($('db-event-list') !== holder) return;
    const labels = { import: '导入核算', audit: '后台复核', save: '保存项目', update: '更新项目', open: '打开档案' };
    if (!entries.length) { holder.textContent = '暂无后台操作记录。请导入或保存一个虚构项目。'; return; }
    holder.outerHTML = '<div class="event-list">' + entries.map(entry =>
      '<div class="event-row"><strong>' + esc(labels[entry.action] || entry.action) + '</strong>'
      + '<span>' + entry.rows + ' 项 · ' + entry.issues + ' 处差异</span><small>'
      + esc(new Date(entry.created).toLocaleString('zh-CN')) + '</small></div>').join('') + '</div>';
  } catch (error) {
    if ($('db-event-list') === holder) holder.textContent = error.message;
  }
}
