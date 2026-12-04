const state = {
  lang: 'zh',
  tasks: [
    { id: 1, text: '整理本周会议记录' },
    { id: 2, text: '回复合作方邮件' },
    { id: 3, text: '更新发布清单' },
  ],
};

const $ = (sel) => document.querySelector(sel);
const list = $('#list');
const empty = $('#empty');
const error = $('#error');

function render() {
  list.textContent = '';
  for (const task of state.tasks) {
    const li = document.createElement('li');
    li.className = 'row';

    const text = document.createElement('span');
    text.className = 'row-text';
    text.textContent = task.text;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'row-remove';
    remove.textContent = state.lang === 'zh' ? '删除' : 'Delete';
    remove.addEventListener('click', () => {
      state.tasks = state.tasks.filter((t) => t.id !== task.id);
      render();
    });

    li.append(text, remove);
    list.append(li);
  }

  empty.hidden = state.tasks.length > 0;
  empty.textContent = '';
}

function setLang(lang) {
  state.lang = lang;
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  for (const el of document.querySelectorAll('[data-zh][data-en]')) {
    el.textContent = el.dataset[lang];
  }
  $('#lang').textContent = lang === 'zh' ? 'EN' : '中';
  render();
}

function addTask() {
  const city = $('#city');
  const note = $('#note');

  if (!city.value.trim()) {
    city.classList.add('invalid');
    error.hidden = false;
    error.textContent = state.lang === 'zh' ? '请填写城市' : 'Please enter a city';
    return;
  }

  city.classList.remove('invalid');
  error.hidden = true;

  const text = note.value.trim() || `${city.value.trim()} · 新任务`;
  state.tasks.unshift({ id: Date.now(), text });
  note.value = '';
  render();
}

function deleteAll() {
  state.tasks = [];
  render();
}

function clearForm() {
  $('#city').value = '';
  $('#note').value = '';
  $('#city').classList.remove('invalid');
  error.hidden = true;
}

$('#add').addEventListener('click', addTask);
$('#delete').addEventListener('click', deleteAll);
$('#clear').addEventListener('click', clearForm);
$('#lang').addEventListener('click', () => setLang(state.lang === 'zh' ? 'en' : 'zh'));

render();
