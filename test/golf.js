'use strict';
/*
 * Minigolf: hľadá chyby, na ktoré sa ľudia sťažujú pri podobných hrách. Tisíce náhodných úderov na každej jamke:
 *   loptička nesmie prejsť cez stenu, poskočiť na spoji políčok, zaseknúť sa v prekážke či teleporte,
 *   ostať ležať mimo dráhy, kotúľať sa donekonečna ani získať energiu z ničoho.
 * Potom každú jamku prejde robot s nepresnou rukou a povie, aká je ťažká.
 *
 *   node test/golf.js                rýchla kontrola (súčasť npm test)
 *   node test/golf.js 3000           dôkladná: 3000 úderov na jamku
 *   node test/golf.js 300 more       len jedna mapa
 */
const C = require('../public/golf/core');
const MAPS = require('../public/golf/maps');
const golf = require('../server/games/golf');

const SHOTS = Number(process.argv[2]) || 250;
const ONLY = process.argv[3];
let failed = 0;
const ok = (c, m) => { if (!c) failed++; console.log(c ? '  ✓' : '  ✗', m); };
let seed = 20261224;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.73;
const side = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);

/** prejde táto časť pohybu cez mantinel, ktorý je vyšší než loptička? */
function through(w, x1, y1, x2, y2, z) {
  const l = w.slot(Math.floor(x2 / C.T), Math.floor(y2 / C.T)) || w.segs;
  return l.some((s) => {
    if (side(x1, y1, x2, y2, s.x1, s.y1) * side(x1, y1, x2, y2, s.x2, s.y2) >= 0) return false;
    const a = side(s.x1, s.y1, s.x2, s.y2, x1, y1);
    const b = side(s.x1, s.y1, s.x2, s.y2, x2, y2);
    if (a * b >= 0) return false;
    const u = ((x2 - s.x1) * (s.x2 - s.x1) + (y2 - s.y1) * (s.y2 - s.y1)) / ((s.x2 - s.x1) ** 2 + (s.y2 - s.y1) ** 2);
    if (!s.wall) return false; // schod: dolu sa padať smie, hore ho stráži výška
    return z < s.t1 + (s.t2 - s.t1) * u - 0.11; // o hranu sa v lete smie obtrieť
  });
}
function run(w, b, t, bugs, tag) {
  const t0 = t;
  for (;;) {
    const { x, y, z } = b;
    const r = C.step(w, b, t, null);
    t += C.DT;
    if (![b.x, b.y, b.z, b.vx, b.vy, b.vz].every(Number.isFinite)) { bugs.add('neplatné číslo ' + tag); return ['out', t]; }
    const jumped = Math.hypot(b.x - x, b.y - y) > 0.6; // teleport
    if (!jumped && through(w, x, y, b.x, b.y, Math.min(z, b.z))) { bugs.add(`cez stenu v [${(b.x / C.T).toFixed(1)}, ${(b.y / C.T).toFixed(1)}] ${tag}`); return ['out', t]; }
    if (r) return [r, t];
    if (b.rest) return ['rest', t];
    if (t - t0 > 24) { bugs.add('nezastala ani za 24 s ' + tag); return ['out', t]; }
  }
}
function badRest(w, b) {
  const f = w.tileAt(b.x, b.y);
  if (!f) return 'zastala mimo dráhy';
  if (Math.abs(w.zAt(f, b.x, b.y) - b.z) > 0.05) return 'zastala vo vzduchu alebo pod zemou';
  if (w.left(b.x, b.y) > 900) return 'zastala tam, odkiaľ sa nedá ísť k jamke';
  if (w.things.some((o) => o.k === 'box' && C.inBox(o, b.x, b.y, 0.02))) return 'zastala vo vnútri prekážky';
  if (w.things.some((o) => (o.k === 'port' || o.k === 'gun') && Math.hypot(o.x - b.x, o.y - b.y) < o.r * 0.9)) return 'zastala na teleporte a nič sa nestalo';
  return null;
}

