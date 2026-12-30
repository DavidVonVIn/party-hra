'use strict';
/*
 * Karty bez hanby – herný engine (pravidlá v štýle Cards Against Humanity).
 *
 * Fázy kola:
 *   playing  – hráči (okrem sudcu) vyberajú biele karty
 *   judging  – sudca otáča karty jednu po druhej a vyberá víťaza
 *   result   – ukáže sa víťaz kola, o chvíľu ďalšie kolo
 *   over     – niekto dosiahol limit bodov
 */
const U = require('../util');
const IMPORT = require('./cah-import');
const CATS = require('./cah-categories');

const CAT_IDS = CATS.ALL.map((c) => c.id);
const CAT_BIT = Object.fromEntries(CAT_IDS.map((id, i) => [id, 1 << i]));
const maskOf = (ids) => ids.reduce((m, id) => m | (CAT_BIT[id] || 0), 0);
// Počty kariet v balíčku podľa kombinácie tém: [maska, čierne, biele]. Klient z toho ráta náhľad filtra.
function maskCounts(p) {
  const m = new Map();
  const add = (c, i) => {
    const r = m.get(c.mask) || [c.mask, 0, 0];
    r[i]++;
    m.set(c.mask, r);
  };
  p.black.forEach((c) => add(c, 1));
  p.white.forEach((c) => add(c, 2));
  return [...m.values()];
}

const CUSTOM_ID = 'vlastne';

const HAND_SIZE = 10;
const RESULT_MS = 9000;
const VOID_MS = 5000;
const OFFLINE_SKIP_MS = 20000; // odpojený hráč sa preskočí, ak je preč dlhšie
const CZAR_AWAY_MS = 60000; // odpojený sudca: po tomto čase sa kolo zruší
const BLANK_COUNT = 15;
const BOT = { id: 'rando', name: 'Náhodný Ferko', avatar: '11-4-2-7', isBot: true };

function countPick(text) {
  const m = text.match(/_/g);
  return m ? m.length : 1;
}

function preparePack(p) {
  return {
    ...p,
    black: p.black.map((t, i) => {
      const src = typeof t === 'string' ? { text: t } : t;
      const text = src.text.replace(/_+/g, '_');
      return { id: `${p.id}-b${i}`, text, pick: Math.max(countPick(text), src.pick || 1), mask: maskOf(CATS.categoriesOf(text, p.id)) };
    }),
    white: p.white.map((t, i) => ({ id: `${p.id}-w${i}`, text: t, mask: maskOf(CATS.categoriesOf(t, p.id)) })),
  };
}

// Karty nie sú v kóde (autorské práva): všetky balíčky sa načítajú pri štarte (init) zo súborov v priečinku cards/.
const PREPARED = [];

// Karty vložené pri zakladaní stola. Vráti null, ak v texte nič nie je.
function importCustom(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const deck = IMPORT.parseDeck(text.slice(0, 400000));
  if (!deck.black.length && !deck.white.length) return null;
  return preparePack({ id: CUSTOM_ID, name: deck.name || 'Vlastné karty', desc: 'Karty vložené pri tomto stole.', black: deck.black, white: deck.white });
}

function packsFor(settings, custom) {
  const list = PREPARED.filter((p) => settings.packs.includes(p.id));
  if (custom && settings.packs.includes(CUSTOM_ID)) list.push(custom);
  const off = maskOf(CAT_IDS.filter((id) => !settings.cats.includes(id)));
  if (!off) return list;
  return list.map((p) => ({ ...p, black: p.black.filter((c) => !(c.mask & off)), white: p.white.filter((c) => !(c.mask & off)) }));
}

