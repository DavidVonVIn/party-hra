'use strict';
/*
 * Minigolf. Všetci hrajú naraz na tej istej dráhe a môžu do seba trafiť.
 * Loptičky počíta len server (advance beží 30× za sekundu), prehliadač ich iba kreslí.
 */
const C = require('../../public/golf/core');
const MAPS = require('../../public/golf/maps');
const U = require('../util');
const { normalize } = require('./round-game');

// odtlačok máp: po aktualizácii hry sa rozohraná jamka začne odznova, lebo dráha mohla zmeniť tvar
const VER = require('crypto').createHash('md5').update(JSON.stringify(MAPS)).digest('hex').slice(0, 10);
const LOOKS = { c: 20, s: 10 }; // koľko farieb a vzorov loptičky pozná balls.js
const RESULT_MS = 12000;
const END_MS = 1500; // chvíľa, kým všetci vidia posledný úder
const GRACE_MS = 6000; // po vypršaní času ešte môžu dobehnúť loptičky, čo sú v pohybe

const settingsSchema = [
  { key: 'map', label: 'Mapa', type: 'select', options: [...MAPS.map((m) => [m.id, `${m.name}: ${m.desc.charAt(0).toLowerCase()}${m.desc.slice(1)}`]), ['mix', 'Mix: jamky zo všetkých máp']] },
  { key: 'holes', label: 'Počet jamiek', type: 'select', options: [[3, '3 jamky (asi 5 minút)'], [6, '6 jamiek (asi 10 minút)'], [9, '9 jamiek (asi 20 minút)'], [15, '15 jamiek, celá mapa (asi 30 minút)'], [30, '30 jamiek, dve mapy (asi hodinu)'], [90, '90 jamiek, šesť máp (asi 3 hodiny)'], [165, '165 jamiek, všetkých jedenásť máp']] },
  { key: 'limit', label: 'Najviac úderov na jamku', type: 'select', options: [[5, '5 úderov'], [6, '6 úderov'], [8, '8 úderov'], [10, '10 úderov'], [12, '12 úderov'], [15, '15 úderov'], [0, 'Bez limitu']] },
  { key: 'hit', label: 'Triafanie loptičiek', type: 'select', options: [['on', 'Zapnuté: môžete sa navzájom odpáliť'], ['hard', 'Silné: zásah poriadne nakopne'], ['off', 'Vypnuté: loptičky cez seba prejdú']] },
  { key: 'holeTime', label: 'Čas na jamku', type: 'select', options: [[60, '1 minúta'], [90, '1,5 minúty'], [120, '2 minúty'], [180, '3 minúty'], [240, '4 minúty'], [300, '5 minút'], [0, 'Bez limitu']] },
  { key: 'penalty', adv: true, label: 'Trest za vypadnutie z dráhy', type: 'select', options: [[0, 'Bez trestu, len sa vrátiš'], [1, 'Jeden úder navyše'], [2, 'Dva údery navyše']] },
  { key: 'aim', adv: true, label: 'Zameriavač', type: 'select', options: [['short', 'Krátky: len smer a sila'], ['long', 'Dlhý: ukáže aj prvý odraz'], ['off', 'Vypnutý: od oka']] },
  { key: 'moon', adv: true, label: 'Mesačná gravitácia', type: 'bool', hint: 'Slabšie kopce a dlhšie skoky na každej mape.' },
  { key: 'maxPlayers', adv: true, label: 'Maximum hráčov', type: 'range', min: 2, max: 20 },
];
const defaultSettings = () => ({ map: 'candy', holes: 9, limit: 10, hit: 'on', holeTime: 120, penalty: 0, aim: 'short', moon: false, maxPlayers: 20 });

// postavené dráhy sa pamätajú, hra si drží len ich označenie
const worlds = new Map();
function world(map, idx, moon) {
  const key = map + idx + (moon ? 'm' : '');
  if (!worlds.has(key)) {
    const m = MAPS.find((x) => x.id === map);
    worlds.set(key, C.build(m.holes[idx], { g: C.gravity(m, moon) }));
  }
  return worlds.get(key);
}

