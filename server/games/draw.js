'use strict';
/*
 * Čmáranica. Maliar kreslí slovo, ostatní hádajú. Kresliť sa dá na vlastnom telefóne
 * alebo na jednom spoločnom tablete, ktorý si maliari podávajú.
 */
const U = require('../util');
const W = require('./words');
const { RoundGame, COMMON_SCHEMA, normalize } = require('./round-game');

const PICK_MS = 45000;
const MAX_POINTS = 60000;
const SIZE = [1600, 1200];
const COLORS = 12;
const WIDTHS = [6, 14, 34, 80];

const settingsSchema = [
  { key: 'mode', label: 'Ako sa háda', type: 'select', options: [['app', 'V telefóne: písaním'], ['live', 'Naživo: kričíte a maliar ťukne na toho, kto uhádol']] },
  { key: 'picker', label: 'Kto je maliar', type: 'select', options: [['rotate', 'Všetci sa striedajú'], ['host', 'Pred každým kolom vyberie hostiteľ']] },
  { key: 'drawTime', label: 'Čas na kreslenie', type: 'select', options: [[60, '1 minúta'], [90, '1,5 minúty'], [120, '2 minúty'], [180, '3 minúty']] },
  { key: 'hints', adv: true, label: 'Pomôcky', type: 'bool', hint: 'V polovici času a tesne pred koncom sa odkryje písmeno.' },
  { key: 'ownWord', adv: true, label: 'Vlastné slovo', type: 'bool', hint: 'Maliar môže namiesto ponuky napísať svoje slovo.' },
  { key: 'words', label: 'Témy slov', type: 'chips', options: W.CATEGORIES.map((c) => ({ id: c.id, name: c.name, count: c.words.length })) },
  ...COMMON_SCHEMA,
];
const defaultSettings = () => ({ mode: 'app', picker: 'rotate', drawTime: 90, hints: true, ownWord: true, words: W.CATEGORIES.filter((c) => !c.off).map((c) => c.id), maxPlayers: 20, laps: 1 });

const int = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v)) || 0));

class Draw extends RoundGame {
  begin() {
    this.phase = 'pick';
    this.word = '';
    this.strokes = [];
    this.points = 0;
    this.guesses = [];
    this.solvers = [];
    this.shown = [];
    this.used = this.used || [];
    this.choices = this.offer();
    this.deadline = Date.now() + PICK_MS;
  }

  // tri slová, ktoré v tejto hre ešte neboli
  offer() {
    const all = W.CATEGORIES.filter((c) => this.s.words.includes(c.id)).flatMap((c) => c.words);
    let pool = all.filter((x) => !this.used.includes(x));
    if (pool.length < 3) {
      this.used = [];
      pool = all;
    }
    const out = U.shuffle([...pool]).slice(0, 3);
    this.used.push(...out);
    return out;
  }

  guessers() {
    return this.order.filter((id) => id !== this.leaderId);
  }

  startDraw(word) {
    this.word = word;
    this.phase = 'draw';
    this.startedAt = Date.now();
    this.deadline = Date.now() + this.s.drawTime * 1000;
    this.shown = [];
  }

  action(pid, type, payload, who = {}) {
    const c = this.common(pid, type, payload, who);
    if (c) return c;
    if (type === 'word') {
      if (this.phase !== 'pick' || pid !== this.leaderId) return { error: 'Slovo teraz nevyberáš ty.' };
      if (Number.isInteger(payload.index) && this.choices[payload.index]) {
        this.startDraw(this.choices[payload.index]);
        return { ok: true };
      }
      if (!this.s.ownWord) return { error: 'Vyber jedno z ponúknutých slov.' };
      const word = U.cleanString(payload.word, 30).normalize('NFC');
      if (!/^[\p{L}\p{N} \-]+$/u.test(word) || W.key(word).length < 2) return { error: 'Napíš slovo z písmen, aspoň 2 znaky.' };
      this.startDraw(word);
      return { ok: true };
    }
    if (type === 'guess') return this.guess(pid, payload.text);
    if (type === 'award') {
      if (this.phase !== 'draw' || this.s.mode !== 'live' || pid !== this.leaderId) return { error: 'Teraz nie.' };
      if (!this.guessers().includes(payload.playerId)) return { error: 'Vyber hráča, ktorý hádal.' };
      this.addScore(payload.playerId, 5);
      this.addScore(this.leaderId, 3);
      this.solvers = [payload.playerId];
      this.finish();
      return { ok: true };
    }
    return { error: 'Neznámy ťah.' };
  }

  // Správny tip vidí len server; blízky tip sa ukáže iba tomu, kto ho napísal.
  guess(pid, raw) {
    if (this.phase !== 'draw') return { error: 'Teraz sa neháda.' };
    if (this.s.mode === 'live') return { error: 'Hádajte nahlas, maliar ťukne na toho, kto uhádol.' };
    if (pid === this.leaderId) return { error: 'Ty kreslíš.' };
    if (this.solvers.includes(pid)) return { error: 'Už si uhádol(a). Neprezrádzaj!' };
    const text = U.cleanString(raw, 40);
    const k = W.key(text);
    if (!k) return { error: 'Napíš tip.' };
    const secret = W.key(this.word);
    if (k === secret) {
      this.addScore(pid, Math.max(2, 5 - this.solvers.length));
      if (this.solvers.length < 4) this.addScore(this.leaderId, 2); // najviac 8, inak by pri veľa hráčoch vyhrával len maliar
      this.solvers.push(pid);
      this.guesses.push({ pid, ok: true });
      if (this.allSolved()) this.finish();
      return { ok: true, hit: true };
    }
    if (W.isClose(k, secret) || (secret.length > 4 && k.includes(secret))) return { ok: true, close: true };
    this.guesses.push({ pid, text });
    if (this.guesses.length > 40) this.guesses.shift();
    return { ok: true };
  }

