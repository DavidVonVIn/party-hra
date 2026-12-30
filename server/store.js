'use strict';
/*
 * Uloženie stolov a rozohraných hier do jedného súboru (STATE_FILE), aby reštart servera nikoho nevyhodil.
 * Zapína sa premennou STATE_FILE; bez nej ostáva všetko len v pamäti.
 */
const fs = require('fs');
const path = require('path');
const v8 = require('v8');

const VERSION = 1;
const FILE = process.env.STATE_FILE || '';
let last = null;

function save(data) {
  if (!FILE) return;
  const buf = v8.serialize({ version: VERSION, ...data });
  if (last && buf.equals(last)) return; // nič sa nezmenilo
  const tmp = FILE + '.tmp';
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(tmp, buf, { mode: 0o600 });
  fs.renameSync(tmp, FILE); // atomicky, pri páde ostane starý súbor
  last = buf;
}

function load() {
  if (!FILE || !fs.existsSync(FILE)) return null;
  try {
    const d = v8.deserialize(fs.readFileSync(FILE));
    return d && d.version === VERSION ? d : null;
  } catch (e) {
    console.warn('Uložený stav sa nedá prečítať, začínam načisto: ' + e.message);
    return null;
  }
}

module.exports = { enabled: !!FILE, save, load };
