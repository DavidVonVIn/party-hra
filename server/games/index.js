'use strict';
/*
 * Register hier. Novú hru pridáš tak, že vytvoríš modul s rovnakým rozhraním ako ./cah.js
 * (id, name, settingsSchema, defaultSettings, normalizeSettings, canStart, create)
 * a pridáš ho sem. Klient si zoznam hier stiahne sám.
 */
const cah = require('./cah');
const hangman = require('./hangman');
const draw = require('./draw');
const golf = require('./golf');

const soon = (id, name, tagline) => ({ id, name, tagline, minPlayers: 2, maxPlayers: 6, available: false });

// bez prototypu, aby sa za hru nedalo vydávať napr. „constructor“
module.exports = Object.assign(Object.create(null), {
  cah,
  hangman,
  draw,
  golf,
  clovece: soon('clovece', 'Človeče, nehnevaj sa', 'Klasika s kockou a hádkami.'),
  pexeso: soon('pexeso', 'Pexeso', 'Kto si zapamätá viac dvojíc?'),
  kocky: soon('kocky', 'Kocky', 'Päť kociek, tri hody, jedna tabuľka.'),
});
