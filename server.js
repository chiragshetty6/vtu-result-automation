'use strict';
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');

const store = require('./lib/store');
const session = require('./lib/session');
const cache = require('./lib/cache');
const subjects = require('./lib/subjects');
const excel = require('./lib/excel');

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
let lastFile = null;
let busy = false;

// This app holds student marks, so it only answers requests made from this computer.
app.use((req, res, next) => {
  if (!['localhost', '127.0.0.1'].includes(req.hostname)) return res.status(403).send('Forbidden');
  next();
});
app.use(express.json({ limit: '1mb' }));

// Read with fs rather than express.static, which cannot see inside a packaged .exe.
const PAGES = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/styles.css': ['styles.css', 'text/css'],
  '/icon.svg': ['vtu-icon.svg', 'image/svg+xml']
};
for (const [route, [file, type]] of Object.entries(PAGES)) {
  app.get(route, (_req, res) => res.type(type).send(fs.readFileSync(path.join(__dirname, 'public', file))));
}

const handle = fn => async (req, res) => {
  try {
    res.json(await fn(req));
  } catch (err) {
    store.log('error', err.message);
    res.status(400).json({ error: err.message });
  }
};

// One step at a time: a second click must not submit the same CAPTCHA twice.
const step = fn => handle(async req => {
  if (busy) throw new Error('Still working on the last step.');
  busy = true;
  try {
    await fn(req);
    return session.snapshot();
  } finally {
    busy = false;
  }
});

app.get('/api/exam', handle(() => store.readExam()));
app.post('/api/exam', handle(req => store.writeExam(req.body)));

app.post('/api/usns', upload.single('file'), handle(req => {
  const usns = session.parseUsns(req.file ? req.file.buffer.toString('utf8') : req.body?.text || '');
  if (!usns.length) throw new Error('No valid USNs in that file.');
  return { usns };
}));

app.get('/api/session', handle(() => session.snapshot()));
app.post('/api/session/start', step(req => session.start(req.body.usns, String(req.body.examPath || '').trim())));
app.post('/api/session/captcha', step(req => {
  const code = String(req.body.code || '').trim();
  if (!code) throw new Error('Type the characters in the image.');
  return session.submit(code);
}));
app.post('/api/session/refresh', step(() => session.refresh()));
app.post('/api/session/skip', step(() => session.skip()));

app.get('/api/subjects', handle(() => {
  const results = session.results();
  const semesters = [...new Set(results.map(r => r.semester).filter(Boolean))];
  return { students: results.length, semesters, subjects: subjects.detect(results, store.readCredits()) };
}));

app.post('/api/subjects/import', upload.single('file'), handle(async req => {
  if (!req.file) throw new Error('Choose an Excel file.');
  return { subjects: await excel.readSubjects(req.file.buffer) };
}));

app.post('/api/excel', handle(async req => {
  const results = session.results();
  if (!results.length) throw new Error('Fetch at least one result first.');
  const list = subjects.validate(req.body.subjects);
  store.rememberSubjects(list);
  const exam = { ...store.readExam(), examPath: session.examPath() };
  lastFile = await excel.writeRegister(results, list, exam, store.dirs.output);
  store.log('info', `Saved ${lastFile}`);
  return { filename: path.basename(lastFile), students: results.length };
}));

app.get('/api/excel/download', (_req, res) => {
  if (!lastFile || !fs.existsSync(lastFile)) return res.status(404).json({ error: 'Create the register first.' });
  res.download(lastFile);
});

app.delete('/api/cache', handle(() => { cache.clear(); return { ok: true }; }));

if (require.main === module) {
  const command = (process.argv[2] || 'start').toLowerCase();
  if (command === 'config') {
    console.log('Settings file:', path.join(store.baseDir, 'system.config.json'));
  } else if (command === 'start') {
    const port = process.env.PORT || store.system().port;
    app.listen(port, '127.0.0.1', () => {
      store.cleanup();
      console.log(`\n  VTU Result Automation by Chirag Shetty\n  Open http://localhost:${port} in your browser\n`);
    });
  } else {
    console.error('Usage: vtu-result [start|config]');
    process.exitCode = 1;
  }
}

module.exports = app;
