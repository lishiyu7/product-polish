const STORAGE_KEY = 'taskbox-tasks';

const DEFAULT_TASKS = [
  { id: 1, text: '整理本周会议记录' },
  { id: 2, text: '回复合作方邮件' },
  { id: 3, text: '更新发布清单' },
];

function loadStoredTasks() {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return { status: 'error', reason: 'storage', tasks: null };
  }
  if (!raw) return { status: 'empty', tasks: null };

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: 'error', reason: 'parse', tasks: null };
  }
  if (!Array.isArray(parsed)) return { status: 'error', reason: 'structure', tasks: null };

  const ids = new Set();
  const tasks = [];
  let repaired = false;
  let nextId = Date.now();
  for (const task of parsed) {
    if (!task || typeof task !== 'object') {
      return { status: 'error', reason: 'structure', tasks: null };
    }
    if (typeof task.id !== 'string' && typeof task.id !== 'number') {
      return { status: 'error', reason: 'structure', tasks: null };
    }
    if (typeof task.text !== 'string') {
      return { status: 'error', reason: 'structure', tasks: null };
    }
    let id = String(task.id);
    if (!id) return { status: 'error', reason: 'structure', tasks: null };
    if (ids.has(id)) {
      // Duplicate IDs are repairable: keep every task and assign a fresh ID
      // instead of hiding all data behind a recovery screen.
      do {
        nextId += 1;
        id = String(nextId);
      } while (ids.has(id));
      repaired = true;
      tasks.push({ ...task, id: typeof task.id === 'string' ? id : nextId });
    } else {
      tasks.push(task);
    }
    ids.add(id);
  }
  return { status: repaired ? 'repaired' : 'ok', tasks };
}

const stored = loadStoredTasks();

function persistTasks(tasks) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    return true;
  } catch {
    return false;
  }
}

const state = {
  lang: 'zh',
  tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  tasks: stored.tasks || DEFAULT_TASKS.map((task) => ({ ...task })),
  loadError: stored.status === 'error',
  loadErrorReason: stored.reason || null,
  loadRepaired: stored.status === 'repaired',
  exampleBaseline: stored.status === 'empty' ? JSON.stringify(DEFAULT_TASKS) : null,
  exampleMode: stored.status === 'empty',
  savedSnapshot: stored.status === 'ok' ? JSON.stringify(stored.tasks) : '',
  moreOpen: false,
  tzEdited: false,
  dirty: false,
  errorKind: null,
  undoToast: null,
  infoToast: null,
  lastDeleted: null,
  saveFailed: false,
  seedConfirmTimer: null,
  loadResetConfirming: false,
  loadResetFailed: false,
  loadResetArmedAt: 0,
  downloadStarted: false,
  exportFailed: false,
  deleteArmedAt: 0,
  loadResetTimer: null,
  undoTimer: null,
  undoHideTimer: null,
  infoTimer: null,
  infoHideTimer: null,
  confirmTimer: null,
};

const $ = (sel) => document.querySelector(sel);
const content = $('#content');
const list = $('#list');
const empty = $('#empty');
const error = $('#error');
const tzInput = $('#city');
const tzLabel = $('#tz-label');
const noteInput = $('#note');
const tzAuto = $('#city-auto');
const more = $('#more');
const moreToggle = $('#more-toggle');
const undoToast = $('#toast');
const undoText = $('#toast-text');
const undoBtn = $('#toast-undo');
const undoClose = $('#toast-close');
const infoToast = $('#info-toast');
const infoText = $('#info-text');
const countEl = $('#count');
const deleteBtn = $('#delete');
const langBtn = $('#lang');
const saveStatus = $('#save-status');
const seedBtn = $('#seed');
const addBtn = $('#add');
const saveBtn = $('#save');
const dangerZone = $('#danger');
const loadErrorBanner = $('#load-error-banner');
const bannerReset = $('#banner-reset');
const bannerExport = $('#banner-export');
const bannerText = loadErrorBanner.querySelector('p');
const resetAck = $('#reset-ack');
const resetAckText = $('#reset-ack-text');
const infoClose = $('#info-close');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function t(zh, en) {
  return state.lang === 'zh' ? zh : en;
}