const r3 = (v) => Math.round(v * 1000) / 1000;
const strokesText = (n) => `${n} ${n === 1 ? 'úder' : n < 5 ? 'údery' : 'úderov'}`;

class Golf {
  constructor(ctx) {
    this.ctx = ctx;
    this.ver = null; // nastaví sa pri štarte; hra uložená staršou verziou ho nemá
    this.s = ctx.settings;
    this.players = new Map();
    this.gone = new Map(); // kto odišiel, má pri návrate svoje výsledky
    this.order = [];
    this.list = [];
    this.round = 0;
    this.total = 0;
    this.nextN = 0;
    this.phase = 'play';
    this.holeAt = 0;
    this.simT = 0;
    this.deadline = null;
    this.endAt = null;
    this.result = null;
    this.history = [];
    this.aborted = null;
    this.active = false;
    this.idleRounds = 0;
    this.settled = true;
  }

  botName() { return null; }
  name(id) { return this.ctx.nameOf(id) || 'Niekto'; }
  isOver() { return this.phase === 'over'; }
  touch() { this.active = true; this.idleRounds = 0; }
  get hole() { return this.list[this.round - 1]; }
  world() { return world(this.hole.m, this.hole.h, this.s.moon); }

  start() {
    this.ver = VER;
    const n = this.s.holes;
    if (this.s.map === 'mix') {
      const all = MAPS.flatMap((m) => m.holes.map((_, h) => ({ m: m.id, h })));
      // od ľahších jamiek k ťažším
      this.list = U.shuffle(all).slice(0, n).sort((a, b) => a.h - b.h);
    } else {
      const from = MAPS.findIndex((m) => m.id === this.s.map);
      for (let k = 0; this.list.length < n; k++) {
        const m = MAPS[(from + k) % MAPS.length];
        const total = m.holes.length;
        const want = Math.min(total, n - this.list.length);
        // kratšia hra: z každej časti mapy jedna náhodná, takže ide od ľahších k ťažším a zakaždým je iná
        for (let i = 0; i < want; i++) {
          const lo = Math.floor((i * total) / want);
          const hi = Math.floor(((i + 1) * total) / want);
          this.list.push({ m: m.id, h: lo + Math.floor(Math.random() * (hi - lo)) });
        }
      }
    }
    this.total = this.list.length;
    for (const id of this.ctx.playerIds) this.addPlayer(id);
    this.ctx.log(`Minigolf začína! Jamiek: ${this.total}. Vyhráva najmenej úderov.`);
    this.nextHole();
  }

  addPlayer(id) {
    if (this.players.has(id) || this.phase === 'over') return;
    // kto príde neskôr, má za zmeškané jamky par + 2
    const old = this.gone.get(id);
    const past = this.list.slice(0, Math.max(0, this.phase === 'play' && this.round ? this.round - 1 : this.round)).map((h, i) => (old && i < old.holes.length ? old.holes[i] : h.void ? 0 : MAPS.find((m) => m.id === h.m).holes[h.h].par + 2));
    const p = { id, look: old ? old.look : { c: this.nextN % LOOKS.c, s: 0 }, n: old ? old.n : this.nextN++, holes: past, strokes: 0, state: 'play', ball: null, safe: null };
    this.gone.delete(id);
    this.players.set(id, p);
    this.order.push(id);
    if (this.round && this.phase === 'play') {
      this.tee(p);
      // odísť a vrátiť sa neznamená nový pokus na tej istej jamke
      if (old && old.round === this.round) Object.assign(p, { strokes: old.strokes, state: old.state });
    }
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.gone.set(id, { holes: p.holes, look: p.look, n: p.n, round: this.round, strokes: p.strokes, state: p.state });
    this.players.delete(id);
    this.order = this.order.filter((x) => x !== id);
  }

  onPresenceChange() { /* kto vypadne, nikoho nezdrží a po návrate pokračuje */ }