// adv: true = v okne nastavení sa ukáže až po ťuknutí na „Rozšírené nastavenia“
const settingsSchema = [
  { key: 'cats', adv: true, label: 'Témy kariet', type: 'cats', options: CATS.ALL.map((c) => ({ ...c, bit: CAT_BIT[c.id] })) },
  { key: 'maxPlayers', adv: true, label: 'Maximum hráčov', type: 'range', min: 3, max: 20 },
  { key: 'scoreLimit', label: 'Body potrebné na výhru', type: 'range', min: 3, max: 20 },
  {
    key: 'roundTime',
    label: 'Čas na ťah',
    type: 'select',
    options: [
      [0, 'Bez limitu'],
      [45, '45 sekúnd'],
      [60, '1 minúta'],
      [90, '1,5 minúty'],
      [120, '2 minúty'],
    ],
  },
  {
    key: 'packs',
    label: 'Edície kariet',
    type: 'packs',
    options: [],
  },
  { key: 'rando', adv: true, label: 'Náhodný Ferko', hint: 'Bot, ktorý hrá náhodné karty. Ak vyhrá, všetci idú domov s hanbou.', type: 'bool' },
  { key: 'swap', adv: true, label: 'Nová ruka', hint: 'Za 1 bod si môžeš vymeniť celú ruku.', type: 'bool' },
  { key: 'blanks', adv: true, label: 'Prázdne karty', hint: 'V balíku je 15 kariet, na ktoré napíšeš vlastnú odpoveď.', type: 'bool' },
];

// Edícia, pod ktorou sa balíček ukáže v nastaveniach stola
function groupOf(id) {
  if (id.startsWith('subor-kpl-2026-2027-')) return 'Novinky 2026/2027';
  if (/^subor-.*2026/.test(id)) return 'Edície 2026';
  if (/^subor-kpl/.test(id)) return 'KPL klasika';
  if (/^subor-/.test(id) && id !== 'subor-dnesna-doba' && !id.startsWith('subor-stolovka-')) return 'Tvoje súbory';
  return 'Stolovka';
}
const GROUP_ORDER = ['Novinky 2026/2027', 'KPL klasika', 'Edície 2026', 'Stolovka', 'Tvoje súbory'];

function packOptions() {
  return [...PREPARED].sort((a, b) => GROUP_ORDER.indexOf(groupOf(a.id)) - GROUP_ORDER.indexOf(groupOf(b.id))).map((p) => ({ id: p.id, group: groupOf(p.id), name: p.name, desc: p.desc, black: p.black.length, white: p.white.length, masks: maskCounts(p) }));
}
settingsSchema.find((f) => f.key === 'packs').options = packOptions();

async function init() {
  const extra = await IMPORT.loadFolderPacks();
  for (const p of extra) if (!PREPARED.some((x) => x.id === p.id)) PREPARED.push(preparePack(p));
  settingsSchema.find((f) => f.key === 'packs').options = packOptions();
}

function defaultSettings() {
  return {
    maxPlayers: 20,
    scoreLimit: 7,
    roundTime: 0,
    packs: PREPARED.filter((p) => p.default).map((p) => p.id),
    cats: [...CAT_IDS],
    rando: false,
    swap: true,
    blanks: true,
  };
}

function normalizeSettings(input, extra) {
  const d = defaultSettings();
  const s = input || {};
  const hasCustom = !!(extra && extra.custom);
  const times = settingsSchema.find((x) => x.key === 'roundTime').options.map((o) => o[0]);
  let packs = Array.isArray(s.packs) ? s.packs.filter((id) => PREPARED.some((p) => p.id === id) || (hasCustom && id === CUSTOM_ID)) : d.packs;
  packs = [...new Set(packs)];
  if (!packs.length) packs = d.packs;
  return {
    maxPlayers: U.clampInt(s.maxPlayers, 3, 20, d.maxPlayers),
    scoreLimit: U.clampInt(s.scoreLimit, 3, 20, d.scoreLimit),
    roundTime: times.includes(Number(s.roundTime)) ? Number(s.roundTime) : d.roundTime,
    packs,
    cats: Array.isArray(s.cats) && s.cats.some((c) => CAT_IDS.includes(c)) ? CAT_IDS.filter((c) => s.cats.includes(c)) : d.cats,
    rando: typeof s.rando === 'boolean' ? s.rando : d.rando,
    swap: typeof s.swap === 'boolean' ? s.swap : d.swap,
    blanks: typeof s.blanks === 'boolean' ? s.blanks : d.blanks,
  };
}

