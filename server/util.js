'use strict';
const crypto = require('crypto');

// Avatar = "farba-oči-ústa-doplnok", každé číslo v rozsahu nižšie.
// Rovnaké rozsahy používa klient v public/avatars.js.
const AVATAR_RANGES = [12, 6, 6, 8];

function randomInt(n) {
  return crypto.randomInt(n);
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Odstráni riadiace a neviditeľné znaky, zlúči medzery, oreže na max znakov.
function cleanString(s, max) {
  if (typeof s !== 'string') return '';
  const cleaned = s
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(cleaned).slice(0, max).join('').trim();
}

function validAvatar(a) {
  if (typeof a !== 'string') return false;
  const parts = a.split('-');
  if (parts.length !== AVATAR_RANGES.length) return false;
  return parts.every((x, i) => /^\d{1,2}$/.test(x) && Number(x) < AVATAR_RANGES[i]);
}

function randomAvatar() {
  return AVATAR_RANGES.map((n) => randomInt(n)).join('-');
}

function makeId(bytes = 6) {
  return crypto.randomBytes(bytes).toString('hex');
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
function makeCode(len = 5) {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return s;
}

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 32);
  return { salt, hash };
}

function checkPassword(pw, rec) {
  if (!rec) return true;
  if (typeof pw !== 'string') return false;
  const h = crypto.scryptSync(pw.trim(), rec.salt, 32);
  return crypto.timingSafeEqual(h, rec.hash);
}

function clampInt(v, min, max, def) {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

module.exports = {
  AVATAR_RANGES,
  randomInt,
  shuffle,
  cleanString,
  validAvatar,
  randomAvatar,
  makeId,
  makeCode,
  hashPassword,
  checkPassword,
  clampInt,
};