function errorText(kind) {
  return kind === 'invalid'
    ? t('无法识别这个时区，请从列表选择。', 'Unknown timezone; pick one from the list.')
    : t(
        '请填写时区，或点击「当前时区」恢复。',
        'Enter a timezone, or click “Current timezone” to restore it.'
      );
}

function validTz(tz) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function tzOffset(tz) {
  try {
    const parts = new Intl.DateTimeFormat('en', {
      timeZone: tz,
      timeZoneName: 'shortOffset',
    }).formatToParts(new Date());
    return parts.find((part) => part.type === 'timeZoneName')?.value || '';
  } catch {
    return '';
  }
}

function updateTzLabel() {
  const tz = tzInput.value.trim();
  tzLabel.classList.remove('invalid');
  if (!tz) {
    tzLabel.textContent = '';
    return;
  }
  if (!validTz(tz)) {
    tzLabel.textContent = t('无法识别这个时区', 'Unknown timezone');
    tzLabel.classList.add('invalid');
    return;
  }
  tzLabel.textContent = `${tz} · ${tzOffset(tz)}`;
}

function renderUndoToast() {
  if (!state.undoToast) return;
  undoText.textContent = state.undoToast.render();
  undoBtn.hidden = !state.undoToast.undo;
  undoClose.hidden = !!state.undoToast.undo;
}

function renderInfoToast() {
  if (!state.infoToast) return;
  infoText.textContent = state.infoToast.render();
}

function applyLang() {
  document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
  document.title = state.lang === 'zh' ? 'Taskbox — 任务清单' : 'Taskbox — Task list';
  for (const el of document.querySelectorAll('[data-zh][data-en]')) {
    el.textContent = el.dataset[state.lang];
  }
  for (const btn of list.querySelectorAll('.row-remove')) {
    btn.textContent = t('删除', 'Delete');
    btn.setAttribute('aria-label', t('删除这条任务', 'Delete this task'));
  }
  langBtn.textContent = state.lang === 'zh' ? 'EN' : '中';
  langBtn.setAttribute('aria-label', t('切换语言', 'Switch language'));
  tzAuto.setAttribute('aria-label', t('使用当前时区', 'Use current timezone'));
  tzInput.placeholder = t('例如：Asia/Shanghai', 'e.g. Asia/Shanghai');

  if (!state.tzEdited && tzInput.value !== state.tz) {
    tzInput.value = state.tz;
  }
  refreshChip();
  updateTzLabel();

  updateDeleteLabel();
  updateSeedLabel();
  updateLoadResetLabel();
  updateMoreLabel();
  updateCount();
  updateEmpty();
  updateSaveStatus();
  renderUndoToast();
  renderInfoToast();

  if (!error.hidden) {
    error.textContent = errorText(state.errorKind || 'empty');
  }
  updateLoadErrorText();
  updateResetAck();
  infoClose.setAttribute('aria-label', t('关闭', 'Close'));
}

function loadErrorReasonText() {
  switch (state.loadErrorReason) {
    case 'duplicate':
      return t('两条任务编号相同', 'two tasks share an ID');
    case 'structure':
      return t('本地任务数据已损坏', 'the saved tasks are malformed');
    case 'parse':
      return t('保存的任务数据已损坏，暂时无法读取', 'the saved task data is damaged and cannot be read');
    default:
      return t('浏览器里的本站数据无法读取', 'this site’s browser data cannot be read');
  }
}

function updateLoadErrorText() {
  if (state.loadResetFailed) {
    const backup = state.exportFailed
      ? t('原始数据仍无法读取，尚未备份。', 'The raw data is still unreadable; nothing is backed up.')
      : state.downloadStarted
        ? t('已发起下载，请确认文件已保存。', 'Download started; confirm the file is saved.')
        : t('原始数据尚未备份。', 'The raw data is not backed up.');
    bannerText.textContent = t(
      `无法清除本地数据。${backup} 可重试下载；或打开浏览器设置 → 隐私与安全 → 网站设置，找到本站并清除数据后刷新。`,
      `Could not clear local data. ${backup} Retry the download; or open browser settings → Privacy → Site settings, find this site, clear its data, and reload.`
    );
    return;
  }

  if (state.exportFailed) {
    bannerText.textContent = t(
      `本地数据读取失败（${loadErrorReasonText()}），当前无法读取原始数据，尚未备份。请检查存储权限后重试下载。`,
      `Could not read local data (${loadErrorReasonText()}). The raw data is unreadable right now, so nothing is backed up. Check storage permissions and retry the download.`
    );
    return;
  }

  if (state.downloadStarted) {
    bannerText.textContent = t(
      '已发起下载（仅用于排查）。请确认下载栏中的文件已保存；确认前仍视为尚未备份。',
      'Download started (for diagnosis only). Confirm the file is saved in your downloads; until then it still counts as not backed up.'
    );
    return;
  }

  bannerText.textContent = t(
    `本地数据读取失败（${loadErrorReasonText()}）。可先下载原始数据（仅用于排查，应用内不能自动恢复），再重置本地数据。`,
    `Could not read local data (${loadErrorReasonText()}). Download the raw data first (for diagnosis only; it cannot be restored in-app), then reset.`
  );
}