function canStart(playerIds, settings, custom) {
  const humans = playerIds.length;
  const enough = settings.rando ? humans >= 2 : humans >= 3;
  if (!enough) {
    return settings.rando
      ? 'Na hru treba aspoň 2 hráčov (+ Ferko).'
      : 'Na hru treba aspoň 3 hráčov. Pozvi kamarátov alebo zapni bota Ferka.';
  }
  if (!PREPARED.length && !custom) return 'Nie sú nahraté žiadne karty. Vlož ich pri zakladaní stola (Vlastné karty) alebo ich ulož do priečinka cards/ a reštartuj server.';
  const packs = packsFor(settings, custom);
  if (!packs.some((p) => p.black.length)) return 'Pri tomto výbere balíčkov a tém nezostala žiadna čierna karta. Zapni ďalší balíček alebo tému.';
  const whites = packs.reduce((n, p) => n + p.white.length, 0) + (settings.blanks ? BLANK_COUNT : 0);
  const seats = humans + (settings.rando ? 1 : 0);
  if (whites < seats * HAND_SIZE + 20) return 'Na toľko hráčov je vo výbere málo bielych kariet. Zapni ďalší balíček alebo tému.';
  return null;
}

class CahGame {
  constructor(ctx) {
    this.ctx = ctx;
    this.s = ctx.settings;
    this.players = new Map();
    this.order = [];
    this.round = 0;
    this.phase = 'playing';
    this.czarId = null;
    this.czarPos = -1;
    this.black = null;
    this.required = new Set();
    this.subs = new Map();
    this.subOrder = [];
    this.result = null;
    this.deadline = null;
    this.history = [];
    this.offlineSince = new Map();
    this.active = false; // spravil niekto z ľudí v tomto kole čokoľvek?
    this.idleRounds = 0; // koľko kôl po sebe sa nikto neozval
    this.aborted = null;
    this.whiteDiscard = [];
    this.blackDiscard = [];
  }

  botName(id) {
    return id === BOT.id ? BOT.name : null;
  }

  name(id) {
    return this.ctx.nameOf(id) || 'Niekto';
  }

  start() {
    const packs = packsFor(this.s, this.ctx.custom);
    // rovnaká karta vo viacerých balíčkoch ide do hry len raz
    const uniq = (cards) => {
      const seen = new Set();
      return cards.filter((c) => {
        const k = c.text.toLowerCase().replace(/[\s.]+/g, ' ').trim();
        return !seen.has(k) && seen.add(k);
      });
    };
    this.blackDeck = U.shuffle(uniq(packs.flatMap((p) => p.black.map((c) => ({ ...c })))));
    const whites = uniq(packs.flatMap((p) => p.white.map((c) => ({ ...c }))));
    if (this.s.blanks) for (let i = 0; i < BLANK_COUNT; i++) whites.push({ id: `blank-${i}`, text: '', blank: true });
    this.whiteDeck = U.shuffle(whites);
    for (const id of this.ctx.playerIds) this._addP(id, false);
    if (this.s.rando) this._addP(BOT.id, true);
    const humans = this._humans();
    this.czarPos = this.order.indexOf(humans[U.randomInt(humans.length)]) - 1;
    this.ctx.log(`Hra začína! Hrá sa do ${this.s.scoreLimit} bodov.`);
    this._newRound();
  }

  // ------------------------------------------------------------ pomocné
  _addP(id, isBot) {
    this.players.set(id, { id, isBot, hand: [], score: 0, wins: [] });
    this.order.push(id);
    this._fill(id);
  }

