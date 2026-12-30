'use strict';
/*
 * Obesenec. Jeden hráč napíše slovo, ostatní hádajú písmená.
 * Každá chyba dokreslí časť šibenice alebo postavičky (alebo prepichne balón, podľa nastavenia).
 */
const U = require('../util');
const W = require('./words');
const { RoundGame, COMMON_SCHEMA, normalize } = require('./round-game');

const settingsSchema = [
  { key: 'mode', label: 'Ako sa háda', type: 'select', options: [['app', 'V telefóne: ťukaním písmen alebo cez chat'], ['live', 'Naživo: hádate nahlas, písmená zadáva ten, kto slovo vymyslel']] },
  { key: 'look', adv: true, label: 'Čo sa kreslí pri chybe', type: 'select', options: [['lines', 'Šibenica s obesencom'], ['balloons', 'Autor slova na balónoch']] },
  { key: 'picker', label: 'Kto vymýšľa slovo', type: 'select', options: [['rotate', 'Všetci sa striedajú'], ['host', 'Pred každým kolom vyberie hostiteľ']] },
  { key: 'showUsed', label: 'Ukazovať použité písmená', type: 'bool', hint: 'Keď to vypneš, musíte si pamätať, čo už padlo. Zopakovaná chyba sa ráta znova.' },
  { key: 'turns', label: 'Hádať po jednom', type: 'bool', hint: 'Hráči sa striedajú po každej chybe. Vypnuté = háda, kto je rýchlejší. Nad 8 hráčov odporúčame zapnúť.' },
  { key: 'turnTime', adv: true, label: 'Čas na písmeno (keď sa striedate)', type: 'select', options: [[0, 'Bez limitu'], [20, '20 sekúnd'], [40, '40 sekúnd']] },
  { key: 'lives', label: 'Koľko chýb vydržíte', type: 'range', min: 5, max: 10 },
  { key: 'accents', adv: true, label: 'Rozlišovať dĺžne a mäkčene', type: 'bool', hint: 'Vypnuté: písmeno A odkryje aj Á a Ä.' },
  ...COMMON_SCHEMA,
];
const defaultSettings = () => ({ mode: 'app', look: 'lines', picker: 'rotate', showUsed: true, turns: false, turnTime: 20, lives: 8, accents: false, maxPlayers: 20, laps: 1 });

const LETTER = /^\p{L}$/u;

class Hangman extends RoundGame {
  begin() {
    this.phase = 'word';
    this.word = '';
    this.hint = '';
    this.hits = [];
    this.misses = [];
    this.errors = 0;
    this.last = null;
    this.turnId = null;
    this.deadline = null;
  }

  norm(ch) {
    return this.s.accents ? ch.toUpperCase() : W.strip(ch);
  }

  guessers() {
    return this.order.filter((id) => id !== this.leaderId);
  }

  passTurn() {
    if (!this.s.turns || this.s.mode !== 'app') return;
    const g = this.guessers();
    const from = g.indexOf(this.turnId);
    let next = g[(from + 1) % g.length];
    for (let k = 1; k <= g.length; k++) {
      const id = g[(from + k) % g.length];
      if (this.ctx.isOnline(id)) { next = id; break; }
    }
    this.turnId = next;
    this.resetClock();
  }

  resetClock() {
    this.deadline = this.turnId && this.s.turnTime ? Date.now() + this.s.turnTime * 1000 : null;
  }