function updateResetAck() {
  resetAckText.textContent = state.downloadStarted
    ? t('我已确认原始数据文件已保存', 'I have confirmed the raw data file is saved')
    : t(
        '我了解原始数据未备份，重置将永久删除',
        'I understand the raw data is not backed up; reset deletes it permanently'
      );
  bannerReset.disabled = !resetAck.checked;
}

function updateExportLabel() {
  const zh = state.exportFailed
    ? '重试下载原始数据'
    : state.downloadStarted
      ? '重新下载原始数据'
      : '下载原始数据';
  const en = state.exportFailed
    ? 'Retry raw data download'
    : state.downloadStarted
      ? 'Download raw data again'
      : 'Download raw data';
  bannerExport.dataset.zh = zh;
  bannerExport.dataset.en = en;
  bannerExport.textContent = state.lang === 'zh' ? zh : en;
}

function setLang(lang) {
  if (lang === state.lang) return;
  state.lang = lang;

  if (reduceMotion) {
    applyLang();
    return;
  }

  content.classList.add('is-swapping');
  window.setTimeout(() => {
    applyLang();
    requestAnimationFrame(() => content.classList.remove('is-swapping'));
  }, 120);
}

function refreshChip() {
  tzAuto.classList.toggle('is-on', tzInput.value.trim() === state.tz);
}

function row(task, { enter = false } = {}) {
  const li = document.createElement('li');
  li.className = 'row' + (enter ? ' enter' : '');
  li.dataset.id = String(task.id);

  const text = document.createElement('span');
  text.className = 'row-text';
  text.textContent = task.text;

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'row-remove';
  remove.textContent = t('删除', 'Delete');
  remove.setAttribute('aria-label', t('删除这条任务', 'Delete this task'));
  remove.addEventListener('click', () => removeTask(task.id));

  li.append(text, remove);
  return li;
}

function renderAll() {
  list.replaceChildren(...state.tasks.map((task) => row(task)));
  updateCount();
  updateEmpty();
}

function updateCount() {
  countEl.textContent = state.loadError ? '—' : String(state.tasks.length);
}

function updateEmpty() {
  addBtn.disabled = state.loadError;
  saveBtn.disabled = state.loadError;
  deleteBtn.disabled = state.loadError;
  dangerZone.classList.toggle('disabled', state.loadError);

  const dangerSummary = dangerZone.querySelector('summary');
  dangerSummary.tabIndex = state.loadError ? -1 : 0;
  dangerSummary.setAttribute('aria-disabled', String(state.loadError));
  if (state.loadError) dangerZone.open = false;

  for (const el of [tzInput, tzAuto, moreToggle, noteInput, $('#clear')]) {
    el.disabled = state.loadError;
  }
  if (state.loadError) {
    state.moreOpen = false;
    more.hidden = true;
    moreToggle.setAttribute('aria-expanded', 'false');
    loadErrorBanner.hidden = false;
    list.hidden = true;
    empty.hidden = true;
    return;
  }
  loadErrorBanner.hidden = true;
  const isEmpty = state.tasks.length === 0;
  empty.hidden = !isEmpty;
  list.hidden = isEmpty;
}

function clearError() {
  error.hidden = true;
  error.textContent = '';
  state.errorKind = null;
  tzInput.classList.remove('invalid');
  tzInput.removeAttribute('aria-invalid');
  tzAuto.classList.remove('is-action');
}

