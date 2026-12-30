'use strict';
/*
 * Import vlastných kariet z obyčajného textu (napr. preklad z internetu).
 *
 *   # Názov balíčka          (nepovinné)
 *   [čierne]
 *   Čo ma drží pri živote?
 *   Novinka roka: ____.
 *   Otázka bez medzery pre dve karty? (vyber 2)
 *   [biele]
 *   Fernet o desiatej ráno.
 *
 * Bez nadpisov [čierne]/[biele] sa karta s "_" alebo otáznikom na konci berie ako čierna,
 * ostatné ako biele. Zvláda aj text z PDF (karty oddelené prázdnym riadkom, značky PICK 2).
 * Samotný parser je v public/deck-parser.js – používa ho aj prehliadač.
 */
const fs = require('fs');
const path = require('path');
const U = require('../util');

const DeckParser = require('../../public/deck-parser.js');

const MAX_LEN = 220;

// Spoločný parser + serverové čistenie textu (dôveryhodné je len to, čo prejde tadiaľto).
function parseDeck(text) {
  const raw = DeckParser.parseDeck(typeof text === 'string' ? text : '');
  const black = [];
  const white = [];
  for (const c of raw.black) {
    const t = U.cleanString(c.text, MAX_LEN);
    if (t) black.push({ text: t, pick: Math.min(3, Math.max(1, Number(c.pick) || 1)) });
  }
  for (const w of raw.white) {
    const t = U.cleanString(w, MAX_LEN);
    if (t) white.push(t);
  }
  return { name: U.cleanString(raw.name, 40), black, white };
}

const PdfCards = require('../../public/pdf-cards.js');

async function pdfToText(buf) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const tc = await page.getTextContent();
    pages.push(PdfCards.itemsToText(tc.items));
  }
  await doc.destroy();
  return pages.join('\n\n');
}

// Balíčky zo súborov *.txt a *.pdf v priečinku cards/ (alebo v priečinku z premennej CARDS_DIR).
async function loadFolderPacks() {
  const dir = process.env.CARDS_DIR || path.join(__dirname, '..', '..', 'cards');
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => /\.(txt|pdf)$/i.test(f)).sort();
  } catch (e) {
    return [];
  }
  const packs = [];
  for (const f of files) {
    try {
      const isPdf = /\.pdf$/i.test(f);
      const buf = fs.readFileSync(path.join(dir, f));
      const text = isPdf ? await pdfToText(buf) : buf.toString('utf8');
      const raw = DeckParser.parseDeck(text, { paragraphs: isPdf });
      const deck = parseDeck(DeckParser.toText(raw));
      if (!deck.black.length && !deck.white.length) {
        console.warn(`Balíček ${f}: nenašiel som žiadne karty.`);
        continue;
      }
      const base = f.replace(/\.(txt|pdf)$/i, '');
      const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'balicek';
      packs.push({
        id: 'subor-' + slug,
        name: deck.name || base,
        desc: 'Balíček zo súboru ' + f + '.',
        default: true,
        black: deck.black,
        white: deck.white,
      });
      console.log(`Načítaný balíček ${f}: ${deck.black.length} čiernych, ${deck.white.length} bielych` + (raw.skipped ? ` (vynechané: ${raw.skipped})` : ''));
    } catch (e) {
      console.warn(`Balíček ${f} sa nepodarilo načítať: ${e.message}`);
    }
  }
  return packs;
}

module.exports = { parseDeck, loadFolderPacks };
