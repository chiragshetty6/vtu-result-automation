'use strict';
// Works through the USN list one CAPTCHA at a time.
const cache = require('./cache');
const vtu = require('./vtu');
const { log } = require('./store');

const USN = /^[A-Z0-9]{7,15}$/;
const EXAM_PATH = /^[A-Za-z0-9_-]{1,40}$/;
const PREFETCH_MAX_AGE = 90000;

const parseUsns = text => [...new Set(String(text).split(/[\s,;]+/).map(s => s.trim().toUpperCase()).filter(s => USN.test(s) && /\d/.test(s)))];

let run = empty();

function empty() {
  return { examPath: '', students: [], index: 0, challenge: null, next: null, notice: null };
}

const current = () => run.students[run.index];

// Loads the following student's CAPTCHA while this one is being typed and sent.
function prefetch(state) {
  const student = state.students.slice(state.index + 1).find(s => !cache.get(s.usn, state.examPath));
  if (!student || state.next?.usn === student.usn) return;
  const promise = vtu.openChallenge(state.examPath);
  promise.catch(() => {});
  state.next = { usn: student.usn, promise };
}

async function challengeFor(state, usn) {
  if (state.next?.usn === usn) {
    const { promise } = state.next;
    state.next = null;
    const ready = await promise.catch(() => null);
    if (ready && Date.now() - ready.at < PREFETCH_MAX_AGE) return ready;
  }
  return vtu.openChallenge(state.examPath);
}

// Moves past cached students and prepares a CAPTCHA for the first one still needed.
async function advance(state) {
  state.challenge = null;
  for (; state.index < state.students.length; state.index++) {
    const student = state.students[state.index];
    if (student.status !== 'waiting') continue;
    const data = cache.get(student.usn, state.examPath);
    if (data) {
      Object.assign(student, { status: 'fetched', data });
      continue;
    }
    state.challenge = await challengeFor(state, student.usn);
    prefetch(state);
    return;
  }
}

// A network failure leaves the student in place so it can be retried.
async function tryAdvance(state) {
  try {
    await advance(state);
  } catch (err) {
    log('error', `Could not load a CAPTCHA: ${err.message}`);
    state.notice = { type: 'error', message: err.message };
  }
}

async function start(usns, examPath) {
  const list = parseUsns((usns || []).join('\n'));
  if (!list.length) throw new Error('Add at least one valid USN.');
  if (!EXAM_PATH.test(examPath || '')) throw new Error('Enter the exam path exactly as it appears in the VTU results address.');
  run = { ...empty(), examPath, students: list.map(usn => ({ usn, status: 'waiting' })) };
  log('info', `Started ${list.length} USNs for ${examPath}`);
  await tryAdvance(run);
}

async function submit(code) {
  const state = run;
  const student = current();
  if (!student || !state.challenge) throw new Error('No CAPTCHA is waiting.');
  state.notice = null;

  let html;
  try {
    html = await vtu.submit(state.challenge, state.examPath, student.usn, code);
  } catch (err) {
    log('error', `${student.usn}: ${err.message}`);
    await tryAdvance(state);
    state.notice = { type: 'error', message: `Could not send ${student.usn}. Type the new code to try again.` };
    return;
  }

  const kind = vtu.classify(html);
  if (kind === 'wrong-captcha') {
    await tryAdvance(state);
    state.notice = { type: 'warn', message: 'That code was not accepted. Here is a new one.' };
    return;
  }

  const data = kind === 'page' ? vtu.parseResult(html) : null;
  if (data && data.subjects.length) {
    cache.set(student.usn, state.examPath, data);
    Object.assign(student, { status: 'fetched', data });
    log('info', `${student.usn}: ${data.subjects.length} subjects`);
  } else {
    student.status = kind === 'no-result' ? 'missing' : 'failed';
    log('warn', `${student.usn}: ${kind === 'no-result' ? 'no result published' : 'page could not be read'}`);
  }
  state.index++;
  await tryAdvance(state);
}

async function refresh() {
  if (!current()) throw new Error('No student is waiting.');
  run.notice = null;
  run.next = null;
  await tryAdvance(run);
}

async function skip() {
  if (!current()) throw new Error('No student is waiting.');
  current().status = 'skipped';
  run.index++;
  run.notice = null;
  await tryAdvance(run);
}

const results = () => run.students.filter(s => s.status === 'fetched').map(s => ({ ...s.data, usn: s.data.usn || s.usn }));
const examPath = () => run.examPath;

function snapshot() {
  const student = current();
  return {
    status: !run.students.length ? 'idle' : student ? 'running' : 'done',
    currentUsn: student?.usn || null,
    captcha: run.challenge?.image || null,
    notice: run.notice,
    students: run.students.map(s => ({ usn: s.usn, status: s.status, name: s.data?.name || '' }))
  };
}

module.exports = { parseUsns, start, submit, refresh, skip, results, examPath, snapshot };