// ---------------------------------------------------------------- 1. náhodné údery
const res = [];
for (const m of MAPS) {
  if (ONLY && m.id !== ONLY) continue;
  console.log(`\n${m.name}`);
  for (const h of m.holes) {
    const w = C.build(h, m);
    const bugs = new Set();
    let b = C.newBall(w);
    let t = rnd() * 30;
    let far = 0;
    for (let i = 0; i < SHOTS; i++) {
      if (i % 12 === 0) b = C.newBall(w);
      const from = { ...b };
      const a = rnd() * Math.PI * 2;
      const p = rnd() < 0.3 ? 1 : 0.05 + rnd() * 0.95;
      const tag = `(z ${(from.x / C.T).toFixed(2)},${(from.y / C.T).toFixed(2)} uhol ${a.toFixed(2)} sila ${p.toFixed(2)} čas ${t.toFixed(2)})`;
      C.shoot(b, a, p);
      const [r, t2] = run(w, b, t, bugs, tag);
      t = t2;
      if (r !== 'rest') { b = r === 'in' ? C.newBall(w) : from; b.rest = true; continue; }
      const why = badRest(w, b);
      if (why) { bugs.add(`${why} v [${(b.x / C.T).toFixed(2)}, ${(b.y / C.T).toFixed(2)}] ${tag}`); b = C.newBall(w); }
      far = Math.max(far, w.left(b.x, b.y));
      // stojaca loptička: pohyblivé prekážky ju môžu odtlačiť, nie rozdrviť ani pretlačiť cez stenu
      if (i % 3 === 0) {
        const c = { ...b };
        for (let k = 0; k < 240 * 9; k++) {
          const { x, y, z } = c;
          const q = C.step(w, c, t, null);
          t += C.DT;
          if (q) break;
          if (Math.hypot(c.x - x, c.y - y) < 0.6 && through(w, x, y, c.x, c.y, Math.min(z, c.z))) { bugs.add(`prekážka ju pretlačila cez stenu v [${(c.x / C.T).toFixed(1)}, ${(c.y / C.T).toFixed(1)}]`); break; }
        }
      }
    }
    // ---- 2. robot s nepresnou rukou
    const games = [];
    const N = Math.max(9, Math.round(SHOTS / 40));
    for (let g = 0; g < N; g++) {
      let q = C.newBall(w);
      let tt = rnd() * 30;
      let n = 0;
      let done = false;
      while (n < 12 && !done) {
        tt += rnd() * 3;
        const look = w.look(q.x, q.y);
        let best = null;
        for (let i = 0; i < 26; i++) {
          const a = rnd() < 0.55 ? look + gauss() * 0.35 : look + (rnd() - 0.5) * 5.6;
          const p = 0.12 + rnd() * 0.88;
          const c = { ...q };
          C.shoot(c, a, p);
          const [r] = run(w, c, tt, bugs, '');
          const s = r === 'in' ? -5 : r === 'rest' ? w.left(c.x, c.y) : 999;
          if (!best || s < best.s) best = { s, a, p };
        }
        const c = { ...q };
        C.shoot(c, best.a + gauss() * 0.045, Math.max(0.05, Math.min(1, best.p * (1 + gauss() * 0.09))));
        const [r, t2] = run(w, c, tt + gauss() * 0.12, bugs, '');
        n++;
        tt = t2;
        if (r === 'in') done = true;
        else if (r === 'rest') q = c;
        else n++;
      }
      games.push(done ? n : 13);
    }
    games.sort((a, b2) => a - b2);
    const avg = games.reduce((a, c) => a + c, 0) / N;
    res.push({ h, avg, best: games[0] });
    const hard = avg > 9.5 ? 'priťažká' : avg < 1.6 ? 'priľahká' : '';
    if (hard) bugs.add(`${hard}: robot potrebuje priemerne ${avg.toFixed(1)} úderov`);
    ok(!bugs.size, `${h.n}: par ${h.par}, robot najlepšie ${games[0]}, priemer ${avg.toFixed(1)}`);
    [...bugs].slice(0, 4).forEach((x) => console.log('      ' + x));
  }
}