function showError(kind = 'empty') {
  state.errorKind = kind;
  error.hidden = false;
  error.textContent = errorText(kind);
  tzInput.classList.add('invalid');
  tzInput.setAttribute('aria-invalid', 'true');
  tzAuto.classList.add('is-action');
  tzInput.focus();
}

function updateSaveStatus() {
  if (state.loadError) {
    saveStatus.textContent = t('本地数据读取失败', 'Could not read local data');
    saveStatus.classList.add('dirty', 'error');
    saveBtn.textContent = t('保存', 'Save');
    return;
  }

  const clean = JSON.stringify(state.tasks) === state.savedSnapshot;
  const isExample =
    state.exampleBaseline != null && JSON.stringify(state.tasks) === state.exampleBaseline;
  state.exampleMode = isExample;

  if (state.saveFailed && clean) {
    state.saveFailed = false;
    if (state.infoToast?.kind === 'error') hideInfoToast();
  }

  saveBtn.textContent = state.saveFailed
    ? t('重试保存', 'Retry save')
    : t('保存', 'Save');

  if (state.saveFailed) {
    saveStatus.textContent = t('保存失败 · 本地存储不可用', 'Save failed · local storage unavailable');
    saveStatus.classList.add('dirty', 'error');
    return;
  }

  saveStatus.classList.remove('error');

  if (isExample) {
    saveStatus.classList.add('dirty');
    saveStatus.textContent = t('示例内容，尚未保存', 'Example content, not saved');
    return;
  }

  state.dirty = !clean;
  saveStatus.textContent = state.loadRepaired && !clean
    ? t('重复编号已修复 · 有未保存更改', 'Duplicate IDs repaired · unsaved')
    : clean
      ? t('已保存', 'Saved')
      : t('有未保存更改', 'Unsaved changes');
  saveStatus.classList.toggle('dirty', !clean);
}

function markDirty() {
  resetDeleteConfirm();
  updateSaveStatus();
  if (state.infoToast?.kind === 'saved') hideInfoToast();
}

function hideSeedWarning() {
  if (state.infoToast?.kind === 'seed-blocked') hideInfoToast();
}

function addTask() {
  if (state.loadError) {
    showInfoToast(() => t('请先重置本地数据。', 'Reset local data first.'), 'error');
    return;
  }

  const zone = tzInput.value.trim();
  if (!zone) {
    showError('empty');
    return;
  }
  if (!validTz(zone)) {
    showError('invalid');
    return;
  }

  clearError();

  const note = noteInput.value.trim();
  const city = (zone.split('/').pop() || zone).replace(/_/g, ' ');
  const task = {
    id: Date.now(),
    text: note || t(`${city} · 新任务`, `${city} · New task`),
  };

  state.tasks.unshift(task);
  list.prepend(row(task, { enter: true }));
  noteInput.value = '';
  updateCount();
  updateEmpty();
  markDirty();
}

function showUndoToast(render, undo, timeout = 5000) {
  clearTimeout(state.undoTimer);
  clearTimeout(state.undoHideTimer);
  state.undoToast = { render, undo };
  renderUndoToast();
  undoToast.hidden = false;
  requestAnimationFrame(() => undoToast.classList.add('show'));
  state.undoTimer = window.setTimeout(hideUndoToast, timeout);
}

function hideUndoToast() {
  clearTimeout(state.undoTimer);
  clearTimeout(state.undoHideTimer);
  undoToast.classList.remove('show');
  state.undoHideTimer = window.setTimeout(() => {
    undoToast.hidden = true;
    state.undoToast = null;
    state.lastDeleted = null;
    hideSeedWarning();
    resetSeedConfirm();
  }, reduceMotion ? 0 : 160);
}

function showInfoToast(render, kind = 'info') {
  clearTimeout(state.infoTimer);
  clearTimeout(state.infoHideTimer);
  state.infoToast = { render, kind };
  renderInfoToast();
  infoToast.classList.toggle('error', kind === 'error');
  infoToast.hidden = false;
  requestAnimationFrame(() => infoToast.classList.add('show'));
  state.infoTimer = window.setTimeout(hideInfoToast, kind === 'error' ? 8000 : 3000);
}

function hideInfoToast() {
  clearTimeout(state.infoTimer);
  clearTimeout(state.infoHideTimer);
  infoToast.classList.remove('show');
  state.infoHideTimer = window.setTimeout(() => {
    infoToast.hidden = true;
    state.infoToast = null;
  }, reduceMotion ? 0 : 160);
}

