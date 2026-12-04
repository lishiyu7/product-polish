const CITY_BY_TZ = {
  'Asia/Shanghai': { zh: '上海', en: 'Shanghai' },
  'Asia/Tokyo': { zh: '东京', en: 'Tokyo' },
  'Asia/Seoul': { zh: '首尔', en: 'Seoul' },
  'Asia/Singapore': { zh: '新加坡', en: 'Singapore' },
  'America/New_York': { zh: '纽约', en: 'New York' },
  'America/Los_Angeles': { zh: '洛杉矶', en: 'Los Angeles' },
  'Europe/London': { zh: '伦敦', en: 'London' },
  'Europe/Paris': { zh: '巴黎', en: 'Paris' },
  'Europe/Berlin': { zh: '柏林', en: 'Berlin' },
  'Australia/Sydney': { zh: '悉尼', en: 'Sydney' },
};

function inferCity() {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  const hit = CITY_BY_TZ[tz];
  if (hit) return hit;
  const name = (tz.split('/').pop() || '').replace(/_/g, ' ');
  return { zh: name || '未知', en: name || 'Unknown' };
}

const inferred = inferCity();

const state = {
  lang: 'zh',
  tasks: [
    { id: 1, text: '整理本周会议记录' },
    { id: 2, text: '回复合作方邮件' },
    { id: 3, text: '更新发布清单' },
  ],
  moreOpen: false,
  cityEdited: false,
  undo: null,
  toastTimer: null,
  confirmTimer: null,
  lastDeleted: null,
};

const $ = (sel) => document.querySelector(sel);
const content = $('#content');
const list = $('#list');
const empty = $('#empty');
const error = $('#error');
const cityInput = $('#city');
const noteInput = $('#note');
const cityAuto = $('#city-auto');
const more = $('#more');
const moreToggle = $('#more-toggle');
const toast = $('#toast');
const toastText = $('#toast-text');
const toastUndo = $('#toast-undo');
const countEl = $('#count');
const deleteBtn = $('#delete');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function t(zh, en) {
  return state.lang === 'zh' ? zh : en;
}

function applyLang() {
  document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
  for (const el of document.querySelectorAll('[data-zh][data-en]')) {
    el.textContent = el.dataset[state.lang];
  }
  $('#lang').textContent = state.lang === 'zh' ? 'EN' : '中';

  if (!state.cityEdited && cityInput.value !== inferred[state.lang]) {
    cityInput.value = inferred[state.lang];
  }

  resetDeleteConfirm();
  updateMoreLabel();
  updateCount();
  updateEmpty();

  if (!error.hidden) {
    error.textContent = t('请填写城市，或使用自动识别的城市。', 'Enter a city, or use the detected one.');
  }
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
  countEl.textContent = String(state.tasks.length);
}

function updateEmpty() {
  const isEmpty = state.tasks.length === 0;
  empty.hidden = !isEmpty;
  list.hidden = isEmpty;
}

function clearError() {
  error.hidden = true;
  error.textContent = '';
  cityInput.classList.remove('invalid');
  cityInput.removeAttribute('aria-invalid');
}

function addTask() {
  const city = cityInput.value.trim();
  if (!city) {
    error.hidden = false;
    error.textContent = t('请填写城市，或使用自动识别的城市。', 'Enter a city, or use the detected one.');
    cityInput.classList.add('invalid');
    cityInput.setAttribute('aria-invalid', 'true');
    cityInput.focus();
    return;
  }

  clearError();

  const note = noteInput.value.trim();
  const task = {
    id: Date.now(),
    text: note || t(`${city} · 新任务`, `${city} · New task`),
  };

  state.tasks.unshift(task);
  list.prepend(row(task, { enter: true }));
  noteInput.value = '';
  updateCount();
  updateEmpty();
}

