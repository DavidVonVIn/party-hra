'use strict';
/*
 * Spoločný základ hier, kde má v každom kole jeden hráč hlavnú úlohu (vymýšľa slovo, kreslí).
 * Rieši poradie, body, koniec hry, odchody, výpadky a nečinnosť.
 */
const U = require('../util');

const RESULT_MS = 10000;
const AWAY_MS = 45000;

const COMMON_SCHEMA = [
  { key: 'maxPlayers', adv: true, label: 'Maximum hráčov', type: 'range', min: 2, max: 20 },
  { key: 'laps', adv: true, label: 'Koľkokrát príde každý na rad', type: 'range', min: 1, max: 5 },
];

function normalize(schema, defaults, input) {
  const s = input || {};
  const out = {};
  for (const f of schema) {
    const d = defaults[f.key];
    const v = s[f.key];
    if (f.type === 'range') out[f.key] = U.clampInt(v, f.min, f.max, d);
    else if (f.type === 'bool') out[f.key] = typeof v === 'boolean' ? v : d;
    else if (f.type === 'select') {
      const hit = f.options.find((o) => String(o[0]) === String(v));
      out[f.key] = hit ? hit[0] : d;
    } else if (f.type === 'chips') {
      const ids = f.options.map((o) => o.id).filter((id) => Array.isArray(v) && v.includes(id));
      out[f.key] = ids.length ? ids : d;
    }
  }
  return out;
}

class RoundGame {
  constructor(ctx) {
    this.ctx = ctx;
    this.s = ctx.settings;
    this.players = new Map();
    this.order = [];
    this.round = 0;
    this.total = 0;
    this.leaderId = null;
    this.leaderPos = -1;
    this.leaderSeen = Date.now();
    this.phase = 'choose';
    this.deadline = null;
    this.result = null;
    this.history = [];
    this.offlineSince = new Map();
    this.aborted = null;
    this.active = false;
    this.idleRounds = 0;
  }

  botName() { return null; }
  name(id) { return this.ctx.nameOf(id) || 'Niekto'; }
  isOver() { return this.phase === 'over'; }
  touch() { this.active = true; this.idleRounds = 0; }

  start() {
    for (const id of this.ctx.playerIds) this.addPlayer(id);
    this.leaderPos = U.randomInt(this.order.length) - 1;
    this.total = this.s.laps * this.order.length;
    this.ctx.log(`Hra začína! Kôl: ${this.total}.`);
    this.nextRound();
  }

  nextRound() {
    if (this.order.length < 2) {
      this.aborted = 'Pri stole zostal jediný hráč, hra sa končí.';
      return;
    }
    if (this.round >= this.total) {
      this.phase = 'over';
      this.deadline = null;
      this.leaderId = null;
      return;
    }
    if (this.round > 0) this.idleRounds = this.active ? 0 : this.idleRounds + 1;
    this.active = false;
    this.round++;
    this.result = null;
    this.deadline = null;
    if (this.s.picker === 'host') {
      this.phase = 'choose';
      this.leaderId = null;
      return;
    }
    const n = this.order.length;
    let pos = (this.leaderPos + 1) % n;
    for (let k = 1; k <= n; k++) {
      const p = (this.leaderPos + k) % n;
      if (this.ctx.isOnline(this.order[p])) { pos = p; break; }
    }
    this.lead(pos);
  }

  lead(pos) {
    this.leaderPos = pos;
    this.leaderId = this.order[pos];
    this.leaderSeen = Date.now();
    this.begin();
  }

  addScore(id, n) {
    const p = this.players.get(id);
    if (p) p.score += n;
  }

  endRound(result) {
    this.phase = 'result';
    this.result = { winnerId: null, ...result };
    this.deadline = Date.now() + RESULT_MS;
    if (!result.voided) {
      this.history.unshift({ round: this.round, black: '_', cards: [result.word], winnerId: result.winnerId || this.leaderId, czarId: this.leaderId });
      if (this.history.length > 30) this.history.pop();
    } else this.ctx.log(result.reason);
  }

  voidRound(reason) { this.endRound({ voided: true, reason }); }

  // akcie spoločné pre všetky takéto hry; vráti null, ak ju má riešiť konkrétna hra
  common(pid, type, payload, who) {
    if (!this.players.has(pid) && !who.host) return { error: 'Nie si v tejto hre.' };
    if (pid === this.leaderId) this.leaderSeen = Date.now();
    if (type === 'choose') {
      if (this.phase !== 'choose') return { error: 'Teraz sa nevyberá.' };
      if (!who.host) return { error: 'Vyberá hostiteľ.' };
      const pos = this.order.indexOf(payload.playerId);
      if (pos < 0) return { error: 'Hráč nie je v hre.' };
      this.lead(pos);
      return { ok: true };
    }
    if (type === 'next') {
      if (this.phase !== 'result') return { error: 'Teraz nie.' };
      if (pid !== this.leaderId && !who.host) return { error: 'Ďalšie kolo spúšťa hostiteľ.' };
      this.nextRound();
      return { ok: true };
    }
    if (type === 'skip') {
      if (!['word', 'guess', 'pick', 'draw'].includes(this.phase)) return { error: 'Teraz nie je čo preskočiť.' };
      if (pid !== this.leaderId && !who.host) return { error: 'Kolo môže preskočiť hostiteľ.' };
      this.voidRound('Kolo sa preskočilo.');
      return { ok: true };
    }
    return null;
  }

  addPlayer(id) {
    if (this.players.has(id) || this.phase === 'over') return;
    this.players.set(id, { id, score: 0 });
    this.order.push(id);
  }

  removePlayer(id) {
    if (!this.players.has(id)) return;
    const i = this.order.indexOf(id);
    this.order.splice(i, 1);
    if (i <= this.leaderPos) this.leaderPos--;
    this.players.delete(id);
    this.offlineSince.delete(id);
    if (this.phase === 'over') return;
    if (this.order.length < 2) {
      this.aborted = 'Pri stole zostal jediný hráč, hra sa končí.';
      return;
    }
    if (id === this.leaderId && !['result', 'choose'].includes(this.phase)) this.voidRound('Hráč, ktorý bol na rade, odišiel. Kolo sa ruší.');
    else if (this.onLeave) this.onLeave(id);
  }

  onPresenceChange(id, online) {
    if (online) this.offlineSince.delete(id);
    else this.offlineSince.set(id, Date.now());
  }

  tick(now) {
    if (this.aborted) return false;
    if (this.phase === 'result' && now >= this.deadline) {
      this.nextRound();
      return true;
    }
    if (['word', 'guess', 'pick', 'draw'].includes(this.phase)) {
      const off = this.offlineSince.get(this.leaderId);
      if (off && now - off > AWAY_MS && now - this.leaderSeen > AWAY_MS) {
        this.voidRound('Hráč, ktorý je na rade, je dlho odpojený. Kolo sa ruší.');
        return true;
      }
      return this.onTick(now);
    }
    return false;
  }

  baseView(viewer) {
    return {
      phase: this.phase,
      round: this.round,
      total: this.total,
      czarId: this.leaderId,
      isLeader: viewer !== null && viewer === this.leaderId,
      inGame: this.players.has(viewer),
      players: this.order.map((id) => ({ id, score: this.players.get(id).score, played: false, required: false })),
      hand: [],
      table: [],
      bot: null,
      result: this.result,
      deadline: this.deadline,
      history: this.history.slice(0, 20),
    };
  }
}

module.exports = { RoundGame, COMMON_SCHEMA, normalize };
