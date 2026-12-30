'use strict';
// Hrá sa s distribuovanými súbormi, bez kariet zo súkromných stolov.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const hangman = require('../server/games/hangman');
const cah = require('../server/games/cah');
const { categoriesOf } = require('../server/games/cah-categories');

const ctx = { playerIds: ['a', 'b', 'c'], log() {}, nameOf: (id) => id, isOnline: () => true };

function testGallows() {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/games-ui.js'), 'utf8'),
    { window, UI: { esc: String, plural: () => 'chýb' } });
  const scene = {};
  const head = {};
  const board = {
    addEventListener() {},
    querySelector: (q) => ({ '[data-p="scene"]': scene, '[data-p="head"]': head })[q],
  };
  const show = (game) => {
    window.GameUI.render(board, { g: game.viewFor(null), screen: 'tv', who: (id) => ({ name: id }) });
    return scene.innerHTML;
  };
  for (let lives = 5; lives <= 10; lives++) {
    const game = hangman.create({ ...ctx, settings: hangman.normalizeSettings({ lives }) });
    game.start();
    const guesser = ctx.playerIds.find((id) => id !== game.leaderId);
    assert.ok(game.action(game.leaderId, 'word', { word: 'vlak' }).ok);
    let count = -1;
    for (let errors = 0; errors <= lives; errors++) {
      if (errors) assert.equal(game.action(guesser, 'solve', { text: 'auto' }).hit, false);
      const svg = show(game);
      const parts = (svg.match(/data-part=/g) || []).length;
      assert.ok(parts > count);
      assert.equal(parts === 10, errors === lives);
      assert.equal(svg.includes('Obesenec na šibenici'), errors === lives);
      count = parts;
    }
    assert.ok(game.result.lost);
    assert.match(head.innerHTML, /Obesenec visí/);
    game.nextRound();
    assert.doesNotMatch(show(game), /data-part=/);
    game.action(game.leaderId, 'word', { word: 'vlak' });
    const next = ctx.playerIds.find((id) => id !== game.leaderId);
    game.action(next, 'letter', { letter: 'Z' });
    assert.ok(game.action(next, 'solve', { text: 'vlak' }).hit);
    assert.match(show(game), /Slovo uhádnuté/);
    assert.doesNotMatch(show(game), /data-part="4"/); // po výhre bez lana
  }
  console.log('Šibenica, výhra a prehra pri 5 až 10 chybách ✓');
}

async function testPacks() {
  process.env.CARDS_DIR = path.join(__dirname, '../cards');
  await cah.init();
  const options = (key) => cah.settingsSchema.find((s) => s.key === key).options;
  const fresh = options('packs').filter((p) => p.group === 'Novinky 2026/2027');
  // Balíčky v cards/ nie sú v repozitári (je tam len vzor) – bez nich test balíčkov preskoč.
  if (!fresh.length) {
    console.log('Balíčky Novinky 2026/2027 v cards/ chýbajú – test balíčkov preskočený');
    return;
  }
  assert.equal(fresh.length, 4);
  const packs = fresh.map((p) => p.id);
  const cats = options('cats');
  const bit = (id) => cats.find((c) => c.id === id).bit;
  const settings = { ...cah.defaultSettings(), packs, blanks: false };
  for (const p of fresh) {
    assert.equal(p.black, 18);
    assert.equal(p.white, 50);
    assert.equal(cah.canStart(ctx.playerIds, { ...settings, packs: [p.id] }), null);
    if (p.id.endsWith('-ai')) assert.ok(p.masks.every(([mask]) => mask & bit('net')));
    if (p.id.endsWith('-reality')) assert.ok(p.masks.every(([mask]) => mask & bit('reality')));
  }
  for (const pack of cah._internals.PREPARED) {
    if (!pack.id.startsWith('subor-kpl-') && pack.id.startsWith('subor-') && pack.id !== 'subor-dnesna-doba') continue;
    for (const c of [...pack.white, ...pack.black]) {
      assert.doesNotMatch(c.text, /(?<!\p{L})(?:sirot\p{L}*|sirôt|mŕtvi rodičia|mŕtve bábätká|deti s rakovinou|detská práca)(?!\p{L})/iu);
    }
  }
  assert.deepEqual(categoriesOf('Teplá voda v striedavej starostlivosti.'), ['bezne']);
  assert.deepEqual(categoriesOf('AI slop na pohrebe.'), ['smrt', 'net']);
  assert.deepEqual(categoriesOf('Rakva z požičovne.'), ['smrt']);
  assert.deepEqual(categoriesOf('Burčiak na Farme.'), ['alko', 'reality']);
  // Porovnaj náhľad v nastaveniach s kompletným balíkom vrátane rozdaných kariet.
  for (const off of [0, ...cats.map((c) => c.bit), bit('net') | bit('reality') | bit('politika')]) {
    const enabled = cats.filter((c) => !(c.bit & off)).map((c) => c.id);
    const game = cah.create({ ...ctx, settings: { ...settings, cats: enabled } });
    game.start();
    const black = [game.black, ...game.blackDeck];
    const white = [...game.whiteDeck, ...[...game.players.values()].flatMap((p) => p.hand)];
    const rows = fresh.flatMap((p) => p.masks).filter(([mask]) => !(mask & off));
    assert.equal(black.length, rows.reduce((n, r) => n + r[1], 0));
    assert.equal(white.length, rows.reduce((n, r) => n + r[2], 0));
    assert.ok([...black, ...white].every((c) => c.mask && !(c.mask & off)));
    assert.ok(black.every((c) => c.pick === Math.max(1, (c.text.match(/_/g) || []).length)));
  }
  console.log('Novinky, pôvodné balíčky a filtre ✓');
}

testGallows();
testPacks().catch((err) => { console.error(err); process.exitCode = 1; });