function removeTask(id) {
  const index = state.tasks.findIndex((task) => task.id === id);
  if (index === -1) return;

  const [task] = state.tasks.splice(index, 1);
  state.lastDeleted = { tasks: [task], index };

  const li = list.querySelector(`[data-id="${id}"]`);
  if (li) {
    li.classList.add('exit');
    window.setTimeout(() => li.remove(), reduceMotion ? 0 : 150);
  }

  updateCount();
  window.setTimeout(updateEmpty, reduceMotion ? 0 : 150);
  showToast(t('已删除 1 条', 'Deleted 1 task'), undoDelete);
}

function undoDelete() {
  if (!state.lastDeleted) return;
  const { tasks, index } = state.lastDeleted;
  state.tasks.splice(index, 0, ...tasks);
  state.lastDeleted = null;
  renderAll();
  showToast(t('已撤销', 'Undone'));
}

function resetDeleteConfirm() {
  clearTimeout(state.confirmTimer);
  deleteBtn.classList.remove('confirming');
  deleteBtn.textContent = t('删除全部', 'Delete all');
}

function deleteAll() {
  if (!state.tasks.length) {
    showToast(t('没有可删除的任务', 'No tasks to delete'));
    return;
  }

  if (!deleteBtn.classList.contains('confirming')) {
    deleteBtn.classList.add('confirming');
    deleteBtn.textContent = t('再次点击确认删除', 'Click again to confirm');
    state.confirmTimer = window.setTimeout(resetDeleteConfirm, 3000);
    return;
  }

  clearTimeout(state.confirmTimer);
  resetDeleteConfirm();

  const removed = state.tasks.slice();
  state.tasks = [];
  state.lastDeleted = { tasks: removed, index: 0 };

  for (const li of list.querySelectorAll('.row')) {
    li.classList.add('exit');
  }

  window.setTimeout(() => {
    renderAll();
  }, reduceMotion ? 0 : 150);

  updateCount();
  window.setTimeout(updateEmpty, reduceMotion ? 0 : 150);
  showToast(t(`已删除 ${removed.length} 条`, `Deleted ${removed.length} tasks`), undoDelete);
}

function seed() {
  state.tasks = [
    { id: Date.now() + 1, text: t('整理本周会议记录', 'Tidy this week’s meeting notes') },
    { id: Date.now() + 2, text: t('回复合作方邮件', 'Reply to the partner email') },
    { id: Date.now() + 3, text: t('更新发布清单', 'Update the release checklist') },
  ];
  renderAll();
  for (const li of list.querySelectorAll('.row')) li.classList.add('enter');
}

function showToast(message, undo) {
  clearTimeout(state.toastTimer);
  toastText.textContent = message;
  state.undo = undo || null;
  toastUndo.hidden = !undo;
  toast.hidden = false;
  requestAnimationFrame(() => toast.classList.add('show'));
  state.toastTimer = window.setTimeout(hideToast, 5000);
}

function hideToast() {
  clearTimeout(state.toastTimer);
  toast.classList.remove('show');
  window.setTimeout(() => {
    toast.hidden = true;
    state.undo = null;
  }, reduceMotion ? 0 : 160);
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

function save() {
  showToast(t('已保存', 'Saved'));
}

function clearForm() {
  cityInput.value = '';
  noteInput.value = '';
  state.cityEdited = true;
  cityAuto.hidden = true;
  clearError();
  cityInput.focus();
}

$('#lang').addEventListener('click', () => setLang(state.lang === 'zh' ? 'en' : 'zh'));
$('#add').addEventListener('click', addTask);
$('#save').addEventListener('click', save);
$('#clear').addEventListener('click', clearForm);
$('#delete').addEventListener('click', deleteAll);
$('#seed').addEventListener('click', seed);
moreToggle.addEventListener('click', toggleMore);

toastUndo.addEventListener('click', () => {
  const undo = state.undo;
  hideToast();
  if (undo) undo();
});

cityInput.addEventListener('input', () => {
  clearError();
  const isAuto = cityInput.value.trim() === inferred[state.lang];
  state.cityEdited = !isAuto;
  cityAuto.hidden = !isAuto;
});

cityInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') addTask();
});

cityInput.value = inferred[state.lang];
cityAuto.hidden = false;
applyLang();
renderAll();