function clearUndo() {
  state.lastDeleted = null;
  hideSeedWarning();
  resetSeedConfirm();
  hideUndoToast();
}

function removeTask(id) {
  if (state.loadError) return;

  const index = state.tasks.findIndex((task) => task.id === id);
  if (index === -1) return;

  clearUndo();

  const prev = state.tasks[index - 1];
  const next = state.tasks[index + 1];
  const [task] = state.tasks.splice(index, 1);
  markDirty();
  state.lastDeleted = {
    tasks: [task],
    index,
    prevId: prev?.id ?? null,
    nextId: next?.id ?? null,
  };

  const li = list.querySelector(`[data-id="${id}"]`);
  if (li) {
    li.classList.add('exit');
    window.setTimeout(() => li.remove(), reduceMotion ? 0 : 150);
  }

  updateCount();
  window.setTimeout(updateEmpty, reduceMotion ? 0 : 150);
  showUndoToast(() => t('已删除 1 条', 'Deleted 1 task'), undoDelete);
}

function undoDelete() {
  if (!state.lastDeleted) return;
  hideSeedWarning();
  resetSeedConfirm();
  const { tasks, index, prevId, nextId } = state.lastDeleted;
  let insertAt = Math.min(index, state.tasks.length);
  if (nextId != null) {
    const found = state.tasks.findIndex((task) => String(task.id) === String(nextId));
    if (found !== -1) insertAt = found;
  } else if (prevId != null) {
    const found = state.tasks.findIndex((task) => String(task.id) === String(prevId));
    if (found !== -1) insertAt = found + 1;
  }

  state.tasks.splice(insertAt, 0, ...tasks);
  state.lastDeleted = null;
  markDirty();

  const restored = new Set(tasks.map((task) => String(task.id)));
  renderAll();
  const restoredRows = [...list.querySelectorAll('.row')].filter((li) =>
    restored.has(li.dataset.id)
  );
  if (restoredRows.length === 1) {
    restoredRows[0].classList.add('restored');
  } else {
    // Cap the total stagger at ~240ms so a long list never waits seconds.
    const step = Math.min(30, Math.floor(240 / Math.max(1, restoredRows.length)));
    restoredRows.forEach((li, index) => {
      li.style.animationDelay = `${index * step}ms`;
      li.classList.add('enter');
    });
  }

  hideUndoToast();
  showUndoToast(() => t('已撤销', 'Undone'), null, 3000);
}

function updateDeleteLabel() {
  deleteBtn.textContent = deleteBtn.classList.contains('confirming')
    ? t('再次点击确认删除', 'Click again to confirm')
    : t('删除全部', 'Delete all');
}

function resetDeleteConfirm() {
  clearTimeout(state.confirmTimer);
  deleteBtn.classList.remove('confirming');
  updateDeleteLabel();
}

function updateSeedLabel() {
  seedBtn.textContent = seedBtn.classList.contains('confirming')
    ? t('放弃撤销并载入示例？再点一次', 'Discard undo and load? Click again')
    : t('载入示例', 'Load examples');
}

function resetSeedConfirm() {
  clearTimeout(state.seedConfirmTimer);
  seedBtn.classList.remove('confirming');
  updateSeedLabel();
}

function deleteAll() {
  if (state.loadError) {
    showInfoToast(() => t('请先重置本地数据。', 'Reset local data first.'), 'error');
    return;
  }

  resetSeedConfirm();
  if (!state.tasks.length) {
    showInfoToast(() => t('没有可删除的任务', 'No tasks to delete'));
    return;
  }

  if (!deleteBtn.classList.contains('confirming')) {
    deleteBtn.classList.add('confirming');
    updateDeleteLabel();
    state.deleteArmedAt = Date.now();
    state.confirmTimer = window.setTimeout(resetDeleteConfirm, 3000);
    return;
  }

  // A fast double click should not skip reading the confirmation.
  if (Date.now() - state.deleteArmedAt < 600) {
    showInfoToast(() =>
      t('确认过快，请稍后再点一次', 'Too quick; please click again in a moment')
    );
    return;
  }

  clearTimeout(state.confirmTimer);
  resetDeleteConfirm();
  clearUndo();

  const removed = state.tasks.slice();
  state.tasks = [];
  markDirty();
  state.lastDeleted = { tasks: removed, index: 0 };

  for (const li of list.querySelectorAll('.row')) {
    li.classList.add('exit');
  }

  window.setTimeout(() => {
    renderAll();
  }, reduceMotion ? 0 : 150);

  updateCount();
  window.setTimeout(updateEmpty, reduceMotion ? 0 : 150);
  showUndoToast(
    () => t(`已删除 ${removed.length} 条`, `Deleted ${removed.length} tasks`),
    undoDelete
  );
}

