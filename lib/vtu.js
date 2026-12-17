'use strict';
// Talks to results.vtu.ac.in. The person at the keyboard reads and types every CAPTCHA.
const https = require('https');
const axios = require('axios');
const cheerio = require('cheerio');

const BASE_URL = process.env.VTU_BASE_URL || 'https://results.vtu.ac.in';
// The portal often serves an incomplete certificate chain.
const agent = new https.Agent({ rejectUnauthorized: false });

async function withRetry(fn, attempts = 3, delay = 1500) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const status = err.response?.status;
      if (attempt >= attempts || (status && status < 500)) throw err;
      await new Promise(resolve => setTimeout(resolve, delay * attempt));
    }
  }
}

function createClient(examPath) {
  const cookies = {};
  const client = axios.create({
    baseURL: BASE_URL,
    httpsAgent: agent,
    timeout: 15000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: `${BASE_URL}/${examPath}/index.php`
    }
  });
  client.interceptors.response.use(res => {
    for (const entry of res.headers['set-cookie'] || []) {
      const [pair] = entry.split(';');
      const at = pair.indexOf('=');
      if (at > 0) cookies[pair.slice(0, at).trim()] = pair.slice(at + 1).trim();
    }
    return res;
  });
  client.interceptors.request.use(config => {
    const header = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    if (header) config.headers.Cookie = header;
    return config;
  });
  return client;
}

function findToken(html) {
  const patterns = [
    /name=["']Token["'][^>]*value=["']([a-f0-9]{20,})["']/i,
    /value=["']([a-f0-9]{20,})["'][^>]*name=["']Token["']/i,
    /["']Token["']\s*[=:]\s*["']([a-f0-9]{20,})["']/i,
    /token[=\s:]+["']?([a-f0-9]{20,})/i
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) return match[1];
  }
  throw new Error('The results page did not load properly. Check the exam path, or try again if the VTU site is busy.');
}

// Opens a fresh session and returns the CAPTCHA image the person has to read.
async function openChallenge(examPath) {
  const client = createClient(examPath);
  const page = await withRetry(() => client.get(`/${examPath}/index.php`));
  const token = findToken(String(page.data));
  const t = `${Math.random().toFixed(8)} ${Math.floor(Date.now() / 1000)}`;
  const image = await withRetry(() => client.get(`/captcha/vtu_captcha.php?_CAPTCHA&t=${encodeURIComponent(t)}`, { responseType: 'arraybuffer' }));
  return { client, token, image: `data:image/png;base64,${Buffer.from(image.data).toString('base64')}`, at: Date.now() };
}

async function submit(challenge, examPath, usn, code) {
  const body = new URLSearchParams({
    js_token: Buffer.from(`student_access_${new Date().getFullYear()}`).toString('base64'),
    Token: challenge.token,
    lns: usn,
    captchacode: code
  });
  const res = await withRetry(() => challenge.client.post(`/${examPath}/resultpage.php`, body.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: BASE_URL }
  }));
  return String(res.data);
}

function classify(html) {
  if (/invalid\s*captcha|wrong\s*captcha/i.test(html)) return 'wrong-captcha';
  if (/invalid\s*usn|no\s*result\s*found|not\s+available\s+or\s+invalid/i.test(html)) return 'no-result';
  return 'page';
}

const mark = text => (text !== '' && !isNaN(+text) ? +text : text);

function parseResult(html) {
  const $ = cheerio.load(html);
  let usn = '';
  let name = '';

  // USN and name sit in a <table> on older layouts and in div tables on newer ones.
  $('table tr, .divTableRow').each((_, row) => {
    const cells = $(row).children('td, .divTableCell');
    if (cells.length < 2) return;
    const label = cells.eq(0).text();
    const value = cells.eq(1).text().replace(/^[\s:]+/, '').trim();
    if (/university\s*seat\s*number/i.test(label)) usn = value;
    if (/student\s*name/i.test(label)) name = value;
  });

  const semText = $('div b').filter((_, el) => /Semester\s*:/i.test($(el).text())).first().text();
  const semester = parseInt((semText.match(/\d+/) || [])[0], 10) || null;

  const subjects = [];
  $('.divTableRow').each((_, row) => {
    const cells = $(row).find('.divTableCell').map((_, cell) => $(cell).text().trim()).get();
    if (cells.length < 5 || !cells[0] || /subject\s*code|->/i.test(cells[0])) return;
    subjects.push({
      code: cells[0].toUpperCase(),
      name: cells[1],
      internal: mark(cells[2]),
      external: mark(cells[3]),
      total: mark(cells[4]),
      result: cells[5] || ''
    });
  });

  return { usn, name, semester, subjects };
}

module.exports = { openChallenge, submit, classify, parseResult };