  allSolved() {
    const left = this.guessers().filter((id) => !this.solvers.includes(id) && this.ctx.isOnline(id));
    return this.solvers.length > 0 && !left.length;
  }

  finish() {
    const w = this.solvers[0] || null;
    this.ctx.log(w ? `Slovo bolo „${this.word}“. Prvý(á) uhádol(a) ${this.name(w)}.` : `Čas vypršal. Slovo bolo „${this.word}“.`);
    this.endRound({ word: this.word, winnerId: w, solvers: [...this.solvers], timeout: !w });
  }

  onChat(pid, text) {
    if (this.phase !== 'draw') return null;
    const k = W.key(text);
    const secret = W.key(this.word);
    if (pid === this.leaderId || this.solvers.includes(pid) || this.s.mode === 'live' || !this.players.has(pid)) {
      return k.includes(secret) ? { error: 'Slovo neprezrádzaj!' } : null;
    }
    if (k === secret || W.isClose(k, secret)) return this.guess(pid, text);
    return k.includes(secret) ? { error: 'Ak vieš slovo, napíš len to slovo.' } : null;
  }

  // Ťahy štetca. Vráti overený ťah na rozoslanie, alebo null.
  draw(op) {
    if (this.phase !== 'draw' || !op || typeof op !== 'object') return null;
    this.leaderSeen = Date.now();
    const pts = () => {
      const p = Array.isArray(op.p) ? op.p.slice(0, 400) : [];
      if (p.length % 2) p.pop();
      return p.map((v, i) => int(v, SIZE[i % 2]));
    };
    if (op.t === 's' || op.t === 'p') {
      if (this.points > MAX_POINTS) return null;
      const p = pts();
      if (!p.length) return null;
      this.points += p.length;
      if (op.t === 's') {
        const st = { c: int(op.c, COLORS - 1), w: WIDTHS.includes(op.w) ? op.w : WIDTHS[1], p };
        this.strokes.push(st);
        return { t: 's', ...st };
      }
      const last = this.strokes[this.strokes.length - 1];
      if (!last) return null;
      last.p.push(...p);
      return { t: 'p', p };
    }
    if (op.t === 'u') {
      const gone = this.strokes.pop();
      if (gone) this.points -= gone.p.length;
      return { t: 'u' };
    }
    if (op.t === 'c') {
      this.strokes = [];
      this.points = 0;
      return { t: 'c' };
    }
    return null;
  }

  onLeave() {
    if (this.phase === 'draw' && this.allSolved()) this.finish();
  }

  onTick(now) {
    if (this.phase === 'pick' && now >= this.deadline) {
      this.startDraw(this.choices[U.randomInt(this.choices.length)]);
      return true;
    }
    if (this.phase !== 'draw') return false;
    if (now >= this.deadline) {
      this.finish();
      return true;
    }
    if (this.s.hints) {
      const part = 1 - (this.deadline - now) / (this.s.drawTime * 1000);
      const letters = [...this.word].map((c, i) => (/\p{L}/u.test(c) ? i : -1)).filter((i) => i >= 0);
      const want = letters.length < 4 ? (part > 0.75 ? 1 : 0) : part > 0.75 ? 2 : part > 0.5 ? 1 : 0;
      if (this.shown.length < want) {
        const rest = letters.filter((i) => !this.shown.includes(i));
        this.shown.push(rest[U.randomInt(rest.length)]);
        return true;
      }
    }
    return false;
  }

  viewFor(viewer) {
    const v = this.baseView(viewer);
    const open = this.phase === 'result' || this.phase === 'over';
    const solvers = this.solvers || [];
    const knows = open || v.isLeader || solvers.includes(viewer);
    return {
      ...v,
      kind: 'draw',
      tone: { choose: 'waiting', pick: 'judging', draw: 'playing' }[this.phase] || this.phase,
      leaderTag: 'MALIAR',
      players: v.players.map((p) => ({ ...p, required: this.phase === 'draw' && this.s.mode === 'app' && p.id !== this.leaderId, played: solvers.includes(p.id) })),
      mode: this.s.mode,
      ownWord: this.s.ownWord,
      choices: v.isLeader && this.phase === 'pick' ? this.choices : null,
      word: knows ? this.word || null : null,
      cells: [...(this.word || '')].map((c, i) => (!/[\p{L}\p{N}]/u.test(c) ? { sep: c } : { c: open || (this.shown || []).includes(i) ? c.toUpperCase() : null })),
      canGuess: this.phase === 'draw' && this.s.mode === 'app' && v.inGame && !v.isLeader && !solvers.includes(viewer),
      solvedByMe: solvers.includes(viewer),
      guesses: (this.guesses || []).slice(-14),
    };
  }
}

module.exports = {
  id: 'draw',
  name: 'Čmáranica',
  tagline: 'Jeden kreslí, ostatní hádajú. Stačí jeden iPad, ktorý si maliari podávajú.',
  minPlayers: 2,
  maxPlayers: 20,
  steps: [['Slovo', 'Maliar si vyberie jedno z troch slov.'], ['Kreslenie', 'Kreslí na telefóne alebo na spoločnom tablete.'], ['Tipy', 'Kto uhádne skôr, má viac bodov. Body má aj maliar.']],
  settingsSchema,
  defaultSettings,
  normalizeSettings: (s) => normalize(settingsSchema, defaultSettings(), s),
  canStart: (ids) => (ids.length < 2 ? 'Na hru treba aspoň 2 hráčov.' : null),
  create: (ctx) => new Draw(ctx),
};