function seed() {
  if (state.lastDeleted) {
    if (!seedBtn.classList.contains('confirming')) {
      seedBtn.classList.add('confirming');
      updateSeedLabel();
      state.seedConfirmTimer = window.setTimeout(resetSeedConfirm, 3000);
      return;
    }
    clearTimeout(state.seedConfirmTimer);
    resetSeedConfirm();
    clearUndo();
  }

  resetSeedConfirm();
  hideInfoToast();
  state.tasks = [
    { id: Date.now() + 1, text: t('整理本周会议记录', 'Tidy this week’s meeting notes') },
    { id: Date.now() + 2, text: t('回复合作方邮件', 'Reply to the partner email') },
    { id: Date.now() + 3, text: t('更新发布清单', 'Update the release checklist') },
  ];
  state.exampleBaseline = JSON.stringify(state.tasks);
  markDirty();
  renderAll();
  suppressHover();
  for (const li of list.querySelectorAll('.row')) li.classList.add('enter');
}

function suppressHover() {
  list.classList.add('no-hover');
  const off = () => {
    list.classList.remove('no-hover');
    list.removeEventListener('pointermove', off);
  };
  list.addEventListener('pointermove', off, { once: true });
}

function toggleMore() {
  state.moreOpen = !state.moreOpen;
  more.hidden = !state.moreOpen;
  moreToggle.setAttribute('aria-expanded', String(state.moreOpen));
  updateMoreLabel();
  if (state.moreOpen) noteInput.focus();
}

function updateMoreLabel() {
  moreToggle.textContent = state.moreOpen
    ? t('收起选项', 'Fewer options')
    : t('更多选项', 'More options');
}

function updateLoadResetLabel() {
  const base = state.loadResetFailed
    ? t('重试清除本地数据', 'Retry clearing local data')
    : t('重置本地数据', 'Reset local data');

  bannerReset.textContent = state.loadResetConfirming
    ? state.downloadStarted
      ? t(
          '请确认下载栏中的原始数据文件已保存。删除本地数据并恢复示例？再点一次',
          'Confirm the raw data file is saved in your downloads. Delete local data and restore examples? Click again'
        )
      : t(
          '原始数据尚未备份，重置将永久删除。再点一次',
          'Raw data is not backed up; reset deletes it for good. Click again'
        )
    : base;
}

function resetLocalData() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    state.loadResetFailed = true;
    updateLoadErrorText();
    updateLoadResetLabel();
    return;
  }
  try {
    sessionStorage.setItem('taskbox-reset', '1');
  } catch {
    // ignore
  }
  location.reload();
}

function exportRawData() {
  let raw = '';
  try {
    raw = localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    raw = '';
  }

  if (!raw) {
    state.exportFailed = true;
    state.downloadStarted = false;
    resetAck.checked = false;
    updateLoadErrorText();
    updateExportLabel();
    updateResetAck();
    showInfoToast(
      () =>
        t(
          '未能读取原始数据，尚未备份。',
          'Could not read the raw data; nothing was backed up.'
        ),
      'error'
    );
    return;
  }

  const blob = new Blob([raw], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'taskbox-raw-data.json';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);

  state.exportFailed = false;
  state.downloadStarted = true;
  resetAck.checked = false;
  updateLoadErrorText();
  updateExportLabel();
  updateLoadResetLabel();
  updateResetAck();
  showInfoToast(() =>
    t(
      '已开始下载原始数据（仅用于排查）。请确认文件已保存，再重置。',
      'Raw data download started (for diagnosis only). Confirm the file is saved before resetting.'
    )
  );
}

