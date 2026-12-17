'use strict';
// Files that live next to the app (or next to the .exe): settings, cache, logs, output.
const fs = require('fs');
const path = require('path');

const baseDir = process.env.VTU_DATA_DIR
  || (process.pkg ? path.dirname(process.execPath) : path.join(__dirname, '..'));

const DEFAULT_SYSTEM = {
  port: 4000,
  dirs: { output: 'output', logs: 'logs', cache: 'cache' },
  cache: { ttlHours: 22 },
  cleanup: { outputMaxAgeDays: 2, logsMaxAgeDays: 3 }
};

const EXAM_FIELDS = ['examPath', 'collegeName', 'batchName', 'examName', 'semLabel'];

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, value) {
  fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf8');
}

const file = name => path.join(baseDir, name);

const system = () => ({ ...DEFAULT_SYSTEM, ...readJson(file('system.config.json'), {}) });

if (!fs.existsSync(file('system.config.json'))) writeJson(file('system.config.json'), DEFAULT_SYSTEM);

const dirs = {};
for (const [key, fallback] of Object.entries(DEFAULT_SYSTEM.dirs)) {
  dirs[key] = path.resolve(baseDir, system().dirs?.[key] || fallback);
  fs.mkdirSync(dirs[key], { recursive: true });
}

function log(level, msg) {
  const now = new Date().toISOString();
  try {
    fs.appendFileSync(path.join(dirs.logs, `${now.slice(0, 10)}.log`), JSON.stringify({ t: now, level, msg }) + '\n');
  } catch { /* logging must never stop a run */ }
  console.log(`[${level}] ${msg}`);
}

function readExam() {
  const saved = readJson(file('config.json'), {});
  return Object.fromEntries(EXAM_FIELDS.map(k => [k, String(saved[k] || '')]));
}
function writeExam(input) {
  const exam = readExam();
  for (const key of EXAM_FIELDS) {
    if (typeof input?.[key] === 'string') exam[key] = input[key].trim();
  }
  writeJson(file('config.json'), exam);
  return exam;
}

// Credits are not printed on the result page, so remember what was typed per subject code.
const readCredits = () => readJson(file('credits.json'), {});
function rememberSubjects(subjects) {
  const saved = readCredits();
  for (const s of subjects) {
    for (const code of s.codes) saved[code] = { credit: s.credit, cie: s.cie, see: s.see };
  }
  writeJson(file('credits.json'), saved);
}

function removeOlderThan(dir, days) {
  if (!days) return;
  const limit = Date.now() - days * 86400000;
  for (const name of fs.readdirSync(dir)) {
    const target = path.join(dir, name);
    try {
      const stat = fs.statSync(target);
      if (stat.isFile() && stat.mtimeMs < limit) fs.unlinkSync(target);
    } catch { /* in use: leave it */ }
  }
}
function cleanup() {
  const { cleanup: rules = {}, cache = {} } = system();
  removeOlderThan(dirs.output, rules.outputMaxAgeDays);
  removeOlderThan(dirs.logs, rules.logsMaxAgeDays);
  removeOlderThan(dirs.cache, (cache.ttlHours || 24) / 24);
}

module.exports = { baseDir, dirs, system, log, readExam, writeExam, readCredits, rememberSubjects, cleanup, readJson, writeJson };
