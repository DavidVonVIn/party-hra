'use strict';
/*
 * Ochrana pre hosting na internete: vstupný kód, limity na IP adresu, bezpečnostné hlavičky, kontrola pôvodu.
 * Doma v sieti sa dá hrať bez nastavovania, vstupný kód sa zapne premennou ACCESS_CODE.
 */
const crypto = require('crypto');

const env = process.env;
const HOSTED = env.HOSTED === '1' || !!(env.RENDER || env.RAILWAY_ENVIRONMENT || env.RAILWAY_ENVIRONMENT_NAME || env.FLY_APP_NAME);
const ACCESS_CODE = (env.ACCESS_CODE || '').trim();
if (ACCESS_CODE && ACCESS_CODE.length < 6) {
  console.error('ACCESS_CODE musí mať aspoň 6 znakov.');
  process.exit(1);
}
// Koľko vlastných proxy je pred hrou. Bez toho sa hlavičkám s IP neverí, lebo si ich vie napísať ktokoľvek.
const HOPS = Math.max(0, Number.parseInt(env.TRUST_PROXY, 10) || 0);
const IP_HEADER = (env.IP_HEADER || (env.RENDER ? 'true-client-ip' : env.FLY_APP_NAME ? 'fly-client-ip' : '')).toLowerCase();
const MAX_PER_IP = Number(env.MAX_PER_IP) || 80; // celá partia za jedným routerom má jednu IP
const MAX_SOCKETS = 2000;

// ---------------------------------------------------------------- IP adresa
function clientIp(req) {
  let ip = '';
  if (IP_HEADER) ip = String(req.headers[IP_HEADER] || '').trim();
  if (!ip && HOPS) {
    const list = String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean);
    ip = list[list.length - HOPS] || '';
  }
  if (!ip) ip = req.socket.remoteAddress || '';
  ip = ip.replace(/^::ffff:/, '').slice(0, 64);
  // pri IPv6 má jedna domácnosť celý rozsah /64
  return ip.includes(':') ? ip.split('%')[0].split(':').slice(0, 4).join(':') : ip;
}
const isHttps = (req) => !!req.socket.encrypted || ((HOPS > 0 || HOSTED) && String(req.headers['x-forwarded-proto'] || '').split(',').pop().trim() === 'https');

// ---------------------------------------------------------------- limity
const hits = new Map();
function count(kind, id, windowMs, add) {
  const now = Date.now();
  const key = kind + '|' + id;
  let h = hits.get(key);
  if (!h || h.until <= now) {
    if (!add) return 0;
    h = { n: 0, until: now + windowMs };
    hits.set(key, h);
  }
  h.n += add;
  return h.n;
}
/** započíta pokus a povie, či je ešte v limite */
const allow = (kind, id, max, windowMs) => count(kind, id, windowMs, 1) <= max;
/** len pozrie, či sa limit neúspechov už neprekročil; neúspech sa zapíše cez fail() */
const blocked = (kind, id, max) => count(kind, id, 0, 0) >= max;
const fail = (kind, id, windowMs) => count(kind, id, windowMs, 1);
setInterval(() => {
  const now = Date.now();
  for (const [k, h] of hits) if (h.until <= now) hits.delete(k);
}, 60000).unref();