  _humans() {
    return this.order.filter((id) => !this.players.get(id).isBot);
  }

  _enough() {
    return this._humans().length >= 2 && this.order.length >= 3;
  }

  _drawWhite() {
    if (!this.whiteDeck.length) {
      this.whiteDeck = U.shuffle(this.whiteDiscard);
      this.whiteDiscard = [];
    }
    return this.whiteDeck.pop() || null;
  }

  _drawBlack() {
    if (!this.blackDeck.length) {
      this.blackDeck = U.shuffle(this.blackDiscard);
      this.blackDiscard = [];
    }
    return this.blackDeck.pop() || null;
  }

  _discardWhite(cards) {
    for (const c of cards) this.whiteDiscard.push(c.blank ? { id: c.id, text: '', blank: true } : { id: c.id, text: c.text });
  }

  _fill(id, size = HAND_SIZE) {
    const p = this.players.get(id);
    while (p && p.hand.length < size) {
      const c = this._drawWhite();
      if (!c) break;
      p.hand.push(c);
    }
  }

  _active(id) {
    const p = this.players.get(id);
    if (!p) return false;
    if (p.isBot || this.ctx.isOnline(id)) return true;
    const since = this.offlineSince.get(id);
    return !since || Date.now() - since < OFFLINE_SKIP_MS;
  }

  _nextCzar() {
    const n = this.order.length;
    const humans = (onlineOnly) => {
      for (let k = 1; k <= n; k++) {
        const pos = (((this.czarPos + k) % n) + n) % n;
        const id = this.order[pos];
        const p = this.players.get(id);
        if (!p.isBot && (!onlineOnly || this.ctx.isOnline(id))) return pos;
      }
      return -1;
    };
    let pos = humans(true);
    if (pos < 0) pos = humans(false);
    return pos;
  }

  // ------------------------------------------------------------ kolo
  _newRound() {
    if (this.phase === 'over') return;
    if (!this._enough()) {
      this.aborted = 'Pri stole zostalo príliš málo hráčov, hra sa končí. Treba aspoň 3 (alebo 2 + Ferko).';
      return;
    }
    if (this.round > 0) this.idleRounds = this.active ? 0 : this.idleRounds + 1;
    this.active = false;
    this.round++;
    for (const id of this.order) this._fill(id);
    this.czarPos = this._nextCzar();
    this.czarId = this.order[this.czarPos];
    if (this.black) this.blackDiscard.push(this.black);
    this.black = this._drawBlack();
    this.required = new Set(this.order.filter((id) => id !== this.czarId));
    // na kartu s tromi odpoveďami si každý potiahne 2 navyše (DRAW 2)
    if (this.black.pick >= 3) for (const id of this.required) this._fill(id, HAND_SIZE + 2);
    this.subs = new Map();
    this.subOrder = [];
    this.result = null;
    this.phase = 'playing';
    const now = Date.now();
    this.deadline = this.s.roundTime ? now + this.s.roundTime * 1000 : null;
    this.botAt = now + 1500 + U.randomInt(3500);
  }

  _submit(pid, cards) {
    this.subs.set(pid, { id: U.makeId(4), pid, cards, revealed: false });
    this._checkAllIn();
  }

  _checkAllIn() {
    if (this.phase !== 'playing') return false;
    const waiting = [...this.required].filter((id) => !this.subs.has(id) && this._active(id));
    if (waiting.length === 0 && this.subs.size > 0) {
      this._startJudging();
      return true;
    }
    return false;
  }

  _startJudging() {
    if (this.subs.size === 0) return this._void('Nikto nič nezahral. Kolo prepadá.');
    this.phase = 'judging';
    this.subOrder = U.shuffle([...this.subs.values()].map((x) => x.id));
    this.deadline = this.s.roundTime ? Date.now() + Math.max(60, this.s.roundTime) * 1000 : null;
  }

