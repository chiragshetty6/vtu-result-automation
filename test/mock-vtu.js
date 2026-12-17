'use strict';
// A stand-in for the VTU portal with made-up students. The CAPTCHA answer is always "abc123".
const express = require('express');

const NAMES = { '1XX22IS001': 'ASHA EXAMPLE', '1XX22IS002': 'BHARAT SAMPLE', '1XX22IS003': 'CHITRA DEMO' };

const row = cells => `<div class="divTableRow">${cells.map(c => `<div class="divTableCell">${c}</div>`).join('')}</div>`;

function resultPage(usn) {
  const elective = usn.endsWith('2') ? ['BIS803B', 'ELECTIVE B', 40, 45] : ['BIS803A', 'ELECTIVE A', 35, 30];
  const list = [
    ['BIS801', 'BIG DATA ANALYTICS', 45, usn.endsWith('3') ? 10 : 46],
    elective,
    ['BINT804', 'INDUSTRY INTERNSHIP', 92, 88]
  ];
  return `<table><tr><td>University Seat Number</td><td>: ${usn}</td></tr><tr><td>Student Name</td><td>: ${NAMES[usn]}</td></tr></table>
    <div><b>Semester : 8</b></div><div class="divTableBody">
    ${row(['Subject Code', 'Subject Name', 'Internal Marks', 'External Marks', 'Total', 'Result', 'Date'])}
    ${list.map(([c, n, i, e]) => row([c, n, i, e, i + e, 'P', '2026-07-01'])).join('')}</div>`;
}

const app = express();
app.use(express.urlencoded({ extended: false }));
app.get('/captcha/vtu_captcha.php', (_req, res) => {
  res.sendFile(require('path').join(__dirname, 'captcha.png'));
});
app.get('/:exam/index.php', (_req, res) => res.send(`<input type="hidden" name="Token" value="${'a'.repeat(40)}">`));
app.post('/:exam/resultpage.php', (req, res) => {
  if (req.body.captchacode !== 'abc123') return res.send("<script>alert('Invalid captcha code !!!')</script>");
  if (!NAMES[req.body.lns]) return res.send("<script>alert('University Seat Number is not available or Invalid..!')</script>");
  res.send(resultPage(req.body.lns));
});

module.exports = app;
if (require.main === module) app.listen(4100, '127.0.0.1');