  tee(p) {
    p.strokes = 0;
    p.state = 'play';
    p.ball = C.newBall(this.world());
    p.ball.n = p.n;
    p.ball.by = null;
    p.safe = { x: p.ball.x, y: p.ball.y, z: p.ball.z };
  }

  nextHole() {
    if (this.round >= this.total) {
      this.phase = 'over';
      this.deadline = null;
      const best = Math.min(...this.order.map((id) => this.sum(id)));
      const top = this.order.filter((id) => this.sum(id) === best).map((id) => this.name(id));
      if (top.length) this.ctx.log(`Minigolf ${top.length > 1 ? 'vyhrávajú' : 'vyhráva'} ${top.join(' a ')}: ${strokesText(best)}.`);
      return;
    }
    if (this.round > 0) this.idleRounds = this.active ? 0 : this.idleRounds + 1;
    this.active = false;
    this.round++;
    this.phase = 'play';
    this.result = null;
    this.endAt = null;
    this.simT = 0;
    this.holeAt = Date.now();
    this.deadline = this.s.holeTime ? Date.now() + this.s.holeTime * 1000 : null;
    for (const p of this.players.values()) this.tee(p);
  }

  sum(id) {
    return this.players.get(id).holes.reduce((a, b) => a + b, 0);
  }

  /** limit úderov; na dlhých jamkách nikdy nie menej než par + 3 */
  get max() {
    return this.s.limit ? Math.max(this.s.limit, this.world().par + 3) : 0;
  }

  // koľko sa zapíše hráčovi, ktorý jamku nedohral
  failScore(p) {
    const par = this.world().par;
    const max = this.max ? this.max + 1 : Math.max(par + 4, p.strokes + 2);
    if (p.state === 'max') return max;
    // došiel čas alebo vypadol internet: miernejšie než minutý limit
    return Math.min(max, Math.max(par + 3, p.strokes + (this.ctx.isOnline(p.id) ? 2 : 1)));
  }

  action(pid, type, payload, who = {}) {
    if (type === 'next') {
      if (this.phase !== 'result') return { error: 'Teraz nie.' };
      if (!who.host) return { error: 'Ďalšiu jamku spúšťa hostiteľ.' };
      this.nextHole();
      return { ok: true };
    }
    if (type === 'skip') {
      if (this.phase !== 'play') return { error: 'Teraz nie je čo preskočiť.' };
      if (!who.host) return { error: 'Jamku môže preskočiť hostiteľ.' };
      this.finishHole(true);
      return { ok: true };
    }
    if (type === 'end') {
      if (this.phase !== 'play') return { error: 'Jamka už skončila.' };
      if (!who.host) return { error: 'Jamku môže ukončiť hostiteľ.' };
      this.finishHole(false);
      return { ok: true };
    }
    const p = this.players.get(pid);
    if (!p) return { error: 'Nie si v tejto hre.' };
    if (type === 'ball') {
      const { c, s } = payload;
      if (![c, s].every(Number.isInteger) || c < 0 || s < 0 || c >= LOOKS.c || s >= LOOKS.s) return { error: 'Takú loptičku nemáme.' };
      p.look = { c, s };
      return { ok: true };
    }
    if (type !== 'shot') return { error: 'Neznámy ťah.' };
    const a = Number(payload.a);
    const pw = Number(payload.p);
    if (!Number.isFinite(a) || !Number.isFinite(pw) || pw <= 0) return { error: 'Neplatný úder.' };
    if (this.phase !== 'play' || p.state !== 'play') return { error: 'Túto jamku si už dohral(a).' };
    if (this.deadline && Date.now() >= this.deadline) return { error: 'Čas vypršal.' };
    if (!p.ball.rest) return { error: 'Počkaj, kým loptička zastane.' };
    p.strokes++;
    p.safe = { x: p.ball.x, y: p.ball.y, z: p.ball.z };
    p.ball.by = null;
    C.shoot(p.ball, a % (Math.PI * 2), Math.min(1, pw));
    return { ok: true, strokes: p.strokes };
  }