  _void(reason, returnCards = false) {
    for (const sub of this.subs.values()) {
      const owner = this.players.get(sub.pid);
      if (returnCards && owner) owner.hand.push(...sub.cards.map((c) => (c.blank ? { id: c.id, text: '', blank: true } : { id: c.id, text: c.text })));
      else this._discardWhite(sub.cards);
    }
    this.subs = new Map();
    this.subOrder = [];
    this.phase = 'result';
    this.result = { voided: true, reason };
    this.deadline = Date.now() + VOID_MS;
    this.ctx.log(reason);
  }

  _findSub(subId) {
    for (const sub of this.subs.values()) if (sub.id === subId) return sub;
    return null;
  }

  // ------------------------------------------------------------ akcie hráčov
  action(pid, type, payload) {
    if (!this.players.has(pid)) return { error: 'Nie si v tejto hre.' };
    switch (type) {
      case 'play':
        return this._play(pid, payload);
      case 'flip':
        return this._flip(pid, payload);
      case 'pick':
        return this._pick(pid, payload);
      case 'swap':
        return this._swap(pid);
      case 'next':
        return this._next(pid);
      default:
        return { error: 'Neznámy ťah.' };
    }
  }

  _play(pid, payload) {
    if (this.phase !== 'playing') return { error: 'Teraz sa karty nehrajú.' };
    if (pid === this.czarId) return { error: 'Si sudca – počkaj, kým ostatní zahrajú.' };
    if (!this.required.has(pid)) return { error: 'Prišiel si uprostred kola, hráš od ďalšieho.' };
    if (this.subs.has(pid)) return { error: 'Už si zahral.' };
    const list = Array.isArray(payload.cards) ? payload.cards : [];
    if (list.length !== this.black.pick) return { error: `Treba zahrať ${this.black.pick === 1 ? '1 kartu' : this.black.pick + ' karty'}.` };
    const p = this.players.get(pid);
    const chosen = [];
    const seen = new Set();
    for (const c of list) {
      const id = c && typeof c.id === 'string' ? c.id : null;
      if (!id || seen.has(id)) return { error: 'Neplatný výber kariet.' };
      seen.add(id);
      const card = p.hand.find((h) => h.id === id);
      if (!card) return { error: 'Túto kartu nemáš v ruke.' };
      if (card.blank) {
        const text = U.cleanString(c.text, 80);
        if (!text) return { error: 'Prázdnu kartu najprv popíš.' };
        chosen.push({ id: card.id, text, blank: true });
      } else chosen.push({ id: card.id, text: card.text });
    }
    p.hand = p.hand.filter((h) => !seen.has(h.id));
    this._submit(pid, chosen);
    return { ok: true };
  }

  _flip(pid, payload) {
    if (this.phase !== 'judging') return { error: 'Teraz sa neotáča.' };
    if (pid !== this.czarId) return { error: 'Karty otáča len sudca.' };
    const sub = this._findSub(payload.subId);
    if (!sub) return { error: 'Taká karta na stole nie je.' };
    sub.revealed = true;
    return { ok: true };
  }

  _pick(pid, payload) {
    if (this.phase !== 'judging') return { error: 'Teraz sa nevyberá.' };
    if (pid !== this.czarId) return { error: 'Víťaza vyberá len sudca.' };
    const sub = this._findSub(payload.subId);
    if (!sub) return { error: 'Taká karta na stole nie je.' };
    if (!sub.revealed) return { error: 'Najprv kartu otoč.' };
    const w = this.players.get(sub.pid);
    if (w) {
      w.score++;
      w.wins.push(this.black.text);
    }
    for (const x of this.subs.values()) x.revealed = true;
    this.result = { winnerId: sub.pid, subId: sub.id, black: this.black.text, cards: sub.cards.map((c) => c.text) };
    this.history.unshift({ round: this.round, black: this.black.text, winnerId: sub.pid, czarId: this.czarId, cards: sub.cards.map((c) => c.text) });
    if (this.history.length > 30) this.history.pop();
    for (const x of this.subs.values()) this._discardWhite(x.cards);
    const winnerName = this.name(sub.pid);
    this.ctx.log(`Kolo ${this.round}: bod získava ${winnerName}.`);
    if (w && w.score >= this.s.scoreLimit) {
      this.phase = 'over';
      this.deadline = null;
      this.ctx.log(sub.pid === BOT.id ? 'Náhodný Ferko vyhral hru. Všetci idete domov s hanbou.' : `${winnerName} vyhráva celú hru!`);
    } else {
      this.phase = 'result';
      this.deadline = Date.now() + RESULT_MS;
    }
    return { ok: true };
  }