// ---------------------------------------------------------------- hlavičky
const hostOf = (req) => {
  const h = String(req.headers.host || '');
  return /^[a-z0-9.-]+(:\d{1,5})?$/i.test(h) || /^\[[0-9a-f:]+\](:\d{1,5})?$/i.test(h) ? h.toLowerCase() : '';
};
function headers(req, res, next) {
  const host = hostOf(req);
  const https = isHttps(req);
  res.set({
    'Content-Security-Policy': [
      "default-src 'none'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'", // farby a polohy sú v atribútoch style
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "worker-src 'self' blob:",
      `connect-src 'self'${host ? ` ${https ? 'wss' : 'ws'}://${host}` : ''}`,
      "manifest-src 'self'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  });
  if (https) res.set({ 'Strict-Transport-Security': 'max-age=15552000', 'Cross-Origin-Opener-Policy': 'same-origin' });
  if (HOSTED) res.set('X-Robots-Tag', 'noindex, nofollow');
  next();
}

// ---------------------------------------------------------------- vstupný kód
const COOKIE = 'stolovka_vstup';
const DAYS = 30;
const norm = (s) => String(s).trim().toLowerCase();
const KEY = ACCESS_CODE ? crypto.scryptSync(norm(ACCESS_CODE), 'stolovka-vstup', 32) : null; // nový kód zruší všetky staré vstupy
const sign = (v) => crypto.createHmac('sha256', KEY).update(v).digest('hex');
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(a).digest(), crypto.createHash('sha256').update(b).digest());

function hasPass(req) {
  if (!KEY) return true;
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d{10,14})\\.([0-9a-f]{64})(?:;|$)`).exec(req.headers.cookie || '');
  return !!m && Number(m[1]) > Date.now() && same(sign(m[1]), m[2]);
}

const FREE = /^\/(style\.css|vstup\.js|fonts\/[\w.-]+\.woff2)$/;
const PAGE = `<!DOCTYPE html>
<html lang="sk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Stolovka – vstup</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/style.css"></head>
<body data-phase="lobby"><main style="min-height:100dvh;display:grid;place-items:center;padding:20px">
<form class="panel form-grid" id="gate" style="width:min(420px,100%)"><h1>Stolovka</h1><p>Hra je súkromná. Zadaj vstupný kód od toho, kto ťa pozval.</p>
<label class="field">Vstupný kód<input name="code" type="password" maxlength="100" autocomplete="current-password" required autofocus></label>
<p id="gateErr" role="alert" style="margin:0;font-weight:800;min-height:1.4em"></p>
<button class="btn primary big">Vstúpiť</button></form></main><script src="/vstup.js"></script></body></html>`;

function gate(req, res, next) {
  if (!KEY || FREE.test(req.path) || hasPass(req)) return next();
  res.set('Cache-Control', 'no-store');
  if (req.method === 'POST' && req.path === '/vstup') return next();
  if (req.method === 'GET' && String(req.headers.accept || '').includes('text/html')) return res.status(401).type('html').send(PAGE);
  res.status(401).json({ error: 'Treba vstupný kód.' });
}
function enter(req, res) {
  const ip = clientIp(req);
  res.set('Cache-Control', 'no-store');
  if (!KEY) return res.json({ ok: true });
  if (blocked('gate', ip, 15)) return res.status(429).json({ error: 'Priveľa pokusov. Skús to o pár minút.' });
  if (!req.body || typeof req.body.code !== 'string' || !same(norm(req.body.code), norm(ACCESS_CODE))) {
    fail('gate', ip, 5 * 60000);
    return res.status(403).json({ error: 'Nesprávny kód.' });
  }
  const exp = String(Date.now() + DAYS * 864e5);
  res.cookie(COOKIE, `${exp}.${sign(exp)}`, { httpOnly: true, sameSite: 'lax', secure: isHttps(req), maxAge: DAYS * 864e5, path: '/' });
  res.json({ ok: true });
}

// ---------------------------------------------------------------- živé spojenie
const open = new Map();
let total = 0;
function originOk(req) {
  const o = req.headers.origin;
  if (!o) return true; // nie je to prehliadač, na neho kontrola pôvodu neplatí
  let host;
  try { host = new URL(o).host.toLowerCase(); } catch (e) { return false; }
  if (host === hostOf(req)) return true;
  try { return new URL(env.PUBLIC_URL).host.toLowerCase() === host; } catch (e) { return false; }
}
function allowRequest(req, cb) {
  const ip = clientIp(req);
  const known = /[?&]sid=/.test(req.url || '');
  if (!hasPass(req)) return cb('Treba vstupný kód.', false);
  if (!originOk(req)) return cb('Cudzia stránka.', false);
  if (!known && (total >= MAX_SOCKETS || (open.get(ip) || 0) >= MAX_PER_IP || !allow('conn', ip, 400, 60000))) return cb('Priveľa pripojení.', false);
  cb(null, true);
}
function track(engine) {
  engine.on('connection', (c) => {
    const ip = clientIp(c.request);
    total++;
    open.set(ip, (open.get(ip) || 0) + 1);
    c.once('close', () => {
      total--;
      const n = open.get(ip) - 1;
      if (n > 0) open.set(ip, n);
      else open.delete(ip);
    });
  });
}

/*
 * Obalí všetky udalosti jedného spojenia: chybná správa nesmie zhodiť server a záplava správ sa zahodí.
 */
function guard(socket) {
  const on = socket.on.bind(socket);
  let tokens = 240;
  let last = Date.now();
  let dropped = 0;
  socket.on = (event, fn) => on(event, (...args) => {
    if (event === 'disconnect') return fn(...args);
    const cb = args.find((a) => typeof a === 'function');
    const now = Date.now();
    tokens = Math.min(240, tokens + ((now - last) / 1000) * 60);
    last = now;
    if (tokens < 1) {
      if (++dropped > 1000) socket.disconnect(true);
      else if (cb) cb({ error: 'Pomalšie, prosím.' });
      return undefined;
    }
    tokens--;
    const data = args[0] && typeof args[0] === 'object' ? args[0] : null;
    try {
      return fn(data, cb);
    } catch (e) {
      console.warn(`Chybná správa „${event}“: ${e.message}`);
      if (cb) cb({ error: 'Túto požiadavku neviem spracovať.' });
      return undefined;
    }
  });
  socket.data.ip = clientIp(socket.request);
}

function warn() {
  if (HOSTED && !ACCESS_CODE) console.warn('  POZOR: hra je na internete bez vstupného kódu, otvorí ju ktokoľvek. Nastav ACCESS_CODE.');
}

module.exports = { HOSTED, headers, gate, enter, allowRequest, track, guard, allow, blocked, fail, warn, clientIp };