  /** posunie loptičky do súčasnosti; vráti, čo treba rozoslať */
  advance(now) {
    if (this.phase !== 'play' || this.aborted) return null;
    if (this.ver !== VER) {
      this.ver = VER;
      this.holeAt = now;
      this.simT = 0;
      this.endAt = null;
      this.deadline = this.s.holeTime ? now + this.s.holeTime * 1000 : null;
      for (const p of this.players.values()) this.tee(p);
      this.ctx.log('Hra sa aktualizovala, táto jamka ide odznova.');
      return { p: null, changed: true };
    }
    let t = (now - this.holeAt) / 1000;
    if (t - this.simT > 1.5) {
      // server stál alebo sa reštartoval: čas dráhy pokračuje odtiaľ, kde skončil
      this.holeAt = now - this.simT * 1000 - 30;
      t = this.simT + 0.03;
    }
    const w = this.world();
    const ev = [];
    const live = [...this.players.values()].filter((p) => p.state === 'play' && p.strokes > 0);
    const force = this.s.hit === 'hard' ? 1.75 : 1;
    let changed = false;
    const was = live.map((p) => p.ball.rest);
    while (this.simT + C.DT <= t) {
      this.simT += C.DT;
      let moving = 0;
      for (const p of live) {
        if (p.state !== 'play') continue;
        const b = p.ball;
        const rest = b.rest;
        const r = C.step(w, b, this.simT, ev);
        if (r === 'in') {
          p.state = 'in';
          changed = true;
          ev.push(['i', p.n, p.strokes]);
        } else if (r === 'out') {
          // kto do vody spadol sám, má trest; koho tam zhodili, nie
          const pen = b.by === null ? this.s.penalty : 0;
          p.strokes += pen;
          ev.push(['o', p.n, pen, r3(b.x), r3(b.y)]);
          Object.assign(b, C.newBall(w), p.safe, { n: p.n, by: null });
          this.settle(p, ev);
          changed = true;
        } else if (b.rest && !rest) {
          b.by = null;
          p.safe = { x: b.x, y: b.y, z: b.z };
          this.settle(p, ev);
          changed = true;
        }
        if (!b.rest && p.state === 'play') moving++;
      }
      if (moving && this.s.hit !== 'off') {
        const still = live.filter((p) => p.state === 'play' && p.ball.rest);
        C.collide(live.filter((p) => p.state === 'play').map((p) => p.ball), force, ev);
        if (still.some((p) => !p.ball.rest)) changed = true; // koho trafili, nech hneď vie, že sa hýbe
      }
    }

    // koniec jamky: všetci pripojení dohrali, alebo vypršal čas
    const on = [...this.players.values()].filter((p) => this.ctx.isOnline(p.id));
    const late = this.deadline && now >= this.deadline;
    const rolling = live.some((p) => p.state === 'play' && !p.ball.rest);
    const done = on.length > 0 && on.every((p) => p.state !== 'play');
    if ((done || (late && (!rolling || now >= this.deadline + GRACE_MS))) && !this.endAt) this.endAt = now + END_MS;
    if (this.endAt && now >= this.endAt) {
      this.finishHole(false);
      return { p: null, changed: true };
    }

    const b = [];
    let last = ev.length > 0;
    live.forEach((p, k) => {
      if (p.state !== 'play' || (p.ball.rest && was[k])) return;
      if (p.ball.rest) last = true;
      b.push([p.n, r3(p.ball.x), r3(p.ball.y), r3(p.ball.z)]);
    });
    return { p: b.length || ev.length ? { r: this.round, t: r3(this.simT), b, e: ev } : null, sure: last, changed };
  }

  settle(p, ev) {
    if (this.max && p.strokes >= this.max && p.state === 'play') {
      p.state = 'max';
      ev.push(['m', p.n]);
    }
  }

