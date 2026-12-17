'use strict';
// Puts the app icon on the packaged .exe.
const fs = require('fs');
const resedit = require('resedit');

const exe = 'dist/vtu-result.exe';
const ex = resedit.NtExecutable.from(fs.readFileSync(exe));
const res = resedit.NtExecutableResource.from(ex);
const ico = resedit.Data.IconFile.from(fs.readFileSync('public/vtu-icon.ico'));
const groups = resedit.Resource.IconGroupEntry.fromEntries(res.entries);

resedit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, groups[0].id, 1033, ico.icons.map(i => i.data));
res.outputResource(ex);
fs.writeFileSync(exe, Buffer.from(ex.generate()));
console.log('Icon set on', exe);
