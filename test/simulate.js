'use strict';
// Simulácia celej hry: 4 hráči + Rando, heslo, vyhodenie, reconnect, chat.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { io } = require('socket.io-client');

const PORT = 3999;
const URL = `http://localhost:${PORT}`;
let failed = 0;
const ok = (cond, msg) => { if (cond) console.log('  ✓', msg); else { failed++; console.log('  ✗', msg); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Karty nie sú v repozitári, testy hrajú s vymysleným balíčkom z test/fixtures/cards.
const FIXTURE_CARDS = path.join(__dirname, 'fixtures', 'cards');
const TEST_PACK = 'subor-test-deck';
const addTestDeck = (dir) => fs.copyFileSync(path.join(FIXTURE_CARDS, 'test-deck.txt'), path.join(dir, 'test-deck.txt'));

function client(name) {
  const s = io(URL, { transports: ['websocket'], forceNew: true });
  const c = { s, name, state: null, kicked: false, chat: [] };
  c.call = (ev, data) => new Promise((res) => s.emit(ev, data, (r) => res(r || {})));
  s.on('room:state', (v) => { c.state = v; });
  s.on('room:kicked', () => { c.kicked = true; });
  s.on('chat:msg', (m) => c.chat.push(m));
  return c;
}

async function main() {
  const cardsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'karty-'));
  fs.writeFileSync(path.join(cardsDir, 'preklad.txt'), '# Testovací preklad\n[čierne]\nOtázka jedna?\nDoplň: ____.\n[biele]\nOdpoveď A.\nOdpoveď B.\n');
  addTestDeck(cardsDir);
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT, CARDS_DIR: cardsDir }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => {
    let buf = '';
    srv.stdout.on('data', (d) => {
      buf += d;
      if (buf.includes('beží')) r();
    });
  });
  try {
    const [A, B, C, D] = ['Anča', 'Braňo', 'Cyril', 'Dáša'].map(client);
    for (const c of [A, B, C, D]) {
      const r = await c.call('hello', { name: c.name, avatar: '1-2-3-4' });
      c.id = r.id; c.token = r.token;
    }
    ok(A.id && B.id && A.id !== B.id, 'hráči dostali identitu');

    console.log('Vlastné karty');
    const E = client('Ema');
    const he = await E.call('hello', { name: 'Ema' });
    const packOpts = he.games.find((g) => g.id === 'cah').settingsSchema.find((f) => f.key === 'packs').options;
    const filePack = packOpts.find((o) => o.id === 'subor-preklad');
    ok(filePack && filePack.name === 'Testovací preklad' && filePack.black === 2 && filePack.white === 2, 'balíček zo súboru cards/preklad.txt je v ponuke');
    const paste = '[čierne]\nČo ma drží pri živote?\n____ a ____.\n[biele]\nHolub.\nRezne.\nFernet.';
    let r = await E.call('room:create', { gameId: 'cah', settings: {}, customText: paste });
    await wait(100);
    ok(r.ok && r.custom && r.custom.black === 2 && r.custom.white === 3, 'vložené karty sa rozpoznali (2 čierne, 3 biele)');
    ok(E.state.settings.packs.includes('vlastne') && E.state.settings.packs.includes(TEST_PACK), 'vlastné karty sa pridali k vstavaným');
    r = await E.call('room:create', { gameId: 'cah', settings: {}, customText: '   \n  ' });
    ok(r.ok && !r.custom, 'prázdne pole nič nepridá');
    r = await E.call('room:settings', { customText: paste + '\nĎalšia.', onlyCustom: true });
    await wait(100);
    ok(r.ok && r.custom.white === 4 && E.state.settings.packs.join() === 'vlastne', 'v nastaveniach sa dá hrať len s vlastnými kartami');
    r = await E.call('room:settings', { customText: '// iba poznámka' });
    ok(r.error && /nenašiel/.test(r.error), 'text bez kariet je odmietnutý');
    console.log('Filter tém');
    const TEMY = require('../server/games/cah-categories');
    r = await E.call('room:create', { gameId: 'cah', settings: { cats: ['bezne', 'net'], packs: [TEST_PACK], rando: true, blanks: false, scoreLimit: 3 } });
    await wait(100);
    ok(r.ok && E.state.settings.cats.join() === 'bezne,net', 'zapnuté sú len dve témy');
    const E2 = client('Eva');
    await E2.call('hello', { name: 'Eva' });
    await E2.call('room:join', { code: r.code });
    r = await E.call('room:start');
    await wait(150);
    const dealt = [...E.state.game.hand, ...E2.state.game.hand, E.state.game.black];
    ok(r.ok && dealt.length === 21 && dealt.every((c) => TEMY.categoriesOf(c.text).every((k) => ['bezne', 'net'].includes(k))), 'rozdali sa len karty zo zapnutých tém');
    await E2.call('room:leave');
    E2.s.close();
    await E.call('room:create', { gameId: 'cah', settings: { cats: ['nezmysel'] } });
    await wait(100);
    ok(E.state.settings.cats.length === TEMY.ALL.length, 'neplatný výber tém = všetky');
    await E.call('room:leave');
    E.s.close();

    console.log('Lobby a heslo');
    const bad = await A.call('room:create', { gameId: 'cah', name: '<b>Stôl</b>', password: 'tajne', settings: { scoreLimit: 3, rando: true, blanks: true, maxPlayers: 5 } });
    ok(bad.ok && /^[A-Z]{5}$/.test(bad.code), 'stôl založený s kódom ' + bad.code);
    const code = bad.code;
    const list = await B.call('lobby:list');
    ok(list.some((r) => r.code === code && r.locked), 'stôl je v zozname a je zamknutý');
    r = await B.call('room:join', { code });
    ok(r.needPassword && !r.ok, 'bez hesla sa nedá prisadnúť');
    r = await B.call('room:join', { code, password: 'zle' });
    ok(r.error === 'Nesprávne heslo.', 'zlé heslo odmietnuté');
    r = await B.call('room:join', { code, password: ' tajne ' });
    ok(r.ok, 'správne heslo funguje');
    r = await C.call('room:join', { code, password: 'tajne' });
    r = await D.call('room:join', { code, password: 'tajne' });
    await wait(150);
    ok(A.state.players.length === 4, 'pri stole sú 4 hráči');
    r = await B.call('room:start');
    ok(r.error === 'Toto môže len hostiteľ.', 'nehostiteľ nemôže spustiť hru');

    console.log('Chat');
    await B.call('chat:send', { text: 'Ahoj <script>' });
    await wait(100);
    ok(A.chat.some((m) => m.text === 'Ahoj <script>' && m.name === 'Braňo'), 'správa došla (text sa escapuje až v prehliadači)');

    console.log('Hra');
    r = await A.call('room:start');
    ok(r.ok, 'hra spustená');
    await wait(150);
    const g0 = A.state.game;
    ok(g0 && g0.phase === 'playing' && g0.hand.length === 10, 'fáza playing, v ruke 10 kariet');
    ok(g0.players.length === 5 && g0.bot, 'Rando sedí pri stole');
    ok(g0.czarId !== 'rando', 'Rando nie je sudca');

    // vyhodenie počas hry
    r = await A.call('room:kick', { playerId: D.id });
    await wait(150);
    ok(r.ok && D.kicked, 'D bol vyhodený');
    r = await D.call('room:join', { code, password: 'tajne' });
    ok(r.error && /vyhodil/.test(r.error), 'vyhodený sa nevráti');
    ok(A.state.players.length === 3 && A.state.game.players.length === 4, 'v hre ostali 3 ľudia + Rando');

    // reconnect C
    const cid = C.id;
    C.s.disconnect();
    await wait(200);
    ok(A.state.players.find((p) => p.id === cid).online === false, 'C je offline, miesto drží');
    const C2 = client('Cyril');
    const hr = await C2.call('hello', { name: 'Cyril', token: C.token, avatar: '1-1-1-1' });
    await wait(200);
    ok(hr.room === code && C2.state && C2.state.code === code && C2.state.game.hand.length >= 9, 'C sa vrátil k stolu aj s kartami');
    const players = [A, B, C2];

    let rounds = 0;
    const seen = new Set();
    const t0 = Date.now();
    let errors = 0;
    while (Date.now() - t0 < 60000) {
      await wait(120);
      const g = A.state.game;
      if (!g) break;
      if (g.phase === 'over') break;
      for (const p of players) {
        const v = p.state.game;
        if (!v) continue;
        const key = v.round + v.phase + p.name;
        if (v.phase === 'playing' && v.canPlay && !seen.has(key)) {
          seen.add(key);
          const cards = v.hand.slice(0, v.black.pick).map((c) => ({ id: c.id, text: c.blank ? 'vlastná odpoveď' : undefined }));
          const rr = await p.call('game:action', { type: 'play', payload: { cards } });
          if (rr.error) { errors++; console.log('   play error', rr.error); }
        }
        if (v.phase === 'judging' && v.czarId === p.s.id) {}
        if (v.phase === 'judging' && v.czarId && players.find((q) => q.state && q.state.you === v.czarId) === p && !seen.has(key)) {
          seen.add(key);
          // pred otočením nesmie byť vidno autora ani text
          ok(v.table.every((t) => t.cards === null && t.pid === null), `kolo ${v.round}: karty sú lícom nadol a anonymné`);
          const pre = await p.call('game:action', { type: 'pick', payload: { subId: v.table[0].id } });
          ok(pre.error === 'Najprv kartu otoč.', `kolo ${v.round}: neotočenú kartu nemožno vybrať`);
          for (const t of v.table) await p.call('game:action', { type: 'flip', payload: { subId: t.id } });
          await wait(60);
          const v2 = p.state.game;
          ok(v2.table.every((t) => t.revealed && t.cards && t.pid === null), `kolo ${v.round}: otočené, autori stále skrytí`);
          const rr = await p.call('game:action', { type: 'pick', payload: { subId: v2.table[v2.table.length - 1].id } });
          if (rr.error) { errors++; console.log('   pick error', rr.error); }
          rounds++;
        }
        if (v.phase === 'result' && players.find((q) => q.state && q.state.you === v.czarId) === p && !seen.has(key)) {
          seen.add(key);
          ok(v.result && v.result.winnerId && v.table.every((t) => t.pid), `kolo ${v.round}: víťaz ${v.result.winnerId === 'rando' ? 'Rando' : 'hráč'}, autori odhalení`);
          await wait(50);
          await p.call('game:action', { type: 'next' });
        }
      }
    }
    const g = A.state.game;
    ok(errors === 0, 'žiadne chyby pri ťahoch');
    ok(g && g.phase === 'over', `hra skončila po ${g && g.round} kolách`);
    const total = g.players.reduce((n, p) => n + p.score, 0);
    ok(total === rounds, `súčet bodov (${total}) = počet vyhodnotených kôl (${rounds})`);
    ok(g.players.some((p) => p.score === 3), 'niekto má 3 body');
    ok(A.state.status === 'over', 'stav stola je "over"');
    ok(g.history.length === rounds, 'história má všetky kolá');

    // čakajúci hráč sa pýta na výmenu ruky (swap) v novej hre
    r = await A.call('room:start');
    await wait(150);
    ok(r.ok && A.state.game.phase === 'playing' && A.state.game.round === 1, 'nová hra spustená');
    const nonCzar = players.find((p) => p.state.you !== p.state.game.czarId);
    r = await nonCzar.call('game:action', { type: 'swap' });
    ok(r.error && /aspoň 1 bod/.test(r.error), 'reštart vesmíru bez bodu nejde');

    // hostiteľ odíde -> hostiteľ prechádza
    await A.call('room:leave');
    await wait(150);
    ok(B.state.hostId !== A.id && B.state.players.length === 2, 'po odchode hostiteľa je nový hostiteľ');
    ok(B.state.game && B.state.game.players.length === 3, 'hra pokračuje s 2 ľuďmi + Rando');
    await B.call('room:leave');
    await wait(150);
    ok(!C2.state.game, 's jedným človekom sa hra ukončí');
    await C2.call('room:leave');
    await wait(100);
    const after = await D.call('lobby:list');
    ok(!after.some((x) => x.code === code), 'prázdny stôl zmizol');

    for (const c of [A, B, C2, D]) c.s.close();
  } finally {
    srv.kill();
    fs.rmSync(cardsDir, { recursive: true, force: true });
  }
  await restartTest();
  await idleTest();
  console.log(failed ? `\n${failed} TESTOV ZLYHALO` : '\nVšetko prešlo.');
  process.exit(failed ? 1 : 0);
}
async function idleTest() {
  console.log('Opustené stoly');
  // s časovým limitom: počíta kolá
  process.env.CARDS_DIR = FIXTURE_CARDS;
  const cah = require('../server/games/cah');
  await cah.init();
  const mk = (rando) => {
    const settings = cah.normalizeSettings({ roundTime: 45, rando });
    const g = cah.create({ settings, playerIds: ['a', 'b', 'c'], nameOf: (x) => x, isOnline: () => true, log() {}, changed() {} });
    g.start();
    return g;
  };
  const skip = (g) => { const r = g.round; for (let i = 0; i < 9 && g.round === r; i++) g.tick(Date.now() + 1e7); };
  for (const rando of [false, true]) {
    const g = mk(rando);
    skip(g);
    const one = g.idleRounds;
    skip(g);
    ok(one === 1 && g.idleRounds === 2, `dve prázdne kolá sa narátajú (${rando ? 's botom' : 'bez bota'})`);
  }
  const g = mk(false);
  skip(g);
  g.touch();
  skip(g);
  ok(g.idleRounds === 0, 'aktivita počítadlo vynuluje');
  // bez limitu: počíta čas (skrátený na 4 s)
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT: 3997, IDLE_SEC: '4', STATE_FILE: '', CARDS_DIR: FIXTURE_CARDS }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => srv.stdout.on('data', (d) => String(d).includes('beží') && r()));
  try {
    const P = [];
    for (const name of ['Anna', 'Boris', 'Cyril']) {
      const s = io('http://localhost:3997', { transports: ['websocket'], forceNew: true });
      const c = { s };
      s.on('room:state', (v) => { c.state = v; });
      s.on('room:closed', (d) => { c.closed = d; });
      c.call = (ev, data) => new Promise((res) => s.emit(ev, data, (r) => res(r || {})));
      await c.call('hello', { name });
      P.push(c);
    }
    const { code } = await P[0].call('room:create', { gameId: 'cah', settings: { roundTime: 0 } });
    for (const c of P.slice(1)) await c.call('room:join', { code });
    await wait(5000);
    ok(!P[0].closed, 'čakajúci stôl sa po krátkom čase nezavrie');
    await P[0].call('room:start');
    await wait(2800);
    ok(P[1].state.idle && P[1].state.idle.at, 'pred zavretím príde upozornenie');
    P[1].s.emit('active');
    await wait(300);
    ok(!P[0].state.idle, '„Sme tu“ upozornenie zruší');
    await wait(2500);
    ok(!P[0].closed, 'hra po ozvaní pokračuje');
    await wait(2500);
    ok(P.every((c) => c.closed && /minúty/.test(c.closed.reason)), 'opustená hra sa zavrela všetkým');
    ok((await P[0].call('lobby:list')).length === 0 && (await P[0].call('room:peek', { code })).error, 'stôl je vymazaný');
    ok((await P[0].call('room:create', { gameId: 'cah' })).ok, 'hneď sa dá založiť nový');
    for (const c of P) c.s.close();
  } finally {
    srv.kill('SIGKILL');
  }
}

