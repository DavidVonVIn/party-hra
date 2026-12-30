'use strict';
// Obesenec a Čmáranica: režimy naživo, hádanie po jednom, výber hráča, tablet, reštart servera.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { io } = require('socket.io-client');
const PORT = 3997;
let failed = 0;
const ok = (c, m) => { if (!c) failed++; console.log(c ? '  ✓' : '  ✗', m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'party-'));
const boot = async () => {
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT, OPEN_BROWSER: '0', STATE_FILE: path.join(dir, 'stav.bin'), CARDS_DIR: path.join(__dirname, 'fixtures', 'cards') }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => p.stdout.on('data', (d) => String(d).includes('beží') && r()));
  return p;
};
const sock = () => {
  const s = io(`http://localhost:${PORT}`, { transports: ['websocket'], forceNew: true, reconnection: false });
  const c = { s, state: null, ops: [] };
  s.on('room:state', (v) => (c.state = v));
  s.on('pad:state', (v) => (c.state = v));
  s.on('draw:op', (o) => c.ops.push(o));
  c.call = (e, d) => new Promise((r) => s.emit(e, d, (x) => r(x || {})));
  c.act = (type, payload = {}) => c.call('game:action', { type, payload });
  return c;
};
const join = async (name, token) => {
  const c = sock();
  const r = await c.call('hello', { name, token });
  return Object.assign(c, { id: r.id, token: r.token });
};

async function main() {
  let srv = await boot();
  try {
    let [a, b, c] = [await join('Anna'), await join('Boris'), await join('Cyril')];
    const make = async (gameId, settings) => {
      const r = await a.call('room:create', { gameId, settings });
      for (const x of [b, c]) await x.call('room:join', { code: r.code });
      await a.call('room:start');
      await wait(80);
      return r.code;
    };
    const of = (id) => [a, b, c].find((x) => x.id === id);

    console.log('Obesenec: hostiteľ vyberá, naživo');
    await make('hangman', { picker: 'host', mode: 'live', lives: 5 });
    ok(a.state.game.phase === 'choose', 'pred kolom sa vyberá autor');
    ok((await b.act('choose', { playerId: b.id })).error, 'vyberať môže len hostiteľ');
    await a.act('choose', { playerId: b.id });
    ok((await b.act('word', { word: 'mačka' })).ok, 'vybraný hráč napíše slovo');
    ok((await a.act('letter', { letter: 'A' })).error, 'naživo písmená zadáva len autor');
    ok((await b.act('letter', { letter: 'A' })).hit, 'autor odkryje písmeno');
    await b.act('award', { playerId: c.id });
    await wait(50);
    ok(a.state.game.result.winnerId === c.id && a.state.game.players.find((p) => p.id === c.id).score === 5, 'autor určí, kto uhádol');
    await a.act('next');
    await wait(50);
    await a.act('choose', { playerId: b.id });
    await wait(50);
    ok(a.state.game.czarId === b.id, 'ten istý hráč môže byť vybraný znova');

    console.log('Obesenec: po jednom, skryté písmená');
    await make('hangman', { turns: true, turnTime: 20, showUsed: false, lives: 5 });
    const L = of(a.state.game.czarId);
    await L.act('word', { word: 'Ľadová káva' });
    await wait(50);
    let t = a.state.game.turnId;
    const other = [a, b, c].find((x) => x.id !== t && x !== L);
    ok((await other.act('letter', { letter: 'A' })).error, 'mimo poradia sa hádať nedá');
    await of(t).act('letter', { letter: 'X' });
    await wait(50);
    ok(a.state.game.turnId === other.id, 'po chybe ide ďalší');
    ok(other.state.game.misses === null, 'použité písmená sa neposielajú');
    await other.act('letter', { letter: 'X' });
    await wait(50);
    ok(a.state.game.errors === 2, 'zopakovaná chyba stojí balón');
    await of(a.state.game.turnId).act('solve', { text: 'ladova kava' });
    await wait(50);
    ok(a.state.game.phase === 'result', 'celé slovo bez diakritiky platí');

    console.log('Čmáranica: tablet, naživo, reštart');
    const code = await make('draw', { mode: 'live', picker: 'host' });
    await a.act('choose', { playerId: c.id });
    await wait(50);
    ok(a.state.padPin && !b.state.padPin, 'PIN tabletu vidí len hostiteľ');
    let pad = sock();
    ok((await pad.call('pad:join', { code, pin: 'x' })).error, 'bez PIN-u sa tablet nepripojí');
    ok((await pad.call('pad:join', { code, pin: a.state.padPin })).ok, 's PIN-om áno');
    ok(!b.state.game.choices && !b.state.game.word, 'ostatní nevidia ponuku slov');
    await pad.call('pad:action', { type: 'word', payload: { index: 1 } });
    await wait(50);
    ok(pad.state.game.word && !b.state.game.word, 'slovo vidí len maliar a tablet');
    pad.s.emit('draw:op', { t: 's', c: 3, w: 14, p: [10, 10, 50, 60] });
    b.s.emit('draw:op', { t: 'c' });
    await wait(80);
    ok(b.ops.length === 1 && b.ops[0].t === 's', 'kresba príde ostatným');
    ok((await a.call('draw:get')).strokes.length === 1, 'kto nie je maliar, kresbu nezmaže');
    const word = c.state.game.word;
    // Windows ukončí proces bez obsluhy SIGTERM. Počkáme na pravidelné uloženie (3 s).
    if (process.platform === 'win32') await wait(3500);
    srv.kill('SIGTERM');
    await new Promise((r) => srv.once('exit', r));
    srv = await boot();
    [a, b, c] = [await join('Anna', a.token), await join('Boris', b.token), await join('Cyril', c.token)];
    await wait(100);
    ok(c.state && c.state.game.word === word && (await b.call('draw:get')).strokes.length === 1, 'slovo aj kresba prežijú reštart');
    await c.act('award', { playerId: b.id });
    await wait(50);
    const sc = (x) => a.state.game.players.find((p) => p.id === x.id).score;
    ok(sc(b) === 5 && sc(c) === 3, 'body pre hádajúceho aj maliara');
    await a.call('room:stop');
    ok((await a.call('room:game', { gameId: 'cah' })).ok && !(await b.call('room:game', { gameId: 'draw' })).ok, 'hru pri stole mení len hostiteľ');
  } finally {
    srv.kill('SIGKILL');
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(failed ? `ZLYHALO: ${failed}` : 'Obesenec a Čmáranica: všetko prešlo');
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
