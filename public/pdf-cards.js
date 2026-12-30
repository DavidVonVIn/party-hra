/*
 * Z textových položiek pdf.js (jedna strana) poskladá text kariet:
 * riadky podľa polohy, karty oddelené prázdnym riadkom, značky PICK/DRAW priradené karte nad nimi.
 * Používa to prehliadač (nahratie PDF) aj server (PDF v priečinku cards/).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PdfCards = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function itemsToText(items) {
    const lines = [];
    let cur = null;
    const flush = () => {
      if (cur && cur.text.trim()) lines.push(cur);
      cur = null;
    };
    for (const it of items) {
      if (typeof it.str !== 'string') continue;
      const x = it.transform[4];
      const y = it.transform[5];
      const h = Math.abs(it.transform[3]) || it.height || 10;
      if (!it.str.trim()) {
        if (cur && !cur.text.endsWith(' ')) cur.text += ' ';
        if (it.hasEOL) flush();
        continue;
      }
      if (cur && Math.abs(y - cur.y) < h * 0.5 && x >= cur.xEnd - h * 1.5 && x <= cur.xEnd + h * 0.8) {
        if (x > cur.xEnd + h * 0.15 && !cur.text.endsWith(' ')) cur.text += ' ';
        cur.text += it.str;
        cur.xEnd = x + (it.width || 0);
      } else {
        flush();
        cur = { text: it.str, x, y, h, xEnd: x + (it.width || 0) };
      }
      if (it.hasEOL) flush();
    }
    flush();
    // značky PICK/DRAW priradíme karte nad nimi v tom istom stĺpci (bez ohľadu na poradie v súbore)
    const RE_MARK_LINE = /^\s*(((pick|draw|vyber|zahraj|ťahaj|tahaj|potiahni)\s*[1-3])\s*)+$/i;
    const marks = lines.filter((l) => RE_MARK_LINE.test(l.text));
    const textLines = lines.filter((l) => !RE_MARK_LINE.test(l.text));
    const blocks = [];
    let prev = null;
    for (const l of textLines) {
      let brk = !prev;
      if (prev) {
        const dy = prev.y - l.y;
        const hh = Math.max(prev.h, l.h);
        brk = dy < -hh * 0.5 || dy > hh * 1.75 || Math.abs(l.x - blocks[blocks.length - 1].x0) > hh * 1.5 || l.h / prev.h > 1.3 || prev.h / l.h > 1.3;
      }
      if (brk) blocks.push({ x0: l.x, lines: [], marks: [] });
      blocks[blocks.length - 1].lines.push(l);
      prev = l;
    }
    for (const mk of marks) {
      let best = null;
      let bestDy = Infinity;
      for (const b of blocks) {
        const last = b.lines[b.lines.length - 1];
        const dy = last.y - mk.y;
        const hh = Math.max(last.h, mk.h);
        if (dy > 0 && dy < hh * 16 && Math.abs(b.x0 - mk.x) < hh * 2 && dy < bestDy) {
          best = b;
          bestDy = dy;
        }
      }
      if (best) best.marks.push(mk.text.trim());
      else blocks.push({ x0: mk.x, lines: [mk], marks: [] });
    }
    const out = blocks.map((b) => b.lines.map((l) => l.text.trim()).concat(b.marks).join('\n')).join('\n\n');
    return out;
  }
  return { itemsToText };
});