  _swap(pid) {
    if (!this.s.swap) return { error: 'Nová ruka je pri tomto stole vypnutá.' };
    if (this.phase !== 'playing') return { error: 'Ruku si môžeš vymeniť len kým sa hrajú karty.' };
    if (this.subs.has(pid)) return { error: 'Už si zahral, ruku vymeníš v ďalšom kole.' };
    const p = this.players.get(pid);
    if (p.score < 1) return { error: 'Na novú ruku potrebuješ aspoň 1 bod.' };
    p.score--;
    this._discardWhite(p.hand);
    p.hand = [];
    this._fill(pid);
    this.ctx.log(`${this.name(pid)} obetuje bod a berie novú ruku.`);
    return { ok: true };
  }

  _next(pid) {
    if (this.phase !== 'result') return { error: 'Teraz nie.' };
    if (pid !== this.czarId) return { error: 'Ďalšie kolo spúšťa sudca.' };
    this._newRound();
    return { ok: true };
  }

  // ------------------------------------------------------------ hráči prichádzajú a odchádzajú
  addPlayer(id) {
    if (this.players.has(id) || this.phase === 'over') return;
    this._addP(id, false);
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    const idx = this.order.indexOf(id);
    this.order.splice(idx, 1);
    if (idx <= this.czarPos) this.czarPos--;
    this._discardWhite(p.hand);
    this.players.delete(id);
    this.offlineSince.delete(id);
    if (this.phase === 'over') return;
    if (!this._enough()) {
      this.aborted = 'Pri stole zostalo príliš málo hráčov, hra sa končí. Treba aspoň 3 (alebo 2 + Ferko).';
      return;
    }
    const wasCzar = id === this.czarId;
    if (wasCzar && (this.phase === 'playing' || this.phase === 'judging')) {
      this.czarId = null;
      this._void('Sudca odišiel od stola. Kolo sa ruší a karty sa vracajú do rúk.', true);
      return;
    }
    if (this.phase === 'playing') {
      this.required.delete(id);
      const sub = this.subs.get(id);
      if (sub) {
        this._discardWhite(sub.cards);
        this.subs.delete(id);
      }
      this._checkAllIn();
    } else if (this.phase === 'judging') {
      const sub = this.subs.get(id);
      if (sub) {
        this._discardWhite(sub.cards);
        this.subs.delete(id);
        this.subOrder = this.subOrder.filter((x) => x !== sub.id);
        if (this.subs.size === 0) this._void('Všetky karty odišli aj so svojimi majiteľmi. Kolo prepadá.');
      }
    }
  }

  onPresenceChange(id, online) {
    if (online) this.offlineSince.delete(id);
    else this.offlineSince.set(id, Date.now());
  }

  touch() {
    this.active = true;
    this.idleRounds = 0;
  }

  isOver() {
    return this.phase === 'over';
  }

