/*
 * Spoločný parser kariet (prehliadač aj server).
 * Číta text v tvare "jedna karta na riadok" s nadpismi [čierne]/[biele],
 * aj text skopírovaný z PDF, kde sú karty oddelené prázdnym riadkom a zalomené do viacerých riadkov.
 * Rozumie značkám PICK 2 / PICK 3 / (vyber 2) a DRAW 2 (tú ignoruje).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DeckParser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_BLACK = 1000;
  const MAX_WHITE = 4000;
  const MAX_LEN = 200;
  const RE_BH = /^\[?\s*(čierne|cierne|black|otázky|otazky|prompts?)(\s+karty|\s+cards)?\s*\]?\s*:?$/i;
  const RE_WH = /^\[?\s*(biele|white|odpovede|responses?|answers?)(\s+karty|\s+cards)?\s*\]?\s*:?$/i;
  const RE_MARK = /(^|[\s([])(pick|vyber|zahraj|draw|ťahaj|tahaj|potiahni)\s*([1-3])\s*[)\]]?(?=$|\s)/gi;
  const RE_PAREN_NUM = /\s*[([]\s*([23])\s*[)\]]\s*$/;
  const RE_END = /[.!?…"“”»'’)]$/;

  function stripInvisible(s) {
    let out = '';
    for (const ch of String(s)) {
      const c = ch.codePointAt(0);
      if (c === 10) out += ch;
      else if (c < 32 || c === 127 || (c >= 0x80 && c <= 0xa0) || (c >= 0x200b && c <= 0x200f) || (c >= 0x2028 && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) || c === 0xfeff) out += ' ';
      else out += ch;
    }
    return out;
  }

  const isHeader = (l) => RE_BH.test(l) || RE_WH.test(l);
  const isLower = (ch) => !!ch && ch !== ch.toUpperCase() && ch === ch.toLowerCase();

  function joinLines(lines) {
    let r = '';
    for (const l of lines) {
      if (!r) r = l;
      else if (/[A-Za-zÀ-ž]-$/.test(r) && isLower(l[0])) r = r.slice(0, -1) + l;
      else r += ' ' + l;
    }
    return r;
  }

  // Rozdelí text na položky: {header:'black'|'white'} alebo {text}
  function tokens(text, forceParagraphs) {
    const norm = String(text).replace(/\r\n?/g, '\n');
    const lines = norm.split('\n').map((l) => l.trim());
    const nonEmpty = lines.filter(Boolean).length;
    const paras = norm
      .split(/\n[ \t]*\n+/)
      .map((p) => p.split('\n').map((l) => l.trim()).filter(Boolean))
      .filter((p) => p.length);
    const multi = paras.filter((p) => p.length > 1 && !p.some(isHeader)).length;
    const paraMode = forceParagraphs || (paras.length >= 6 && paras.length >= nonEmpty * 0.35 && multi >= 1);
    const out = [];
    const pushHeader = (l) => out.push({ header: RE_BH.test(l) ? 'black' : 'white' });
    if (!paraMode) {
      for (const l of lines) {
        if (!l) continue;
        if (isHeader(l)) pushHeader(l);
        else out.push({ text: l });
      }
      return out;
    }
    for (const p of paras) {
      let buf = [];
      for (const l of p) {
        if (isHeader(l)) {
          if (buf.length) out.push({ text: joinLines(buf) });
          buf = [];
          pushHeader(l);
        } else if (l.startsWith('#') || l.startsWith('//')) {
          if (buf.length) out.push({ text: joinLines(buf) });
          buf = [];
          out.push({ text: l });
        } else buf.push(l);
      }
      if (buf.length) out.push({ text: joinLines(buf) });
    }
    return out;
  }

  function parseDeck(text, opts) {
    opts = opts || {};
    const deck = { name: '', black: [], white: [], skipped: 0 };
    if (typeof text !== 'string' || !text.trim()) return deck;
    const seenB = new Set();
    const seenW = new Set();
    let mode = null;
    let sawHeader = false;
    let last = null; // posledná pridaná karta
    let pendingPick = 0;
    for (const tk of tokens(stripInvisible(text), opts.paragraphs)) {
      if (tk.header) {
        mode = tk.header;
        sawHeader = true;
        continue;
      }
      let t = tk.text.trim();
      if (!t || t.startsWith('//')) continue;
      if (t.startsWith('#')) {
        if (!deck.name) deck.name = t.replace(/^#+/, '').trim().slice(0, 40);
        continue;
      }
      t = t.replace(/^[-•*·]\s+/, '');
      let pick = 0;
      t = t.replace(RE_MARK, (m, pre, word, n) => {
        if (!/^(draw|ťahaj|tahaj|potiahni)$/i.test(word)) pick = Math.max(pick, Number(n));
        return pre === '(' || pre === '[' ? ' ' : pre;
      });
      const pm = t.match(RE_PAREN_NUM);
      if (pm) {
        pick = Math.max(pick, Number(pm[1]));
        t = t.replace(RE_PAREN_NUM, '');
      }
      t = t.replace(/\s+/g, ' ').replace(/_+/g, '_').replace(/_ ([.,!?:;…])/g, '_$1').trim();
      // položka obsahovala len značku (napr. "PICK 2" na samostatnom riadku)
      if (!t.replace(/[\s()[\]]/g, '')) {
        if (pick) {
          if (last && last.kind === 'black') last.card.pick = Math.max(last.card.pick, pick);
          else pendingPick = pick;
        }
        continue;
      }
      if (t.length > MAX_LEN) {
        deck.skipped++;
        continue;
      }
      const blanks = (t.match(/_/g) || []).length;
      let kind = mode;
      if (!kind) kind = blanks || pick > 1 || pendingPick > 1 || /\?["“”»]?$/.test(t) ? 'black' : 'white';
      // bez nadpisov vynechaj nadpisy a útržky návodu (biela karta bez interpunkcie na konci)
      if (!sawHeader && opts.strict !== false && kind === 'white' && (!RE_END.test(t) || (t.length > 100 && /[.!?]\s+\p{Lu}/u.test(t)))) {
        deck.skipped++;
        continue;
      }
      if (kind === 'black') {
        const key = t.toLowerCase();
        pick = Math.max(pick, pendingPick);
        pendingPick = 0;
        if (seenB.has(key) || deck.black.length >= MAX_BLACK) continue;
        seenB.add(key);
        const card = { text: t, pick: Math.min(3, Math.max(1, blanks, pick)) };
        deck.black.push(card);
        last = { kind, card };
      } else {
        const w = t.replace(/_/g, '___');
        const key = w.toLowerCase();
        if (seenW.has(key) || deck.white.length >= MAX_WHITE) continue;
        seenW.add(key);
        deck.white.push(w);
        last = { kind, card: w };
      }
    }
    return deck;
  }

  // Zapíše balíček späť do prehľadného textu (jedna karta na riadok, s nadpismi).
  function toText(deck) {
    const lines = [];
    if (deck.name) lines.push('# ' + deck.name);
    lines.push('[čierne]');
    for (const c of deck.black) {
      const blanks = (c.text.match(/_/g) || []).length;
      lines.push(c.text.replace(/_/g, '____') + (c.pick > Math.max(1, blanks) ? ` (vyber ${c.pick})` : ''));
    }
    lines.push('', '[biele]');
    for (const w of deck.white) lines.push(w);
    return lines.join('\n');
  }

  return { parseDeck, toText, MAX_BLACK, MAX_WHITE, MAX_LEN };
});
