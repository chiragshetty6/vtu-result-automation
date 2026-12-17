'use strict';
// Builds the subject list from the marks themselves, so nobody has to type it in.

const nameKey = s => s.codes.join('/');

function detect(results, saved = {}) {
  const found = new Map();
  for (const student of results) {
    for (const s of student.subjects) {
      const entry = found.get(s.code) || { code: s.code, name: s.name, students: 0, topCie: 0, topSee: 0 };
      entry.students++;
      if (typeof s.internal === 'number') entry.topCie = Math.max(entry.topCie, s.internal);
      if (typeof s.external === 'number') entry.topSee = Math.max(entry.topSee, s.external);
      found.set(s.code, entry);
    }
  }
  // Keep the order the result page uses: first appearance.
  return [...found.values()].map(e => ({
    codes: [e.code],
    name: e.name,
    students: e.students,
    credit: saved[e.code]?.credit ?? null,
    cie: saved[e.code]?.cie ?? (e.topCie > 50 ? 100 : 50),
    see: saved[e.code]?.see ?? (e.topSee > 50 ? 100 : 50)
  }));
}

// Checks what the browser sends back before it goes into the workbook.
function validate(list) {
  if (!Array.isArray(list) || !list.length) throw new Error('Keep at least one subject.');
  const subjects = list.map(s => {
    const codes = (Array.isArray(s.codes) ? s.codes : []).map(c => String(c).trim().toUpperCase()).filter(Boolean);
    if (!codes.length) throw new Error('A subject has no code.');
    const label = codes.join('/');
    if (s.credit === null || s.credit === '' || s.credit === undefined) throw new Error(`Enter credits for ${label}.`);
    const credit = Number(s.credit);
    const cie = Number(s.cie);
    const see = Number(s.see);
    if (!(credit >= 0 && credit <= 40)) throw new Error(`Credits for ${label} must be between 0 and 40.`);
    if (!(cie > 0) || !(see >= 0)) throw new Error(`Check the maximum marks for ${label}.`);
    return { codes, name: String(s.name || label).trim(), credit, cie, see };
  });
  if (!subjects.some(s => s.credit > 0)) throw new Error('At least one subject needs credits above 0.');
  return subjects;
}

module.exports = { detect, validate, nameKey };
