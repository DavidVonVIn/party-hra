'use strict';
// Správa sa ako útočník z internetu. Server má ostať bežať a nič neprezradiť.
const { spawn } = require('child_process');
const path = require('path');
const { io } = require('socket.io-client');
const PORT = 3996;
const BASE = `http://localhost:${PORT}`;
let failed = 0;
const ok = (c, m) => { if (!c) failed++; console.log(c ? '  ✓' : '  ✗', m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const boot = async (extra) => {
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT, OPEN_BROWSER: '0', STATE_FILE: '', CARDS_DIR: path.join(__dirname, 'fixtures', 'cards'), ...extra }, stdio: ['ignore', 'pipe', 'ignore'] });
  p.on('exit', () => (p.dead = true));
  await new Promise((r) => p.stdout.on('data', (d) => String(d).includes('beží') && r()));
  return p;
};
const stop = (p) => new Promise((r) => { if (p.dead) return r(); p.once('exit', r); p.kill('SIGKILL'); });
const sock = (headers = {}) => {
  const s = io(BASE, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: headers });
  s.call = (e, d) => Promise.race([new Promise((r) => s.emit(e, d, (x) => r(x || {}))), wait(1500).then(() => ({ timeout: true }))]);
  s.up = new Promise((r) => { s.once('connect', () => r(true)); s.once('connect_error', () => r(false)); });
  return s;
};