async function restartTest() {
  console.log('Reštart servera');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stav-'));
  addTestDeck(dir);
  const env = { ...process.env, PORT: 3998, STATE_FILE: path.join(dir, 'stav.bin'), CARDS_DIR: dir };
  const boot = async () => {
    const p = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env, stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((r) => p.stdout.on('data', (d) => String(d).includes('beží') && r()));
    return p;
  };
  const join = (token, name) => {
    const s = io('http://localhost:3998', { transports: ['websocket'], forceNew: true, reconnection: false });
    const c = { s, state: null };
    s.on('room:state', (v) => { c.state = v; });
    c.call = (ev, data) => new Promise((res) => s.emit(ev, data, (r) => res(r || {})));
    return c.call('hello', { name, token }).then((r) => Object.assign(c, { token: r.token, id: r.id, room: r.room }));
  };
  let srv = await boot();
  try {
    let a = await join(null, 'Anna');
    let b = await join(null, 'Boris');
    const { code } = await a.call('room:create', { gameId: 'cah', password: 'xyz', settings: { rando: true } });
    await b.call('room:join', { code, password: 'xyz' });
    await a.call('room:start');
    await wait(200);
    const before = JSON.stringify([a, b].map((c) => [c.state.game.black, c.state.game.hand, c.state.game.round, c.state.game.czarId]));
    // Windows ukončí proces bez obsluhy SIGTERM. Počkáme na pravidelné uloženie (3 s).
    if (process.platform === 'win32') await wait(3500);
    srv.kill('SIGTERM');
    await new Promise((r) => srv.once('exit', r));
    srv = await boot();
    a = await join(a.token, 'Anna');
    b = await join(b.token, 'Boris');
    await wait(200);
    ok(a.room === code && b.room === code, 'hráči sú po reštarte pri tom istom stole');
    ok(JSON.stringify([a, b].map((c) => [c.state.game.black, c.state.game.hand, c.state.game.round, c.state.game.czarId])) === before, 'karty, kolo aj sudca ostali rovnaké');
    const c = await join(null, 'Cudzí');
    ok((await c.call('room:join', { code, password: 'zle' })).needPassword, 'heslo stola platí aj po reštarte');
    const p = [a, b].find((x) => x.state.game.canPlay);
    const g = p.state.game;
    const r = await p.call('game:action', { type: 'play', payload: { cards: g.hand.slice(0, g.black.pick).map((x) => ({ id: x.id, text: x.blank ? 'test' : undefined })) } });
    ok(r.ok, 'po reštarte sa dá hrať ďalej');
    for (const x of [a, b, c]) x.s.close();
  } finally {
    srv.kill('SIGKILL');
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
