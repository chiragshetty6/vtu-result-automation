'use strict';

const $ = id => document.getElementById(id);
const CAPTCHA_LENGTH = 6;

const state = { view: 'exam', session: { status: 'idle', students: [] }, subjects: null, semesters: [], fetched: 0, file: null, busy: false };

function say(message, type = 'info') {
  $('message').hidden = !message;
  $('message').textContent = message || '';
  $('message').dataset.type = type;
}

async function api(url, options = {}) {
  if (options.json) {
    options = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(options.json) };
  }
  const res = await fetch(url, options).catch(() => { throw new Error('The app is not running. Start it again and reload this page.'); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
  return data;
}

const attempt = fn => async (...args) => {
  try { await fn(...args); } catch (err) { say(err.message, 'error'); }
};

const fetchedCount = () => state.session.students.filter(s => s.status === 'fetched').length;

async function show(view) {
  state.view = view;
  say('');
  for (const section of document.querySelectorAll('main section')) section.hidden = section.id !== `view-${view}`;
  for (const button of document.querySelectorAll('#steps button')) button.toggleAttribute('aria-current', button.dataset.view === view);
  if (view === 'fetch') renderFetch();
  if (view === 'subjects' && (!state.subjects || state.fetched !== fetchedCount())) await loadSubjects();
}

function updateSteps() {
  const has = { fetch: state.session.status !== 'idle', subjects: fetchedCount() > 0, download: Boolean(state.file) };
  for (const button of document.querySelectorAll('#steps button')) {
    button.disabled = has[button.dataset.view] === false;
  }
}

/* ---------- Exam and students ---------- */

$('exam-form').addEventListener('submit', attempt(async event => {
  event.preventDefault();
  await api('/api/exam', { json: Object.fromEntries(new FormData(event.target)) });
  await show('students');
}));

const usnList = () => [...new Set($('usn-text').value.toUpperCase().split(/[\s,;]+/).filter(u => /^[A-Z0-9]{7,15}$/.test(u) && /\d/.test(u)))];

function countUsns() {
  const n = usnList().length;
  $('usn-count').textContent = n ? `${n} student${n === 1 ? '' : 's'}` : '';
  $('start').disabled = !n;
}
$('usn-text').addEventListener('input', countUsns);

$('usn-file').addEventListener('change', attempt(async event => {
  const body = new FormData();
  body.append('file', event.target.files[0]);
  event.target.value = '';
  const { usns } = await api('/api/usns', { method: 'POST', body });
  $('usn-text').value = usns.join('\n');
  countUsns();
}));

$('start').addEventListener('click', attempt(async () => {
  const { examPath } = Object.fromEntries(new FormData($('exam-form')));
  if (!examPath.trim()) {
    await show('exam');
    return say('Enter the exam path first.', 'warn');
  }
  $('start').disabled = true;
  try {
    const session = await api('/api/session/start', { json: { usns: usnList(), examPath } });
    Object.assign(state, { session, subjects: null, file: null });
    $('download').hidden = true;
    updateSteps();
    await show('fetch');
  } finally {
    countUsns();
  }
}));

/* ---------- Fetching ---------- */

function renderFetch() {
  const { students, currentUsn, captcha, status, notice } = state.session;
  const done = students.filter(s => s.status !== 'waiting').length;
  const running = status === 'running';

  $('fetch-title').textContent = running ? 'Type the code' : 'All students checked';
  $('meter-fill').style.width = `${students.length ? (done / students.length) * 100 : 0}%`;
  $('fetch-count').textContent = `${done} of ${students.length} done, ${fetchedCount()} with results`;
  $('captcha-form').hidden = !running;
  $('fetch-done').hidden = running || !fetchedCount();

  if (running) {
    $('current-usn').textContent = currentUsn;
    $('captcha-img').hidden = !captcha;
    $('captcha-wait').hidden = Boolean(captcha);
    $('captcha-wait').textContent = 'No image. Press New image to try again.';
    if (captcha) $('captcha-img').src = captcha;
    $('code').value = '';
    $('code').focus();
  }

  const labels = { missing: 'No result', failed: 'Unreadable page', skipped: 'Skipped', waiting: '' };
  $('seats').replaceChildren(...students.map(s => {
    const item = document.createElement('li');
    item.className = running && s.usn === currentUsn ? 'current' : s.status;
    const note = document.createElement('span');
    note.textContent = s.name || labels[s.status] || '\u00a0';
    item.append(s.usn, note);
    return item;
  }));

  if (notice) say(notice.message, notice.type);
}

async function sessionStep(url, json = {}) {
  if (state.busy) return;
  state.busy = true;
  say('');
  for (const button of $('captcha-form').querySelectorAll('button')) button.disabled = true;
  $('code').readOnly = true;
  try {
    state.session = await api(url, { json });
    updateSteps();
    if (state.view === 'fetch') renderFetch();
  } finally {
    state.busy = false;
    for (const button of $('captcha-form').querySelectorAll('button')) button.disabled = false;
    $('code').readOnly = false;
  }
}

const sendCode = attempt(async () => {
  const code = $('code').value.trim();
  if (code && state.session.captcha) await sessionStep('/api/session/captcha', { code });
});

$('captcha-form').addEventListener('submit', event => { event.preventDefault(); sendCode(); });
$('code').addEventListener('input', () => {
  if ($('auto-send').checked && $('code').value.trim().length === CAPTCHA_LENGTH) sendCode();
});
$('code').addEventListener('keydown', event => {
  if (event.key === 'Escape') $('refresh').click();
});
$('refresh').addEventListener('click', attempt(() => sessionStep('/api/session/refresh')));
$('skip').addEventListener('click', attempt(() => sessionStep('/api/session/skip')));

/* ---------- Subjects ---------- */

async function loadSubjects() {
  const data = await api('/api/subjects');
  state.subjects = data.subjects;
  state.semesters = data.semesters;
  state.fetched = data.students;
  const semester = $('exam-form').elements.semLabel;
  if (!semester.value && data.semesters.length === 1) {
    semester.value = `Semester ${data.semesters[0]}`;
    await api('/api/exam', { json: { semLabel: semester.value } });
  }
  renderSubjects();
}

function numberInput(subject, key, label) {
  const input = document.createElement('input');
  Object.assign(input, { type: 'number', min: 0, value: subject[key] ?? '' });
  input.setAttribute('aria-label', `${label} for ${subject.codes.join('/')}`);
  const mark = () => input.classList.toggle('needed', input.value === '');
  input.addEventListener('input', () => { subject[key] = input.value === '' ? null : Number(input.value); mark(); });
  mark();
  return input;
}

function renderSubjects() {
  const missing = state.subjects.filter(s => s.credit === null).length;
  $('subjects-lead').textContent = `Found ${state.subjects.length} subjects in ${state.fetched} results. `
    + (missing ? 'VTU does not print credits, so fill in the highlighted boxes. They are remembered for next time.' : 'Check the credits and maximum marks.')
    + (state.semesters.length > 1 ? ` These results mix semesters ${state.semesters.join(' and ')}.` : '');

  $('subject-rows').replaceChildren(...state.subjects.map((subject, index) => {
    const row = document.createElement('tr');
    const cell = (content, className) => {
      const td = document.createElement('td');
      if (className) td.className = className;
      td.append(content);
      row.append(td);
    };
    const pick = document.createElement('input');
    Object.assign(pick, { type: 'checkbox', value: index });
    pick.setAttribute('aria-label', `Select ${subject.codes.join('/')}`);
    const name = document.createElement('input');
    Object.assign(name, { value: subject.name, className: 'name' });
    name.setAttribute('aria-label', `Name of ${subject.codes.join('/')}`);
    name.addEventListener('input', () => { subject.name = name.value; });

    cell(pick);
    cell(subject.codes.join(' / '), 'code');
    cell(name);
    cell(String(subject.students ?? ''));
    cell(numberInput(subject, 'credit', 'Credits'));
    cell(numberInput(subject, 'cie', 'CIE maximum'));
    cell(numberInput(subject, 'see', 'SEE maximum'));
    return row;
  }));
}

const picked = () => [...document.querySelectorAll('#subject-rows input[type=checkbox]:checked')].map(box => Number(box.value));

// Electives: students take different codes, but the register wants one column.
$('combine').addEventListener('click', () => {
  const chosen = picked();
  if (chosen.length < 2) return say('Select two or more subjects to combine.', 'warn');
  const [first, ...rest] = chosen.map(i => state.subjects[i]);
  for (const other of rest) {
    first.codes.push(...other.codes);
    first.students = (first.students || 0) + (other.students || 0);
    first.credit ??= other.credit;
  }
  state.subjects = state.subjects.filter(s => !rest.includes(s));
  say('');
  renderSubjects();
});

$('remove').addEventListener('click', () => {
  const chosen = new Set(picked());
  if (!chosen.size) return say('Select the subjects to leave out.', 'warn');
  state.subjects = state.subjects.filter((_, i) => !chosen.has(i));
  say('');
  renderSubjects();
});

$('reset').addEventListener('click', attempt(async () => { say(''); await loadSubjects(); }));

$('import-file').addEventListener('change', attempt(async event => {
  const body = new FormData();
  body.append('file', event.target.files[0]);
  event.target.value = '';
  const { subjects } = await api('/api/subjects/import', { method: 'POST', body });
  let matched = 0;
  for (const subject of state.subjects) {
    const old = subjects.find(o => o.codes.some(code => subject.codes.includes(code)));
    if (!old) continue;
    Object.assign(subject, { credit: old.credit, name: old.name || subject.name, cie: old.cie ?? subject.cie, see: old.see ?? subject.see });
    matched++;
  }
  renderSubjects();
  say(matched ? `Filled ${matched} of ${state.subjects.length} subjects from that file.` : 'No subject codes in that file match these results.', matched ? 'info' : 'warn');
}));

$('create').addEventListener('click', attempt(async () => {
  say('');
  $('create').disabled = true;
  try {
    const { filename, students } = await api('/api/excel', { json: { subjects: state.subjects } });
    state.file = filename;
    $('file-info').textContent = `${filename}, ${students} student${students === 1 ? '' : 's'}.`;
    $('download').hidden = false;
    updateSteps();
    await show('download');
  } finally {
    $('create').disabled = false;
  }
}));

$('clear-cache').addEventListener('click', attempt(async () => {
  if (!confirm('Delete all saved results from this computer?')) return;
  await api('/api/cache', { method: 'DELETE' });
  say('Saved results deleted.');
}));

for (const button of document.querySelectorAll('button[data-view]')) {
  button.addEventListener('click', attempt(() => show(button.dataset.view)));
}

attempt(async () => {
  const exam = await api('/api/exam');
  for (const [key, value] of Object.entries(exam)) $('exam-form').elements[key].value = value;
  state.session = await api('/api/session');
  countUsns();
  updateSteps();
  await show(state.session.status === 'idle' ? 'exam' : 'fetch');
})();