async function main() {
  let srv = await boot({ TRUST_PROXY: '1' });
  try {
    console.log('Chybné správy');
    const bad = { toString: 1, valueOf: 1 };
    const events = ['tv:hello', 'tv:watch', 'hello', 'profile', 'lobby:list', 'room:create', 'room:peek', 'room:join', 'room:settings', 'room:kick', 'room:host', 'room:game', 'draw:op', 'draw:get', 'pad:join', 'pad:action', 'room:start', 'game:action', 'chat:send', 'active', 'chat:react', 'room:stop'];
    const junk = [null, 1, 'x', [], [bad], { code: bad, pin: bad, name: bad, token: bad, gameId: bad, playerId: bad, type: bad, payload: bad, settings: bad, text: bad, r: bad, avatar: bad, password: bad, customText: bad }, { gameId: 'constructor', type: '__proto__', settings: { packs: [bad], cats: [bad], words: [bad], maxPlayers: bad, mode: bad } }, { t: 's', p: [bad, 'x', NaN], c: bad, w: bad }];
    for (const joined of [false, true]) {
      for (const [i, j] of junk.entries()) {
        const s = sock({ 'X-Forwarded-For': `10.0.${+joined}.${i}` });
        await s.up;
        if (joined) {
          await s.call('hello', { name: 'Zlý' });
          await s.call('room:create', { gameId: ['cah', 'hangman', 'draw'][i % 3], settings: { mode: 'live' } });
        }
        for (const e of events) s.emit(e, j, () => {});
        s.emit('hello');
        await wait(30);
        s.close();
      }
    }
    await wait(200);
    ok(!srv.dead, 'server ich prežije');

    console.log('Hádanie a záplava');
    const host = sock();
    const h = await host.call('hello', { name: '<b id=xss>Jano' });
    const made = await host.call('room:create', { gameId: 'draw', password: 'tajné' });
    let state = null;
    host.on('room:state', (v) => (state = v));
    await host.call('profile', { name: 'Jano' });
    for (let i = 0; i < 40 && !state; i++) await wait(50); // stav príde až po potvrdení
    ok(/^\d{6}$/.test(state.padPin), 'PIN tabletu má 6 číslic');
    let tried = 0;
    for (let i = 0; i < 6; i++) {
      const s = sock({ 'X-Forwarded-For': `6.6.6.${i}, 9.9.9.9` });
      await s.up;
      for (let k = 0; k < 7; k++) if (/nesedí/.test((await s.call('pad:join', { code: made.code, pin: String(100000 + k) })).error)) tried++;
      s.close();
    }
    ok(tried === 15, `PIN: po 15 pokusoch stop, ani nové spojenie a podvrhnutá IP nepomôžu (${tried})`);
    const old = state.padPin;
    for (let i = 0; i < 6; i++) {
      const s = sock({ 'X-Forwarded-For': `8.8.8.${i}` });
      await s.up;
      for (let k = 0; k < 5; k++) await s.call('pad:join', { code: made.code, pin: '000000' });
      s.close();
    }
    await wait(50);
    ok(state.padPin !== old, 'pri hádaní z viacerých adries sa PIN vymení');
    tried = 0;
    for (let i = 0; i < 5; i++) {
      const s = sock({ 'X-Forwarded-For': '7.7.7.7' });
      await s.call('hello', { name: 'Hádač' });
      for (let k = 0; k < 7; k++) if ((await s.call('room:join', { code: made.code, password: 'x' + k })).error === 'Nesprávne heslo.') tried++;
      s.close();
    }
    ok(tried === 20, `heslo stola: po 20 pokusoch stop aj s novými menami (${tried})`);
    const out = sock({ 'X-Forwarded-For': '5.5.5.5' });
    await out.call('hello', { name: 'Cudzí' });
    ok(!(await out.call('game:action', { type: 'skip' })).ok && !(await out.call('draw:get')).strokes.length, 'kto nie je pri stole, hru neovplyvní ani neuvidí');
    const peek = JSON.stringify(await out.call('room:peek', { code: made.code }));
    ok(!peek.includes(state.padPin) && !peek.includes(h.token), 'náhľad stola neprezradí PIN ani prihlásenie');
    ok(!JSON.stringify(state).includes(h.token), 'stav stola neobsahuje prihlasovacie tokeny');
    const many = Array.from({ length: 100 }, () => sock({ 'X-Forwarded-For': '4.4.4.4' }));
    const up = (await Promise.all(many.map((s) => s.up))).filter(Boolean).length;
    ok(up === 80, `najviac 80 spojení z jednej IP (${up})`);
    many.forEach((s) => s.close());
    const fl = sock({ 'X-Forwarded-For': '3.3.3.3' });
    await fl.up;
    for (let i = 0; i < 5000; i++) fl.emit('lobby:list', null);
    await wait(500);
    ok(!fl.connected && (await host.call('lobby:list')) && !srv.dead, 'kto zaplavuje server, je odpojený a ostatní hrajú');
    ok(!(await sock({ Origin: 'https://zla-stranka.example' }).up), 'cudzia stránka sa nepripojí');
    ok(await sock({ Origin: BASE }).up, 'vlastná áno');
    const r = await fetch(BASE + '/');
    ok(/script-src 'self';/.test(r.headers.get('content-security-policy')) && !r.headers.get('x-powered-by'), 'stránka má bezpečnostné hlavičky');
    for (const p of ['/server/index.js', '/..%2fserver%2findex.js', '/%2e%2e/package.json', '/.env', '/cards/dnesna-doba.txt']) ok((await fetch(BASE + p)).status >= 400, `${p} sa nedá stiahnuť`);
    host.close();
    out.close();
    await stop(srv);

    console.log('Vstupný kód');
    srv = await boot({ ACCESS_CODE: 'Halušky2026', HOSTED: '1', TRUST_PROXY: '1', PUBLIC_URL: '' });
    const html = { headers: { Accept: 'text/html' } };
    const g = await fetch(BASE + '/?stol=ABCDE', html);
    ok(g.status === 401 && (await g.text()).includes('Vstupný kód'), 'bez kódu len vstupná stránka');
    ok((await fetch(BASE + '/app.js')).status === 401 && !(await sock().up), 'ani súbory, ani živé spojenie');
    ok((await fetch(BASE + '/health')).status === 200, 'kontrola stavu pre hosting funguje');
    const enter = (code, ip = '2.2.2.2', proto = 'https') => fetch(BASE + '/vstup', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, 'X-Forwarded-Proto': proto }, body: JSON.stringify({ code }) });
    const good = await enter(' halušky2026 ');
    const cookie = good.headers.get('set-cookie') || '';
    ok(good.status === 200 && /HttpOnly/.test(cookie) && /Secure/.test(cookie) && /SameSite=Lax/.test(cookie), 'správny kód dá bezpečnú cookie');
    const c = cookie.split(';')[0];
    ok((await fetch(BASE + '/', { headers: { Accept: 'text/html', Cookie: c } })).status === 200 && (await sock({ Cookie: c }).up), 's ňou sa hrá');
    ok((await fetch(BASE + '/', { headers: { Accept: 'text/html', Cookie: c.replace(/=\d/, '=9') } })).status === 401, 'upravená cookie neplatí');
    let last;
    for (let i = 0; i < 16; i++) last = await enter('zle' + i);
    ok(last.status === 429 && (await enter('halušky2026')).status === 429, 'po 15 zlých kódoch sa čaká');
    ok((await enter('halušky2026', '2.2.2.3')).status === 200, 'ostatných to neblokuje');
    ok(JSON.stringify(await (await fetch(BASE + '/api/net', { headers: { Cookie: c } })).json()) === '{"urls":[]}', 'vnútorné adresy servera sa neprezradia');
    ok((await fetch(BASE + '/', { headers: { Accept: 'text/html', Cookie: c } })).headers.get('x-robots-tag'), 'vyhľadávače hru neindexujú');
  } finally {
    await stop(srv);
  }
  console.log(failed ? `ZLYHALO: ${failed}` : 'Bezpečnosť: všetko prešlo');
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