// ---------------------------------------------------------------- 3. zákony fyziky
if (!ONLY) {
  console.log('\nFyzika');
  const long = { n: 'test', par: 1, t: ['1####################2', '4####################3'], tee: [2, 1], cup: [21, 1.8] };
  const w = C.build(long, {});
  let b = { ...C.newBall(w), y: 0.32 };
  C.shoot(b, 0, 0.75);
  let hop = 0;
  let drift = 0;
  for (let i = 0; i < 240 * 9 && !b.rest; i++) {
    C.step(w, b, 0, null);
    hop = Math.max(hop, Math.abs(b.z));
    drift = Math.max(drift, Math.abs(b.y - 0.32));
  }
  ok(hop < 1e-9 && drift < 1e-6 && b.rest, 'po spojoch políčok a popri stene sa kotúľa hladko');

  const d = [];
  for (const p of [0.25, 0.5, 0.75, 1]) {
    b = C.newBall(w);
    C.shoot(b, 0, p);
    let len = 0;
    while (!b.rest) { const x = b.x; C.step(w, b, 0, null); len += Math.abs(b.x - x); }
    d.push(len);
  }
  ok(d.every((x, i) => !i || x > d[i - 1] * 1.25), `silnejší úder = dlhší kotúľ (${d.map((x) => (x / C.T).toFixed(1)).join(', ')} políčka)`);

  let worst = 0;
  for (let i = 0; i < 4000; i++) {
    const A = { n: 0, x: 0, y: 0, z: 0, vx: gauss() * 6, vy: gauss() * 6, rest: false };
    const an = rnd() * 6.3;
    const B = { n: 1, x: Math.cos(an) * 0.35, y: Math.sin(an) * 0.35, z: 0, vx: i % 2 ? 0 : gauss() * 6, vy: 0, rest: i % 2 === 1 };
    const e = A.vx ** 2 + A.vy ** 2 + B.vx ** 2 + B.vy ** 2;
    C.collide([A, B], 1, null);
    worst = Math.max(worst, A.vx ** 2 + A.vy ** 2 + B.vx ** 2 + B.vy ** 2 - e);
  }
  ok(worst < 1e-6, 'zrážka loptičiek nevyrobí energiu z ničoho');

  // teleporty: východ nesmie ležať v inom teleporte ani v dele
  ok(MAPS.every((m) => m.holes.every((h) => { const q = C.build(h, m); return q.things.filter((o) => o.k === 'port').every((o) => q.tileAt(o.tx, o.ty) && !q.things.some((x) => (x.k === 'port' || x.k === 'gun') && Math.hypot(x.x - o.tx, x.y - o.ty) < x.r + 0.5)); })), 'teleporty nejdú dokola');
  ok(MAPS.every((m) => m.holes.every((h) => { const q = C.build(h, m); const n = C.newBall(q); for (let t = 0; t < 30; t += C.DT) { n.rest = true; C.step(q, n, t, null); if (!n.rest || Math.hypot(n.x - q.tee.x, n.y - q.tee.y) > 0.01) return false; } return q.tileAt(q.cup.x, q.cup.y) && q.left(q.tee.x, q.tee.y) < 900; })), 'na odpalisku nikoho nič netrafí a k jamke vedie cesta');

  // -------------------------------------------------------------- 4. pravidlá: 20 hráčov naraz
  console.log('\nPravidlá');
  const ids = Array.from({ length: 20 }, (_, i) => 'p' + i);
  const offline = new Set();
  const mk = (set, who = ids) => {
    const g = golf.create({ settings: golf.normalizeSettings(set), playerIds: who, nameOf: (x) => x, isOnline: (x) => !offline.has(x), log() {} });
    g.start();
    return g;
  };
  let clock = Date.now();
  const real = Date.now;
  Date.now = () => clock;
  const go = (g, s) => { const out = []; for (let i = 0; i < s * 30; i++) { clock += 33; const r = g.advance(clock); if (r) out.push(r); g.tick(clock); } return out; };

  let g = mk({ map: 'candy', holes: 6, hit: 'hard', limit: 8 });
  let wild = 0;
  for (let k = 0; k < 14; k++) {
    for (const id of ids) g.action(id, 'shot', { a: rnd() * 6.28, p: 0.3 + rnd() * 0.7 });
    go(g, 3);
    if (g.phase !== 'play') break;
    const q = g.world();
    for (const p of g.players.values()) if (p.state === 'play' && p.ball.rest && !q.tileAt(p.ball.x, p.ball.y)) wild++;
  }
  ok(!wild, '20 hráčov naraz so silnými zrážkami: nikto neskončí mimo dráhy');

  g = mk({ map: 'candy', holes: 3, limit: 5, holeTime: 120 }, ['a', 'b']);
  ok(g.action('a', 'shot', { a: NaN, p: 1 }).error && g.action('a', 'shot', { a: 0, p: 'x' }).error && g.action('x', 'shot', { a: 0, p: 1 }).error, 'nezmyselný úder alebo cudzí hráč neprejde');
  g.action('a', 'shot', { a: 4.7, p: 1 });
  ok(g.action('a', 'shot', { a: 0, p: 1 }).error, 'kým sa loptička kotúľa, druhý úder nejde');
  for (let i = 0; i < 60 && g.phase === 'play'; i++) { go(g, 1.5); g.action('a', 'shot', { a: 4.71, p: 0.12 }); g.action('b', 'shot', { a: 4.71, p: 0.12 }); }
  const lim = Math.max(5, g.world().par + 3);
  ok(g.phase === 'result' && [...g.players.values()].every((p) => (p.state === 'in' ? p.holes[0] <= lim : p.holes[0] === lim + 1)), 'kto minie všetky údery, má zapísaný limit + 1, takže úspech posledným úderom sa oplatí');
  go(g, 13);
  ok(g.phase === 'play' && g.round === 2, 'ďalšia jamka začne sama');
  offline.add('b');
  go(g, 124);
  ok(['a', 'b'].every((id) => g.players.get(id).holes[1] === g.world().par + 3), 'komu dôjde čas alebo vypadne internet, dostane mierny trest a nikoho nezdrží');
  offline.clear();
  g.addPlayer('c');
  ok(g.players.get('c').holes.length === g.round - (g.phase === 'play' ? 1 : 0), 'kto príde neskôr, má dopísané zmeškané jamky');

  // zrážka: stojaca loptička sa pohne, vypnuté triafanie = prejde cez
  for (const [hit, want] of [['on', true], ['off', false]]) {
    g = mk({ map: 'klasika', holes: 3, hit }, ['a', 'b']);
    g.list[0] = { m: 'klasika', h: MAPS.find((m) => m.id === 'klasika').holes.findIndex((h) => h.n === 'Labyrint') };
    for (const q of g.players.values()) g.tee(q);
    const [a, b2] = [g.players.get('a'), g.players.get('b')];
    a.strokes = b2.strokes = 1;
    Object.assign(b2.ball, { x: a.ball.x, y: a.ball.y - 2.2 });
    g.action('a', 'shot', { a: -Math.PI / 2, p: 0.5 });
    const hits = go(g, 1).flatMap((r) => (r.p ? r.p.e : [])).filter((e) => e[0] === 'b').length;
    ok(hits > 0 === want, want ? 'loptičky sa dajú navzájom odpáliť' : 'pri vypnutom triafaní cez seba prejdú');
  }
  // do vody ma zhodil súper: bez trestu; sám: trest
  g = mk({ map: 'candy', holes: 3, penalty: 1 }, ['a', 'b']);
  g.round = 3;
  g.list[2] = { m: 'candy', h: MAPS.find((m) => m.id === 'candy').holes.findIndex((h) => h.n === 'Čokoládová rieka') };
  g.tee(g.players.get('a'));
  g.tee(g.players.get('b'));
  g.holeAt = clock;
  g.simT = 0;
  const [pa, pb] = [g.players.get('a'), g.players.get('b')];
  pa.strokes = pb.strokes = 1;
  Object.assign(pb.ball, { x: 6.9, y: 10.6, by: null });
  pb.safe = { x: 6.9, y: 10.6, z: 0 };
  Object.assign(pa.ball, { x: 6.9, y: 13 });
  g.action('a', 'shot', { a: -Math.PI / 2, p: 0.55 });
  const evs = go(g, 4).flatMap((r) => (r.p ? r.p.e : []));
  ok(evs.some((e) => e[0] === 'o' && e[1] === pb.n && e[2] === 0) && pb.strokes === 1 && pb.ball.x === 6.9, 'koho súper zhodí do rieky, vráti sa bez trestu');
  Date.now = real;

  const t0 = process.hrtime.bigint();
  // aktualizácia hry uprostred jamky: loptičky sa vrátia na odpalisko, výsledky zostanú
  g = mk({ map: 'telo', holes: 3 }, ['a']);
  Object.assign(g, { ver: 'stara' });
  Object.assign(g.players.get('a'), { strokes: 4, holes: [7], ball: { ...g.players.get('a').ball, x: -50, y: -50 } });
  g.advance(Date.now());
  const re = g.players.get('a');
  ok(re.strokes === 0 && re.holes[0] === 7 && g.world().tileAt(re.ball.x, re.ball.y), 'po aktualizácii ide jamka odznova a výsledky zostanú');

  g = mk({ map: 'salas', holes: 6 });
  Date.now = () => clock;
  for (const id of ids) g.action(id, 'shot', { a: rnd() * 6.28, p: 1 });
  go(g, 5);
  Date.now = real;
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  ok(ms < 1500, `5 sekúnd hry s 20 loptičkami vypočíta server za ${ms.toFixed(0)} ms`);
}
console.log(failed ? `\nZLYHALO: ${failed}` : '\nMinigolf: všetko prešlo');
process.exit(failed ? 1 : 0);
