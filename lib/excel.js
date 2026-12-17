'use strict';
// The class marks register: one row per student, five columns per subject, then SGPA and a summary.
const path = require('path');
const ExcelJS = require('exceljs');

const LISTS = 'Subjects';

function colL(n) {
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const fill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const FILL = {
  title: fill('FF14213D'), head: fill('FFD6E0F5'), mark: fill('FFFFF2CC'),
  result: fill('FFE7F1EA'), pending: fill('FFF6E3E1'), summary: fill('FFEEF2F8')
};
const thin = { style: 'thin' };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };

function paint(cell, { fill, bold = false, size = 11, color, align = 'center', wrap = false } = {}) {
  if (fill) cell.fill = fill;
  cell.font = { bold, size, ...(color ? { color: { argb: color } } : {}) };
  cell.alignment = { horizontal: align, vertical: 'middle', wrapText: wrap };
  cell.border = BORDER;
}

function buildWorkbook(results, subjects, exam) {
  const N = subjects.length;
  const col = (i, off) => 4 + i * 5 + off; // 0 CIE, 1 SEE, 2 total, 3 grade point, 4 grade
  const SGPA = 4 + N * 5;
  const PCT = SGPA + 1, RES = SGPA + 2, PEND = SGPA + 3, PENDL = SGPA + 4, ARREAR = SGPA + 5;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Chirag Shetty';
  const sheetName = `${exam.semLabel || 'Semester'} Marks`.replace(/[\\/*?:[\]]/g, ' ').slice(0, 31);
  const ws = wb.addWorksheet(sheetName, { pageSetup: { fitToPage: true, orientation: 'landscape' } });
  ws.views = [{ state: 'frozen', xSplit: 3, ySplit: 6 }];

  [8, 15, 34].forEach((width, i) => { ws.getColumn(i + 1).width = width; });
  for (let c = 4; c < SGPA; c++) ws.getColumn(c).width = 6.5;
  [9, 7, 8, 11, 34, 30].forEach((width, i) => { ws.getColumn(SGPA + i).width = width; });

  const set = (row, column, value, style) => {
    const cell = ws.getCell(row, column);
    cell.value = value;
    paint(cell, style);
    return cell;
  };
  const merged = (r1, c1, r2, c2, value, style) => {
    ws.mergeCells(r1, c1, r2, c2);
    return set(r1, c1, value, style);
  };

  const title = { fill: FILL.title, bold: true, color: 'FFFFFFFF' };
  ws.getRow(1).height = 28;
  ws.getRow(2).height = 26;
  merged(1, 1, 1, 3, (exam.collegeName || '').toUpperCase(), { ...title, size: 15 });
  merged(2, 1, 2, 3, (exam.batchName || '').toUpperCase(), { ...title, size: 12 });
  merged(2, 4, 2, ARREAR, (exam.examName || '').toUpperCase(), { ...title, size: 12, align: 'left' });

  const head = { fill: FILL.head, bold: true };
  ['Sl. No.', 'USN', 'Name'].forEach((label, i) => merged(3, i + 1, 6, i + 1, label, head));
  subjects.forEach((s, i) => {
    merged(3, col(i, 0), 3, col(i, 4), s.codes.join('/'), head);
    merged(4, col(i, 0), 4, col(i, 4), s.name, { ...head, wrap: true });
    for (let off = 0; off < 5; off++) set(5, col(i, off), null, head);
    set(5, col(i, 2), 'Credits', head);
    set(5, col(i, 3), s.credit, head);
    ['CIE', 'SEE', 'Total', 'Gr. Pt.', 'Grade'].forEach((label, off) => set(6, col(i, off), label, head));
  });
  ws.getRow(4).height = 30;
  merged(3, SGPA, 5, RES, 'Results', head);
  ['SGPA', '%', 'Result'].forEach((label, i) => set(6, SGPA + i, label, head));
  ['Subjects pending', 'List of pending subjects', 'Passed arrear subjects']
    .forEach((label, i) => merged(3, PEND + i, 6, PEND + i, label, { ...head, wrap: true }));

  const FIRST = 7;
  const LAST = FIRST + results.length - 1;

  results.forEach((student, index) => {
    const r = FIRST + index;
    ws.getRow(r).height = 22;
    set(r, 1, index + 1);
    set(r, 2, student.usn);
    set(r, 3, student.name, { align: 'left' });

    subjects.forEach((s, i) => {
      const [cie, see, tot, gp, gr] = [0, 1, 2, 3, 4].map(off => `${colL(col(i, off))}${r}`);
      const data = student.subjects.find(x => s.codes.includes(x.code));
      set(r, col(i, 0), typeof data?.internal === 'number' ? data.internal : null);
      set(r, col(i, 1), typeof data?.external === 'number' ? data.external : null);

      const pct = `${tot}/${s.cie + s.see}*100`;
      const lowCie = `${cie}<${s.cie * 0.35}`;
      const lowSee = `${see}<${s.see * 0.35}`;
      const marked = { fill: FILL.mark };
      set(r, col(i, 2), { formula: `IF(ISBLANK(${cie}),"",${cie}+${see})` }, marked);
      set(r, col(i, 3), { formula: `IF(ISBLANK(${cie}),"",IF(OR(${lowCie},${lowSee},${pct}<40),0,IF(${pct}>=90,10,IF(${pct}>=80,9,IF(${pct}>=70,8,IF(${pct}>=60,7,IF(${pct}>=55,6,IF(${pct}>=50,5,4))))))))` }, marked);
      set(r, col(i, 4), { formula: `IF(ISBLANK(${cie}),"",IF(${lowCie},"NE",IF(OR(${lowSee},${pct}<40),"F",IF(${pct}>=90,"O",IF(${pct}>=80,"A+",IF(${pct}>=70,"A",IF(${pct}>=60,"B+",IF(${pct}>=55,"B",IF(${pct}>=50,"C","P")))))))))` }, marked);
    });

    // Only the subjects this student actually took count towards SGPA.
    const points = subjects.map((s, i) => `${s.credit}*N(${colL(col(i, 3))}${r})`).join(',');
    const taken = subjects.map((s, i) => `IF(${colL(col(i, 3))}${r}="",0,${s.credit})`).join(',');
    const sgpa = `${colL(SGPA)}${r}`;
    const pct = `${colL(PCT)}${r}`;
    const grades = subjects.map((_, i) => `${colL(col(i, 4))}${r}`);
    const failed = grades.flatMap(g => [`${g}="F"`, `${g}="NE"`]).join(',');

    const out = { fill: FILL.result };
    set(r, SGPA, { formula: `IFERROR(SUM(${points})/SUM(${taken}),"")` }, out).numFmt = '0.00';
    set(r, PCT, { formula: `IF(${sgpa}="","",${sgpa}*10)` }, out).numFmt = '0.0';
    set(r, RES, { formula: `IF(OR(${failed}),"Fail",IF(${pct}="","",IF(${pct}>=70,"FCD",IF(${pct}>=60,"FC",IF(${pct}>=40,"SC","Fail")))))` }, out);
    set(r, PEND, { formula: grades.map(g => `(${g}="F")+(${g}="NE")`).join('+') }, { fill: FILL.pending });
    const names = grades.map((g, i) => `IF(OR(${g}="F",${g}="NE"),", "&${colL(col(i, 0))}$3,"")`).join('&');
    set(r, PENDL, { formula: `MID(${names},3,1000)` }, { fill: FILL.pending, align: 'left', wrap: true });
    set(r, ARREAR, null);
  });

  // Summary block under the register.
  const labels = ['Average marks (%)', 'No. of students', 'Not eligible', 'Absent', 'Students appeared',
    'Passed', 'Fail', 'FCD', 'FC', 'SC', 'Pass class', '% pass result'];
  const [AVG, NSTU, NE, ABS, APP, PASS, FAIL, FCD, FC, SC, PG, PPCT] = labels.map((_, i) => LAST + 1 + i);
  const box = { fill: FILL.summary };
  for (let r = AVG; r <= PPCT; r++) {
    ws.getRow(r).height = 20;
    for (let c = 1; c <= ARREAR; c++) set(r, c, null, box);
    set(r, 3, labels[r - AVG], { ...box, bold: true, align: 'left' });
  }

  const range = c => `${colL(c)}${FIRST}:${colL(c)}${LAST}`;
  const put = (r, c, formula) => set(r, c, { formula }, box);

  subjects.forEach((s, i) => {
    const gpL = colL(col(i, 3));
    const grades = range(col(i, 4));
    const average = (c, max) => `IFERROR(TEXT(AVERAGE(${range(c)})*100/${max},"0.0"),"")`;
    put(AVG, col(i, 0), average(col(i, 0), s.cie));
    if (s.see > 0) put(AVG, col(i, 1), average(col(i, 1), s.see));
    put(AVG, col(i, 2), average(col(i, 2), s.cie + s.see));
    put(NSTU, col(i, 3), `COUNTIF(${grades},"?*")`);
    put(NE, col(i, 3), `COUNTIF(${grades},"NE")`);
    put(ABS, col(i, 3), `COUNTIF(${range(col(i, 1))},0)`);
    put(APP, col(i, 3), `${gpL}${NSTU}-${gpL}${NE}-${gpL}${ABS}`);
    put(PASS, col(i, 3), ['O', 'A+', 'A', 'B+', 'B', 'C', 'P'].map(g => `COUNTIF(${grades},"${g}")`).join('+'));
    put(FAIL, col(i, 3), `COUNTIF(${grades},"F")`);
    put(FCD, col(i, 3), `COUNTIF(${grades},"O")+COUNTIF(${grades},"A+")+COUNTIF(${grades},"A")`);
    put(FC, col(i, 3), `COUNTIF(${grades},"B+")`);
    put(SC, col(i, 3), `COUNTIF(${grades},"B")+COUNTIF(${grades},"C")`);
    put(PG, col(i, 3), `COUNTIF(${grades},"P")`);
    put(PPCT, col(i, 3), `IFERROR(TEXT(${gpL}${PASS}*100/${gpL}${APP},"0.00"),"")`);
  });

  const sgpaL = colL(SGPA);
  put(NSTU, SGPA, `COUNTA(${range(2)})`);
  put(FCD, SGPA, `COUNTIF(${range(RES)},"FCD")`);
  put(FC, SGPA, `COUNTIF(${range(RES)},"FC")`);
  put(SC, SGPA, `COUNTIF(${range(RES)},"SC")`);
  put(FAIL, SGPA, `COUNTIF(${range(RES)},"Fail")`);
  put(PASS, SGPA, `SUM(${sgpaL}${FCD},${sgpaL}${FC},${sgpaL}${SC})`);
  put(APP, SGPA, `${sgpaL}${PASS}+${sgpaL}${FAIL}`);
  put(PPCT, SGPA, `IFERROR(TEXT(${sgpaL}${PASS}*100/${sgpaL}${APP},"0.00"),"")`);

  // A plain copy of the subject setup, so a later run can read it back.
  const list = wb.addWorksheet(LISTS);
  list.addRow(['Code', 'Name', 'Credits', 'CIE max', 'SEE max']);
  subjects.forEach(s => list.addRow([s.codes.join('/'), s.name, s.credit, s.cie, s.see]));
  [20, 44, 9, 9, 9].forEach((width, i) => { list.getColumn(i + 1).width = width; });
  list.getRow(1).font = { bold: true };

  return wb;
}

// Reads subjects out of a register that was downloaded earlier.
async function readSubjects(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const text = (ws, r, c) => String(ws.getCell(r, c).value ?? '').trim();
  const subject = (code, name, credit, cie, see) => ({
    codes: code.toUpperCase().split(/[\/,]/).map(c => c.trim()).filter(Boolean),
    name, credit: Number(credit), ...(cie ? { cie: Number(cie), see: Number(see) } : {})
  });

  const found = [];
  const list = wb.getWorksheet(LISTS);
  if (list) {
    for (let r = 2; r <= list.rowCount; r++) {
      if (text(list, r, 1)) found.push(subject(text(list, r, 1), text(list, r, 2), ...[3, 4, 5].map(c => text(list, r, c))));
    }
  } else {
    const ws = wb.worksheets[0];
    for (let c = 4; ws && text(ws, 6, c) === 'CIE'; c += 5) {
      found.push(subject(text(ws, 3, c), text(ws, 4, c), text(ws, 5, c + 3)));
    }
  }
  if (!found.length) throw new Error('No subjects found. Choose a marks register made by this tool.');
  return found;
}

async function writeRegister(results, subjects, exam, outDir) {
  const clean = v => String(v || '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const file = path.join(outDir, `${clean(exam.semLabel) || 'SEM'}_${clean(exam.examPath) || 'exam'}_result_${stamp}.xlsx`);
  await buildWorkbook(results, subjects, exam).xlsx.writeFile(file);
  return file;
}

module.exports = { buildWorkbook, readSubjects, writeRegister };
