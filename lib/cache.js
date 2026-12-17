'use strict';
// One JSON file per student per exam, so a re-run skips students already fetched.
const fs = require('fs');
const path = require('path');
const { dirs, system, readJson, writeJson } = require('./store');

const fileFor = (usn, examPath) => path.join(dirs.cache, `${usn}_${examPath.replace(/[^a-zA-Z0-9]/g, '')}.json`);

function get(usn, examPath) {
  const entry = readJson(fileFor(usn, examPath), null);
  if (!entry) return null;
  const ttl = (system().cache?.ttlHours || 24) * 3600000;
  return Date.now() - Date.parse(entry.fetchedAt) < ttl ? entry.data : null;
}

function set(usn, examPath, data) {
  writeJson(fileFor(usn, examPath), { fetchedAt: new Date().toISOString(), data });
}

function clear() {
  for (const name of fs.readdirSync(dirs.cache)) {
    if (name.endsWith('.json')) fs.unlinkSync(path.join(dirs.cache, name));
  }
}

module.exports = { get, set, clear };