function requestLoadReset() {
  if (!resetAck.checked) {
    showInfoToast(() =>
      t('请先勾选确认项，再重置本地数据。', 'Check the confirmation box before resetting.')
    );
    resetAck.focus();
    return;
  }

  if (!state.loadResetConfirming) {
    state.loadResetConfirming = true;
    state.loadResetArmedAt = Date.now();
    updateLoadResetLabel();
    state.loadResetTimer = window.setTimeout(() => {
      state.loadResetConfirming = false;
      updateLoadResetLabel();
    }, 3000);
    return;
  }

  // Ignore a fast second click / tap so the warning cannot be skipped.
  if (Date.now() - state.loadResetArmedAt < 600) {
    showInfoToast(() =>
      t('确认过快，请稍后再点一次', 'Too quick; please click again in a moment')
    );
    return;
  }

  clearTimeout(state.loadResetTimer);
  state.loadResetConfirming = false;
  updateLoadResetLabel();
  resetLocalData();
}

function save() {
  if (state.loadError) {
    showInfoToast(
      () =>
        t(
          '本地数据读取失败：先重置本地数据，避免覆盖旧数据。',
          'Local data could not be read; reset it before saving to avoid overwriting.'
        ),
      'error'
    );
    return;
  }

  if (persistTasks(state.tasks)) {
    state.saveFailed = false;
    state.exampleMode = false;
    state.exampleBaseline = null;
    state.loadRepaired = false;
    state.savedSnapshot = JSON.stringify(state.tasks);
    updateSaveStatus();
    showInfoToast(() => t('已保存', 'Saved'), 'saved');
  } else {
    state.saveFailed = true;
    updateSaveStatus();
    showInfoToast(
      () =>
        t(
          '保存失败：本地存储不可用（可能空间不足、权限受限或隐私模式）。请释放空间、检查权限，或退出隐私窗口后重试。',
          'Save failed: local storage unavailable (out of space, blocked, or private mode). Free space, check permissions, or leave private mode, then retry.'
        ),
      'error'
    );
  }
}

function resetForm() {
  tzInput.value = state.tz;
  noteInput.value = '';
  state.tzEdited = false;
  refreshChip();
  updateTzLabel();
  clearError();
  tzInput.focus();
}

function useCurrentTz() {
  tzInput.value = state.tz;
  state.tzEdited = false;
  refreshChip();
  updateTzLabel();
  clearError();
  tzInput.focus();
}

langBtn.addEventListener('click', () => setLang(state.lang === 'zh' ? 'en' : 'zh'));
$('#add').addEventListener('click', addTask);
$('#save').addEventListener('click', save);
$('#clear').addEventListener('click', resetForm);
$('#delete').addEventListener('click', deleteAll);
$('#seed').addEventListener('click', seed);
moreToggle.addEventListener('click', toggleMore);
tzAuto.addEventListener('click', useCurrentTz);
bannerReset.addEventListener('click', requestLoadReset);
bannerExport.addEventListener('click', exportRawData);
resetAck.addEventListener('change', updateResetAck);
infoClose.addEventListener('click', hideInfoToast);

window.addEventListener('beforeunload', (event) => {
  if (state.loadError || state.exampleMode) return;
  if (state.dirty || state.saveFailed) {
    event.preventDefault();
    event.returnValue = '';
  }
});

undoBtn.addEventListener('click', () => {
  const undo = state.undoToast?.undo;
  if (undo) undo();
  else hideUndoToast();
});
undoClose.addEventListener('click', hideUndoToast);

tzInput.addEventListener('input', () => {
  clearError();
  state.tzEdited = tzInput.value.trim() !== state.tz;
  refreshChip();
  updateTzLabel();
});

tzInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') addTask();
});

tzInput.value = state.tz;
refreshChip();
updateTzLabel();
applyLang();
renderAll();

let resetFlag = false;
try {
  resetFlag = sessionStorage.getItem('taskbox-reset') === '1';
  sessionStorage.removeItem('taskbox-reset');
} catch {
  resetFlag = false;
}
if (resetFlag) {
  showInfoToast(() =>
    t('本地数据已重置，当前显示示例', 'Local data reset; showing examples')
  );
}
if (state.loadRepaired) {
  showInfoToast(() =>
    t(
      '检测到重复编号，已自动修复并保留全部任务。保存后写入本地数据。',
      'Duplicate IDs found and repaired; all tasks were kept. Save to keep the fix.'
    )
  );
}