  action(pid, type, payload, who = {}) {
    const c = this.common(pid, type, payload, who);
    if (c) return c;
    if (type === 'suggest') {
      if (this.phase !== 'word' || pid !== this.leaderId) return { error: 'Teraz nie.' };
      const cats = W.CATEGORIES.filter((x) => !x.off);
      const cat = cats[U.randomInt(cats.length)];
      return { ok: true, word: cat.words[U.randomInt(cat.words.length)], hint: cat.name };
    }
    if (type === 'word') return this.setWord(pid, payload);
    if (type === 'letter') return this.letter(pid, payload.letter);
    if (type === 'solve') return this.solve(pid, payload.text);
    if (type === 'award') {
      if (this.phase !== 'guess' || this.s.mode !== 'live' || pid !== this.leaderId) return { error: 'Teraz nie.' };
      if (!this.guessers().includes(payload.playerId)) return { error: 'Vyber hráča, ktorý hádal.' };
      this.finish(payload.playerId);
      return { ok: true };
    }
    if (type === 'miss') {
      if (this.phase !== 'guess' || this.s.mode !== 'live' || pid !== this.leaderId) return { error: 'Teraz nie.' };
      this.last = { kind: 'word', ok: false };
      this.fail();
      return { ok: true };
    }
    return { error: 'Neznámy ťah.' };
  }

  setWord(pid, payload) {
    if (this.phase !== 'word' || pid !== this.leaderId) return { error: 'Slovo teraz nezadávaš ty.' };
    const word = U.cleanString(payload.word, 40).normalize('NFC');
    if (!/^[\p{L} \-]+$/u.test(word)) return { error: 'Použi len písmená, medzery a spojovník.' };
    const letters = [...word].filter((c) => LETTER.test(c)).length;
    if (letters < 3) return { error: 'Slovo musí mať aspoň 3 písmená.' };
    if (letters > 28) return { error: 'To je pridlhé, najviac 28 písmen.' };
    if (word.split(/[ -]/).some((x) => [...x].length > 16)) return { error: 'Jedno slovo môže mať najviac 16 písmen.' };
    this.word = word;
    this.hint = U.cleanString(payload.hint, 40);
    if (this.hint && W.key(this.hint).includes(W.key(word))) return { error: 'Nápoveda prezrádza celé slovo.' };
    this.phase = 'guess';
    this.passTurn();
    return { ok: true };
  }

  mayGuess(pid) {
    if (this.phase !== 'guess') return 'Teraz sa neháda.';
    if (this.s.mode === 'live') return pid === this.leaderId ? null : 'Hádajte nahlas, písmená zadáva ten, kto slovo vymyslel.';
    if (pid === this.leaderId) return 'Slovo si vymyslel(a) ty, nehádaš.';
    if (this.turnId && pid !== this.turnId) return `Na rade je ${this.name(this.turnId)}.`;
    return null;
  }

  letter(pid, raw) {
    const err = this.mayGuess(pid);
    if (err) return { error: err };
    if (typeof raw !== 'string' || !LETTER.test(raw.normalize('NFC'))) return { error: 'To nie je písmeno.' };
    const l = this.norm(raw.normalize('NFC'));
    if (this.hits.includes(l)) return { error: `${l} už je odkryté.` };
    const seen = this.misses.includes(l);
    if (seen && this.s.showUsed) return { error: `${l} ste už skúšali.` };
    const by = this.s.mode === 'live' ? null : pid;
    const count = [...this.word].filter((c) => LETTER.test(c) && this.norm(c) === l).length;
    this.last = { kind: 'letter', by, ok: count > 0, letter: count || this.s.showUsed ? l : null, repeat: seen };
    if (count) {
      this.hits.push(l);
      if (by) this.addScore(by, count);
      if (this.solved()) this.finish(by);
      else this.resetClock();
    } else {
      if (!seen) this.misses.push(l);
      this.fail();
    }
    return { ok: true, hit: count > 0 };
  }

  solve(pid, text) {
    if (this.s.mode === 'live') return { error: 'Hádajte nahlas.' };
    const err = this.mayGuess(pid);
    if (err) return { error: err };
    const k = W.key(U.cleanString(text, 60));
    if (k.length < 2) return { error: 'Napíš celé slovo.' };
    if (k === W.key(this.word)) {
      this.last = { kind: 'word', by: pid, ok: true };
      this.finish(pid);
      return { ok: true, hit: true };
    }
    this.last = { kind: 'word', by: pid, ok: false };
    this.fail();
    return { ok: true, hit: false };
  }

  solved() {
    return [...this.word].every((c) => !LETTER.test(c) || this.hits.includes(this.norm(c)));
  }

