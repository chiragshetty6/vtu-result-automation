'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.VTU_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'vtu-test-'));
const mock = require('./mock-vtu');

const listen = app => new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });

test('fetches results, detects subjects and writes the register', async t => {
  const vtu = await listen(mock);
  process.env.VTU_BASE_URL = `http://127.0.0.1:${vtu.address().port}`;
  const server = await listen(require('../server'));
  t.after(() => { vtu.close(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (url, body) => {
    const res = await fetch(base + url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    return { status: res.status, body: await res.json() };
  };

  const usns = ['1XX22IS001', '1XX22IS002', '1XX22IS003', '1XX22IS999'];
  let { body } = await call('/api/session/start', { usns, examPath: 'TEST' });
  assert.equal(body.currentUsn, usns[0]);

  ({ body } = await call('/api/session/captcha', { code: 'wrong1' }));
  assert.equal(body.notice.type, 'warn');
  assert.equal(body.currentUsn, usns[0]);

  for (let i = 0; i < usns.length; i++) ({ body } = await call('/api/session/captcha', { code: 'abc123' }));
  assert.equal(body.status, 'done');
  assert.deepEqual(body.students.map(s => s.status), ['fetched', 'fetched', 'fetched', 'missing']);

  const found = (await call('/api/subjects')).body;
  assert.deepEqual(found.subjects.map(s => s.codes[0]), ['BIS801', 'BIS803A', 'BINT804', 'BIS803B']);
  assert.equal(found.subjects[2].cie, 100);
  assert.equal(found.subjects[0].credit, null);

  const missingCredit = await call('/api/excel', { subjects: found.subjects });
  assert.equal(missingCredit.status, 400);

  const [a, b, c, d] = found.subjects;
  const list = [{ ...a, credit: 4 }, { ...b, codes: ['BIS803A', 'BIS803B'], credit: 3 }, { ...c, credit: 10 }];
  assert.equal((await call('/api/excel', { subjects: list })).status, 200);

  const download = await fetch(`${base}/api/excel/download`);
  const workbook = Buffer.from(await download.arrayBuffer());
  const { readSubjects } = require('../lib/excel');
  const back = await readSubjects(workbook);
  assert.deepEqual(back.map(s => [s.codes.join('/'), s.credit]), [['BIS801', 4], ['BIS803A/BIS803B', 3], ['BINT804', 10]]);
  if (process.env.KEEP_XLSX) fs.writeFileSync(process.env.KEEP_XLSX, workbook);

  assert.equal((await call('/api/subjects')).body.subjects[0].credit, 4);
});