  // ------------------------------------------------------------ čas
  tick(now) {
    let changed = false;
    if (this.phase === 'playing') {
      if (this.s.rando && this.required.has(BOT.id) && !this.subs.has(BOT.id) && now >= this.botAt) {
        const bot = this.players.get(BOT.id);
        const pool = U.shuffle(bot.hand.filter((c) => !c.blank));
        const cards = pool.slice(0, this.black.pick).map((c) => ({ id: c.id, text: c.text }));
        if (cards.length === this.black.pick) {
          const ids = new Set(cards.map((c) => c.id));
          bot.hand = bot.hand.filter((c) => !ids.has(c.id));
          this._submit(BOT.id, cards);
        } else this.required.delete(BOT.id);
        changed = true;
      }
      // odpojení hráči, ktorých už preskakujeme
      if (!changed && this._checkAllIn()) changed = true;
    }
    // sudcovi zhasol telefón a nevracia sa: nečakáme naňho donekonečna
    const czarGone = this.offlineSince.get(this.czarId);
    if (this.phase === 'judging' && czarGone && now - czarGone > CZAR_AWAY_MS) {
      this._void('Sudca je dlho odpojený. Kolo sa ruší a karty sa vracajú do rúk.', true);
      return true;
    }
    if (this.deadline && now >= this.deadline) {
      if (this.phase === 'playing') {
        this.ctx.log('Čas vypršal!');
        this._startJudging();
      } else if (this.phase === 'judging') {
        this._void('Sudca nestihol vybrať. Kolo prepadá.');
      } else if (this.phase === 'result') {
        this._newRound();
      }
      changed = true;
    }
    return changed;
  }

  // ------------------------------------------------------------ čo vidí hráč
  viewFor(viewer) {
    const me = this.players.get(viewer);
    const reveal = this.phase === 'result' || this.phase === 'over';
    let table = [];
    if (this.phase === 'playing') {
      table = [...this.subs.values()].map(() => ({ hidden: true, count: this.black.pick }));
    } else if (this.phase === 'judging' || reveal) {
      table = this.subOrder
        .map((sid) => this._findSub(sid))
        .filter(Boolean)
        .map((sub) => ({
          id: sub.id,
          revealed: sub.revealed || reveal,
          count: sub.cards.length,
          cards: sub.revealed || reveal ? sub.cards.map((c) => c.text) : null,
          pid: reveal ? sub.pid : null,
          winner: !!(this.result && this.result.subId === sub.id),
        }));
    }
    const mySub = this.subs.get(viewer);
    return {
      phase: this.phase,
      round: this.round,
      scoreLimit: this.s.scoreLimit,
      black: this.black ? { text: this.black.text, pick: this.black.pick } : null,
      czarId: this.czarId,
      players: this.order.map((id) => {
        const p = this.players.get(id);
        return {
          id,
          score: p.score,
          isBot: p.isBot,
          played: this.subs.has(id),
          required: this.required.has(id),
        };
      }),
      bot: this.s.rando ? { id: BOT.id, name: BOT.name, avatar: BOT.avatar } : null,
      hand: me ? me.hand.map((c) => ({ id: c.id, text: c.text, blank: !!c.blank })) : [],
      inGame: !!me,
      canPlay: this.phase === 'playing' && this.required.has(viewer) && !this.subs.has(viewer),
      mySub: mySub ? mySub.cards.map((c) => c.text) : null,
      submitted: this.subs.size,
      requiredCount: this.required.size,
      table,
      result: this.result,
      deadline: this.deadline,
      history: this.history.slice(0, 20),
      rules: { swap: this.s.swap, blanks: this.s.blanks, rando: this.s.rando },
    };
  }
}

module.exports = {
  id: 'cah',
  name: 'Karty bez hanby',
  tagline: 'Doplň čiernu kartu tou najhoršou bielou. Sudca rozhodne, čo je najvtipnejšie.',
  minPlayers: 3,
  maxPlayers: 20,
  settingsSchema,
  defaultSettings,
  normalizeSettings,
  canStart,
  importCustom,
  maskCounts,
  CUSTOM_ID,
  init,
  create: (ctx) => new CahGame(ctx),
  _internals: { PREPARED, BOT, CahGame },
};