  fail() {
    this.errors++;
    if (this.errors >= this.s.lives) {
      this.addScore(this.leaderId, 5);
      this.ctx.log(`Slovo „${this.word}“ nikto neuhádol. ${this.name(this.leaderId)} získava 5 bodov.`);
      this.endRound({ word: this.word, winnerId: this.leaderId, lost: true });
    } else this.passTurn();
  }

  // Kto dokončil slovo, má 5 bodov; autor dostane bod za každé dve chyby.
  finish(pid) {
    if (pid) this.addScore(pid, 5);
    this.addScore(this.leaderId, Math.floor(this.errors / 2));
    this.ctx.log(pid ? `${this.name(pid)} uhádol(a) slovo „${this.word}“.` : `Slovo „${this.word}“ je uhádnuté.`);
    this.endRound({ word: this.word, winnerId: pid || null });
  }

  // Hádanie cez chat: jedno písmeno alebo celé slovo. Autor slovo prezradiť nemôže.
  onChat(pid, text) {
    if (this.phase !== 'guess') return null;
    const k = W.key(text);
    const secret = W.key(this.word);
    if (pid === this.leaderId) return k.includes(secret) ? { error: 'Slovo neprezrádzaj!' } : null;
    if (!this.players.has(pid)) return k.includes(secret) ? { error: 'Neprezrádzaj.' } : null;
    if (this.s.mode === 'live') return k.includes(secret) ? { error: 'Povedz to nahlas!' } : null;
    const t = text.trim().normalize('NFC');
    if (LETTER.test(t)) return this.letter(pid, t);
    if (k === secret) return this.solve(pid, text);
    return k.includes(secret) ? { error: 'Ak vieš slovo, napíš len to slovo.' } : null;
  }

  onLeave(id) {
    if (this.phase === 'guess' && id === this.turnId) {
      this.turnId = null;
      this.passTurn();
    }
  }

  onTick(now) {
    if (this.phase === 'guess' && this.deadline && now >= this.deadline) {
      this.passTurn();
      return true;
    }
    return false;
  }

  viewFor(viewer) {
    const v = this.baseView(viewer);
    const open = this.phase === 'result' || this.phase === 'over';
    const seesWord = open || v.isLeader;
    return {
      ...v,
      kind: 'hang',
      tone: { choose: 'waiting', word: 'judging', guess: 'playing' }[this.phase] || this.phase,
      leaderTag: 'AUTOR',
      mode: this.s.mode,
      look: this.s.look || 'lines',
      showUsed: this.s.showUsed,
      accents: this.s.accents,
      lives: this.s.lives,
      errors: this.errors || 0,
      hint: this.hint || '',
      last: this.last,
      turnId: this.turnId,
      canGuess: this.phase === 'guess' && this.players.has(viewer) && !this.mayGuess(viewer),
      word: seesWord ? this.word || null : null,
      cells: [...(this.word || '')].map((c) => (!LETTER.test(c) ? { sep: c } : { c: open || this.hits.includes(this.norm(c)) ? c.toUpperCase() : null, miss: open && !this.hits.includes(this.norm(c)) })),
      hits: this.hits || [],
      misses: this.s.showUsed || open || v.isLeader ? this.misses || [] : null,
    };
  }
}

module.exports = {
  id: 'hangman',
  name: 'Obesenec',
  tagline: 'Jeden vymyslí slovo, ostatní hádajú písmená. Každá chyba dokreslí časť obrázka.',
  minPlayers: 2,
  maxPlayers: 20,
  steps: [['Slovo', 'Hráč na rade napíše tajné slovo.'], ['Písmená', 'Ostatní hádajú. Každá chyba dokreslí časť obrázka.'], ['Posledná chyba', 'Keď je obesenec hotový alebo praskne posledný balón, body má autor.']],
  settingsSchema,
  defaultSettings,
  normalizeSettings: (s) => normalize(settingsSchema, defaultSettings(), s),
  canStart: (ids) => (ids.length < 2 ? 'Na hru treba aspoň 2 hráčov.' : null),
  create: (ctx) => new Hangman(ctx),
};