  finishHole(voided) {
    const w = this.world();
    const rows = [];
    for (const p of this.players.values()) {
      const ok = p.state === 'in';
      const n = ok ? p.strokes : this.failScore(p);
      if (!voided) p.holes.push(n);
      if (p.state === 'play') p.state = 'time';
      rows.push({ id: p.id, n, ok });
    }
    const best = rows.filter((x) => x.ok).sort((a, b) => a.n - b.n)[0];
    const top = best ? rows.filter((x) => x.ok && x.n === best.n) : [];
    this.phase = 'result';
    this.endAt = null;
    this.deadline = Date.now() + RESULT_MS;
    if (voided) {
      this.hole.void = true;
      this.result = { voided: true, winnerId: null, rows: [], reason: 'Hostiteľ jamku preskočil, nepočíta sa.' };
      for (const p of this.players.values()) p.holes.push(0);
      return;
    }
    this.result = { winnerId: top.length === 1 ? top[0].id : null, rows };
    if (best) {
      this.history.unshift({ round: this.round, black: `Jamka ${this.round}, ${w.name}: _`, cards: [`${top.map((x) => this.name(x.id)).join(', ')} na ${strokesText(best.n)}`], winnerId: top[0].id, czarId: null });
      for (const x of top) if (x.n === 1) this.ctx.log(`${this.name(x.id)} dáva eso na jamke ${w.name}!`);
    }
  }

  tick(now) {
    if (this.aborted) return false;
    if (this.phase === 'result' && this.deadline && now >= this.deadline) {
      this.nextHole();
      return true;
    }
    return false;
  }

  viewFor(viewer) {
    const over = this.phase === 'over';
    const h = this.hole || this.list[this.list.length - 1];
    const w = world(h.m, h.h, this.s.moon);
    return {
      kind: 'golf',
      phase: this.phase,
      tone: { play: 'playing', result: 'result' }[this.phase] || this.phase,
      round: this.round,
      total: this.total,
      czarId: null,
      isLeader: false,
      lowWins: true,
      inGame: this.players.has(viewer),
      hole: { map: h.m, i: h.h, name: w.name, par: w.par },
      moon: this.s.moon,
      limit: this.max,
      hit: this.s.hit,
      aim: this.s.aim,
      time: this.phase === 'play' ? r3((Date.now() - this.holeAt) / 1000) : null,
      players: this.order.map((id) => {
        const p = this.players.get(id);
        const playing = this.phase === 'play';
        return {
          id,
          n: p.n,
          c: p.look.c,
          s: p.look.s,
          score: this.sum(id) + (playing ? p.strokes : 0),
          strokes: p.strokes,
          state: p.state,
          holes: p.holes,
          required: playing,
          played: playing && p.state !== 'play',
          ball: playing && p.ball && p.state === 'play' ? [r3(p.ball.x), r3(p.ball.y), r3(p.ball.z)] : null,
          rest: !p.ball || p.ball.rest,
        };
      }),
      hand: [],
      table: [],
      bot: null,
      result: this.result,
      deadline: over ? null : this.deadline,
      history: this.history.slice(0, 36),
    };
  }
}

module.exports = {
  id: 'golf',
  name: 'Minigolf',
  tagline: 'Jedenásť máp, 165 jamiek, pohyblivé prekážky a loptičky, do ktorých sa dá trafiť. Najmenej úderov vyhráva.',
  minPlayers: 1,
  maxPlayers: 20,
  steps: [['Zamier', 'Potiahni prstom alebo myšou dozadu, ako prak.'], ['Pusti', 'Čím dlhší ťah, tým silnejší úder.'], ['Do jamky', 'Hráte všetci naraz. Súpera môžeš odpáliť.']],
  settingsSchema,
  defaultSettings,
  normalizeSettings: (s) => normalize(settingsSchema, defaultSettings(), s),
  canStart: (ids) => (ids.length < 1 ? 'Na hru treba aspoň jedného hráča.' : null),
  create: (ctx) => new Golf(ctx),
};
