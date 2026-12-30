'use strict';
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const GAMES = require('./games');
const U = require('./util');
const NET = require('./net');
const STORE = require('./store');
const SEC = require('./security');

let PORT = Number(process.env.PORT) || 3000;
// Telefónom pri hre zhasína displej, preto držíme miesto dlho; hostiteľa však odovzdáme skôr.
const GRACE_MS = (Number(process.env.GRACE_MIN) || 10) * 60 * 1000;
const HOST_AWAY_MS = 60 * 1000;
// Opustené stoly: s časovým limitom po 2 kolách bez jediného človeka, bez limitu po 2 minútach.
const IDLE_ROUNDS = 2;
const IDLE_MS = (Number(process.env.IDLE_SEC) || 120) * 1000;
const IDLE_WARN_MS = Math.min(30000, IDLE_MS / 2);
const IDLE_WAITING_MS = 15 * 60 * 1000; // stôl, pri ktorom sa práve nehrá
const MAX_ROOMS = Number(process.env.MAX_ROOMS) || (SEC.HOSTED ? 60 : 300);
const MAX_SESSIONS = 5000;
const MIN = 60000;
const newPin = () => String(100000 + U.randomInt(900000));
const CHAT_KEEP = 80;

// ---------------------------------------------------------------- HTTP
const app = express();
app.disable('x-powered-by');
app.get('/health', (_req, res) => res.json({ ok: true }));
app.use(SEC.headers);
app.use(SEC.gate);
app.post('/vstup', express.json({ limit: '1kb' }), SEC.enter);
if (SEC.HOSTED) app.get('/robots.txt', (_req, res) => res.type('text/plain').send('User-agent: *\nDisallow: /\n'));
app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: 0 }));
// pdf.js na čítanie PDF s kartami priamo v prehliadači
const PDFJS_DIR = path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'legacy', 'build');
app.use('/vendor/pdfjs', express.static(PDFJS_DIR, { maxAge: '7d' }));
app.get('/tv', (_req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'tv.html')));
app.get('/tablet', (_req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'tablet.html')));
// na internete adresy z vnútornej siete nikomu nehovoríme
app.get('/api/net', (_req, res) => res.json({ urls: SEC.HOSTED && !process.env.PUBLIC_URL ? [] : NET.urls(PORT) }));
app.use((_req, res) => res.status(404).type('text/plain').send('Taká stránka tu nie je.'));
app.use((err, _req, res, _next) => res.status(err.status >= 400 && err.status < 500 ? err.status : 500).json({ error: 'Požiadavka sa nepodarila.' }));

const server = http.createServer(app);
const io = new Server(server, {
  pingInterval: 15000,
  pingTimeout: 20000,
  maxHttpBufferSize: 1024 * 1024, // kvôli vloženým vlastným kartám
  connectTimeout: 10000,
  allowRequest: SEC.allowRequest,
});
SEC.track(io.engine);

// ---------------------------------------------------------------- stav
/** token -> session */
const sessions = new Map();
/** public id -> session */
const sessionsById = new Map();
/** kód -> miestnosť */
const rooms = new Map();

function publicPlayer(s, room) {
  return {
    id: s.id,
    name: s.name,
    avatar: s.avatar,
    online: !!s.socketId,
    isHost: room ? room.hostId === s.id : false,
  };
}

function gameInfoList() {
  return Object.values(GAMES).map((g) => ({
    id: g.id,
    name: g.name,
    tagline: g.tagline,
    minPlayers: g.minPlayers,
    maxPlayers: g.maxPlayers,
    available: g.available !== false,
    steps: g.steps || null,
    settingsSchema: g.settingsSchema || null,
    defaultSettings: g.defaultSettings ? g.defaultSettings() : {},
  }));
}

function lobbyList() {
  const list = [];
  for (const r of rooms.values()) {
    if (r.hidden) continue;
    const host = sessionsById.get(r.hostId);
    list.push({
      code: r.code,
      name: r.name,
      locked: !!r.pass,
      players: r.players.size,
      max: r.settings.maxPlayers,
      status: r.status,
      game: GAMES[r.gameId].name,
      host: host ? host.name : '',
      hostAvatar: host ? host.avatar : null,
    });
  }
  list.sort((a, b) => (a.status === 'waiting' ? 0 : 1) - (b.status === 'waiting' ? 0 : 1) || b.players - a.players);
  return list;
}

let lobbyTimer = null;
function broadcastLobby() {
  if (lobbyTimer) return;
  lobbyTimer = setTimeout(() => {
    lobbyTimer = null;
    io.to('lobby').emit('lobby:rooms', lobbyList());
  }, 250);
}

function roomView(room, forId) {
  const players = [...room.players.keys()]
    .map((id) => sessionsById.get(id))
    .filter(Boolean)
    .map((s) => publicPlayer(s, room));
  return {
    code: room.code,
    name: room.name,
    hidden: room.hidden,
    locked: !!room.pass,
    hostId: room.hostId,
    gameId: room.gameId,
    gameName: GAMES[room.gameId].name,
    settings: room.settings,
    custom: room.custom && GAMES[room.gameId].maskCounts ? { name: room.custom.name, black: room.custom.black.length, white: room.custom.white.length, masks: GAMES[room.gameId].maskCounts(room.custom) } : null,
    status: room.status,
    players,
    you: forId,
    padPin: forId && forId === room.hostId ? room.padPin : null,
    pads: (io.sockets.adapter.rooms.get('pad:' + room.code) || { size: 0 }).size,
    game: room.game ? room.game.viewFor(forId) : null,
    idle: room.idleWarn || null,
    serverNow: Date.now(),
  };
}

// spoločný tablet vidí to, čo hráč, ktorý je práve na rade
const padView = (room) => roomView(room, (room.game && room.game.leaderId) || null);

function broadcastRoom(room) {
  if (room.pending) return;
  room.pending = true;
  setImmediate(() => {
    room.pending = false;
    if (!rooms.has(room.code)) return;
    for (const id of room.players.keys()) {
      const s = sessionsById.get(id);
      if (s && s.socketId) io.to(s.socketId).emit('room:state', roomView(room, id));
    }
    io.to('tv:' + room.code).emit('tv:state', roomView(room, null));
    io.to('pad:' + room.code).emit('pad:state', padView(room));
  });
  broadcastLobby();
}

function systemMessage(room, text) {
  pushChat(room, { kind: 'system', text });
}

function pushChat(room, msg) {
  const full = { id: U.makeId(4), ts: Date.now(), ...msg };
  room.chat.push(full);
  if (room.chat.length > CHAT_KEEP) room.chat.splice(0, room.chat.length - CHAT_KEEP);
  io.to('r:' + room.code).emit('chat:msg', full);
}

function nameOf(id) {
  const s = sessionsById.get(id);
  return s ? s.name : '';
}

// ---------------------------------------------------------------- miestnosti
function gameCtx(room) {
  return {
    settings: room.settings,
    custom: room.custom || null,
    playerIds: [...room.players.keys()],
    nameOf: (id) => (room.game && room.game.botName(id)) || nameOf(id),
    isOnline: (id) => {
      const s = sessionsById.get(id);
      return !!(s && s.socketId);
    },
    log: (text) => systemMessage(room, text),
    changed: () => broadcastRoom(room),
  };
}

function createGame(room) {
  room.game = GAMES[room.gameId].create(gameCtx(room));
  room.status = 'playing';
  room.game.start();
}

function checkGameEnd(room) {
  if (!room.game) return;
  if (room.game.aborted) {
    systemMessage(room, room.game.aborted);
    room.game = null;
    room.status = 'waiting';
  } else if (room.game.isOver()) {
    room.status = 'over';
  }
}

function addToRoom(room, s, socket) {
  touch(room);
  room.players.set(s.id, { joinedAt: Date.now() });
  s.roomCode = room.code;
  if (socket) {
    socket.leave('lobby');
    socket.join('r:' + room.code);
    socket.emit('chat:history', room.chat);
  }
  systemMessage(room, `${s.name} prichádza ku stolu.`);
  if (room.game && !room.game.isOver()) room.game.addPlayer(s.id);
  broadcastRoom(room);
}

// niekto pri stole žije
function touch(room) {
  room.lastActive = Date.now();
  if (room.game && room.game.touch) room.game.touch();
  if (room.idleWarn) {
    room.idleWarn = null;
    broadcastRoom(room);
  }
}

// Zavrie opustený stôl, alebo naň vopred upozorní.
function checkIdle(room, now) {
  const quiet = now - (room.lastActive || room.createdAt);
  if (room.status !== 'playing') {
    if (quiet > IDLE_WAITING_MS) closeRoom(room, 'Pri stole sa 15 minút nič nedialo.');
    return;
  }
  let warn = null;
  if ((room.settings.roundTime || room.settings.drawTime || room.settings.holeTime) && room.game.phase !== 'choose') {
    if (room.game.idleRounds >= IDLE_ROUNDS) return closeRoom(room, 'Dve kolá po sebe nikto nehral.');
    if (room.game.idleRounds === IDLE_ROUNDS - 1 && !room.game.active) warn = { rounds: true };
  } else {
    if (quiet >= IDLE_MS) return closeRoom(room, 'Dve minúty nikto nehral.');
    if (quiet >= IDLE_MS - IDLE_WARN_MS) warn = { at: room.lastActive + IDLE_MS };
  }
  if (!!warn !== !!room.idleWarn) {
    room.idleWarn = warn;
    broadcastRoom(room);
  }
}

function dropScreens(room) {
  for (const k of ['tv', 'pad']) {
    io.to(k + ':' + room.code).emit(k + ':closed');
    io.in(k + ':' + room.code).socketsLeave(k + ':' + room.code);
  }
}

function closeRoom(room, reason) {
  rooms.delete(room.code);
  room.game = null;
  for (const id of room.players.keys()) {
    const s = sessionsById.get(id);
    if (!s || s.roomCode !== room.code) continue;
    s.roomCode = null;
    if (s.graceTimer) clearTimeout(s.graceTimer);
    s.graceTimer = null;
    const sock = s.socketId && io.sockets.sockets.get(s.socketId);
    if (sock) {
      sock.leave('r:' + room.code);
      sock.join('lobby');
      sock.emit('room:closed', { name: room.name, reason });
    }
  }
  dropScreens(room);
  broadcastLobby();
}

function passHost(room, fromId, onlineOnly) {
  const next = [...room.players.entries()]
    .map(([id, p]) => ({ s: sessionsById.get(id), p }))
    .filter((x) => x.s && x.s.id !== fromId && (!onlineOnly || x.s.socketId))
    .sort((a, b) => (b.s.socketId ? 1 : 0) - (a.s.socketId ? 1 : 0) || a.p.joinedAt - b.p.joinedAt)[0];
  if (!next) return;
  room.hostId = next.s.id;
  systemMessage(room, `${next.s.name} je nový hostiteľ.`);
}

function removeFromRoom(s, reason) {
  const room = rooms.get(s.roomCode);
  s.roomCode = null;
  if (s.graceTimer) {
    clearTimeout(s.graceTimer);
    s.graceTimer = null;
  }
  if (s.socketId) {
    const sock = io.sockets.sockets.get(s.socketId);
    if (sock && room) {
      sock.leave('r:' + room.code);
      sock.join('lobby');
      sock.emit('lobby:rooms', lobbyList());
    }
  }
  if (!room) return;
  room.players.delete(s.id);
  if (room.game) {
    room.game.removePlayer(s.id);
    checkGameEnd(room);
  }
  const verb = reason === 'kick' ? 'bol(a) vyhodený(á) od stola' : reason === 'timeout' ? 'sa odpojil(a) a odišiel(a)' : 'odchádza od stola';
  if (room.players.size === 0) {
    rooms.delete(room.code);
    dropScreens(room);
    broadcastLobby();
    return;
  }
  systemMessage(room, `${s.name} ${verb}.`);
  if (room.hostId === s.id) passHost(room, s.id);
  broadcastRoom(room);
}

// ---------------------------------------------------------------- sockety
function rateOk(s, key, max, windowMs) {
  const now = Date.now();
  s.rate[key] = (s.rate[key] || []).filter((t) => now - t < windowMs);
  if (s.rate[key].length >= max) return false;
  s.rate[key].push(now);
  return true;
}

io.on('connection', (socket) => {
  SEC.guard(socket);
  const ip = socket.data.ip;
  let s = null;
  // hľadanie stolov skúšaním kódov
  const findRoom = (code) => {
    if (SEC.blocked('code', ip, 60)) return { error: 'Priveľa pokusov. Počkaj minútku.' };
    const room = typeof code === 'string' && rooms.get(code.toUpperCase().trim());
    if (room) return { room };
    SEC.fail('code', ip, MIN);
    return { error: 'Taký stôl neexistuje (alebo sa už rozišli).' };
  };
  const wrongPassword = (password, room) => {
    if (SEC.blocked('pw', ip, 20)) return 'Priveľa pokusov. Počkaj pár minút.';
    if (U.checkPassword(String(password).slice(0, 60), room.pass)) return null;
    SEC.fail('pw', ip, 5 * MIN);
    return 'Nesprávne heslo.';
  };

  const reply = (cb, data) => {
    if (typeof cb === 'function') cb(data);
  };

  // ---- veľká obrazovka: len sa pozerá, nevidí nikomu do ruky
  let tvRoom = null;
  let padRoom = null;
  let tvTries = [];
  const tvLeave = () => {
    if (tvRoom) socket.leave('tv:' + tvRoom);
    tvRoom = null;
  };
  socket.on('tv:hello', (_d, cb) => {
    tvLeave();
    socket.join('lobby');
    reply(cb, { rooms: lobbyList() });
  });
  socket.on('tv:watch', (data, cb) => {
    data = data || {};
    const { room, error } = findRoom(data.code);
    if (!room) return reply(cb, { error });
    if (room.pass) {
      if (!data.password) return reply(cb, { needPassword: true, name: room.name });
      const now = Date.now();
      tvTries = tvTries.filter((t) => now - t < 60000);
      if (tvTries.length >= 8) return reply(cb, { error: 'Priveľa pokusov. Počkaj minútku.' });
      tvTries.push(now);
      const bad = wrongPassword(data.password, room);
      if (bad) return reply(cb, { needPassword: true, name: room.name, error: bad });
    }
    tvLeave();
    tvRoom = room.code;
    socket.join('tv:' + room.code);
    reply(cb, { ok: true, state: roomView(room, null) });
  });
  const need = (cb) => {
    if (!s) {
      reply(cb, { error: 'Najprv sa predstav.' });
      return false;
    }
    return true;
  };
  const myRoom = () => (s && s.roomCode ? rooms.get(s.roomCode) : null);

  socket.on('hello', (data, cb) => {
    data = data || {};
    const name = U.cleanString(data.name, 20);
    if (name.length < 2) return reply(cb, { error: 'Meno musí mať aspoň 2 znaky.' });
    const avatar = U.validAvatar(data.avatar) ? data.avatar : U.randomAvatar();
    let token = typeof data.token === 'string' && /^[a-f0-9]{32}$/.test(data.token) ? data.token : null;
    s = token ? sessions.get(token) : null;
    if (!s) {
      if (sessions.size >= MAX_SESSIONS || !SEC.allow('new', ip, 120, 10 * MIN)) return reply(cb, { error: 'Priveľa nových hráčov naraz. Skús to o chvíľu.' });
      token = U.makeId(16);
      s = { token, id: U.makeId(5), name, avatar, socketId: null, roomCode: null, rate: {}, lastSeen: Date.now() };
      sessions.set(token, s);
      sessionsById.set(s.id, s);
    }
    // ten istý hráč v inej karte prehliadača -> staré pripojenie odpojíme
    if (s.socketId && s.socketId !== socket.id) {
      const old = io.sockets.sockets.get(s.socketId);
      if (old) {
        old.emit('session:replaced');
        old.disconnect(true);
      }
    }
    s.name = name;
    s.avatar = avatar;
    s.socketId = socket.id;
    s.lastSeen = Date.now();
    if (s.graceTimer) {
      clearTimeout(s.graceTimer);
      s.graceTimer = null;
    }
    const room = myRoom();
    if (room) {
      socket.join('r:' + room.code);
      socket.emit('chat:history', room.chat);
      if (room.game && room.game.onPresenceChange) room.game.onPresenceChange(s.id, true);
      broadcastRoom(room);
    } else {
      s.roomCode = null;
      socket.join('lobby');
    }
    reply(cb, { ok: true, token, id: s.id, name: s.name, avatar: s.avatar, games: gameInfoList(), room: room ? room.code : null });
    socket.emit('lobby:rooms', lobbyList());
  });

  socket.on('profile', (data, cb) => {
    if (!need(cb)) return;
    if (!rateOk(s, 'profile', 12, MIN)) return reply(cb, { error: 'Pomaly.' });
    data = data || {};
    const name = U.cleanString(data.name, 20);
    if (name.length < 2) return reply(cb, { error: 'Meno musí mať aspoň 2 znaky.' });
    s.name = name;
    if (U.validAvatar(data.avatar)) s.avatar = data.avatar;
    const room = myRoom();
    if (room) broadcastRoom(room);
    reply(cb, { ok: true, name: s.name, avatar: s.avatar });
  });

  socket.on('lobby:list', (_d, cb) => reply(cb, lobbyList()));

  socket.on('room:create', (data, cb) => {
    if (!need(cb)) return;
    if (!rateOk(s, 'create', 5, MIN) || !SEC.allow('create', ip, 40, 60 * MIN)) return reply(cb, { error: 'Pomaly, skús to o chvíľu.' });
    if (rooms.size >= MAX_ROOMS) return reply(cb, { error: 'Server je plný, skús neskôr.' });
    data = data || {};
    const def = GAMES[data.gameId] || GAMES.cah;
    if (def.available === false) return reply(cb, { error: 'Táto hra ešte nie je hotová.' });
    const name = U.cleanString(data.name, 32) || `Stôl hráča ${s.name}`;
    const pw = typeof data.password === 'string' ? data.password.trim().slice(0, 40) : '';
    let custom = null;
    if (typeof data.customText === 'string' && data.customText.trim() && def.importCustom) {
      custom = def.importCustom(data.customText);
      if (!custom) return reply(cb, { error: 'Vo vložených kartách som nenašiel ani jednu kartu. Skontroluj formát.' });
    }
    let settings = data.settings || {};
    if (custom) {
      const base = Array.isArray(settings.packs) ? settings.packs : def.defaultSettings().packs;
      settings = { ...settings, packs: data.onlyCustom ? [def.CUSTOM_ID] : [...base, def.CUSTOM_ID] };
    }
    if (s.roomCode) removeFromRoom(s, 'leave');
    let code;
    do code = U.makeCode(5);
    while (rooms.has(code));
    const room = {
      code,
      name,
      hidden: !!data.hidden,
      pass: pw ? U.hashPassword(pw) : null,
      hostId: s.id,
      gameId: def.id,
      settings: def.normalizeSettings(settings, { custom }),
      custom,
      players: new Map(),
      banned: new Set(),
      chat: [],
      game: null,
      status: 'waiting',
      createdAt: Date.now(),
      padPin: newPin(),
    };
    rooms.set(code, room);
    addToRoom(room, s, socket);
    reply(cb, { ok: true, code, custom: custom ? { black: custom.black.length, white: custom.white.length } : null });
  });

  socket.on('room:peek', (data, cb) => {
    const { room, error } = findRoom(data && data.code);
    if (!room) return reply(cb, { error });
    reply(cb, { ok: true, code: room.code, name: room.name, locked: !!room.pass, players: room.players.size, max: room.settings.maxPlayers, game: GAMES[room.gameId].name, status: room.status });
  });

  socket.on('room:join', (data, cb) => {
    if (!need(cb)) return;
    data = data || {};
    if (!rateOk(s, 'join', 20, MIN)) return reply(cb, { error: 'Pomaly, skús to o chvíľu.' });
    const { room, error } = findRoom(data.code);
    if (!room) return reply(cb, { error });
    const code = room.code;
    if (room.players.has(s.id)) {
      s.roomCode = room.code;
      socket.leave('lobby');
      socket.join('r:' + room.code);
      socket.emit('chat:history', room.chat);
      broadcastRoom(room);
      return reply(cb, { ok: true, code });
    }
    if (room.banned.has(s.token)) return reply(cb, { error: 'Hostiteľ ťa od tohto stola vyhodil.' });
    if (room.players.size >= room.settings.maxPlayers) return reply(cb, { error: 'Pri stole už nie je voľné miesto.' });
    if (room.pass) {
      if (!rateOk(s, 'pw', 8, 60000)) return reply(cb, { error: 'Priveľa pokusov. Počkaj minútku.' });
      if (!data.password) return reply(cb, { error: 'Tento stôl je zamknutý heslom.', needPassword: true });
      const bad = wrongPassword(data.password, room);
      if (bad) return reply(cb, { error: bad, needPassword: true });
    }
    if (s.roomCode) removeFromRoom(s, 'leave');
    addToRoom(room, s, socket);
    reply(cb, { ok: true, code });
  });

  socket.on('room:leave', (_d, cb) => {
    if (!need(cb)) return;
    if (s.roomCode) removeFromRoom(s, 'leave');
    reply(cb, { ok: true });
  });

  const hostOnly = (cb) => {
    const room = myRoom();
    if (!room) {
      reply(cb, { error: 'Nie si pri žiadnom stole.' });
      return null;
    }
    if (room.hostId !== s.id) {
      reply(cb, { error: 'Toto môže len hostiteľ.' });
      return null;
    }
    if (!rateOk(s, 'host', 40, 30000)) {
      reply(cb, { error: 'Pomaly.' });
      return null;
    }
    return room;
  };

  socket.on('room:settings', (data, cb) => {
    if (!need(cb)) return;
    const room = hostOnly(cb);
    if (!room) return;
    data = data || {};
    if (room.status === 'playing') return reply(cb, { error: 'Počas hry sa pravidlá meniť nedajú.' });
    const def = GAMES[room.gameId];
    let added = null;
    if (typeof data.customText === 'string' && data.customText.trim() && def.importCustom) {
      added = def.importCustom(data.customText);
      if (!added) return reply(cb, { error: 'Vo vložených kartách som nenašiel ani jednu kartu. Skontroluj formát.' });
      room.custom = added;
    }
    let next = { ...room.settings, ...(data.settings || {}) };
    if (added) {
      const base = (next.packs || []).filter((id) => id !== def.CUSTOM_ID);
      next.packs = data.onlyCustom ? [def.CUSTOM_ID] : [...base, def.CUSTOM_ID];
    }
    room.settings = def.normalizeSettings(next, { custom: room.custom });
    if (added) systemMessage(room, `Hostiteľ nahral vlastné karty: ${added.black.length} čiernych, ${added.white.length} bielych.`);
    touch(room);
    if (typeof data.name === 'string') room.name = U.cleanString(data.name, 32) || room.name;
    if (typeof data.hidden === 'boolean') room.hidden = data.hidden;
    if (typeof data.password === 'string' && rateOk(s, 'pwset', 6, MIN)) {
      const pw = data.password.trim().slice(0, 40);
      room.pass = pw ? U.hashPassword(pw) : null;
    }
    broadcastRoom(room);
    reply(cb, { ok: true, custom: added ? { black: added.black.length, white: added.white.length } : null });
  });

  socket.on('room:kick', (data, cb) => {
    if (!need(cb)) return;
    const room = hostOnly(cb);
    if (!room) return;
    const target = sessionsById.get(data && data.playerId);
    if (!target || !room.players.has(target.id) || target.id === s.id) return reply(cb, { error: 'Hráča sa nepodarilo vyhodiť.' });
    room.banned.add(target.token);
    if (target.socketId) io.to(target.socketId).emit('room:kicked', { name: room.name });
    removeFromRoom(target, 'kick');
    reply(cb, { ok: true });
  });

  socket.on('room:host', (data, cb) => {
    if (!need(cb)) return;
    const room = hostOnly(cb);
    if (!room) return;
    const target = sessionsById.get(data && data.playerId);
    if (!target || !room.players.has(target.id)) return reply(cb, { error: 'Hráč nie je pri stole.' });
    room.hostId = target.id;
    systemMessage(room, `${target.name} je nový hostiteľ.`);
    broadcastRoom(room);
    reply(cb, { ok: true });
  });

  socket.on('room:game', (data, cb) => {
    if (!need(cb)) return;
    const room = hostOnly(cb);
    if (!room) return;
    if (room.status === 'playing') return reply(cb, { error: 'Najprv ukončite rozohranú hru.' });
    const def = GAMES[data && data.gameId];
    if (!def || def.available === false) return reply(cb, { error: 'Taká hra tu nie je.' });
    touch(room);
    room.memory = room.memory || {};
    room.memory[room.gameId] = room.settings; // nastavenia každej hry si stôl pamätá
    room.gameId = def.id;
    room.game = null;
    room.status = 'waiting';
    room.settings = def.normalizeSettings({ ...(room.memory[def.id] || {}), maxPlayers: Math.max(room.settings.maxPlayers, room.players.size) }, { custom: room.custom });
    systemMessage(room, `Hostiteľ vybral hru ${def.name}.`);
    broadcastRoom(room);
    reply(cb, { ok: true });
  });

  // ---- kreslenie
  const drawRoom = () => {
    if (padRoom) return rooms.get(padRoom);
    const room = myRoom();
    return room && room.game && room.game.leaderId === s.id ? room : null;
  };
  let drawCount = 0;
  let drawWindow = 0;
  socket.on('draw:op', (op) => {
    const room = drawRoom();
    if (!room || !room.game || !room.game.draw) return;
    const now = Date.now();
    if (now - drawWindow > 1000) [drawWindow, drawCount] = [now, 0];
    if (++drawCount > 150) return;
    const out = room.game.draw(op);
    if (!out) return;
    touch(room);
    socket.to(['r:' + room.code, 'tv:' + room.code, 'pad:' + room.code]).emit('draw:op', out);
  });
  socket.on('draw:get', (_d, cb) => {
    const room = padRoom || tvRoom ? rooms.get(padRoom || tvRoom) : myRoom();
    reply(cb, { strokes: (room && room.game && room.game.strokes) || [], round: room && room.game ? room.game.round : 0 });
  });

  // ---- spoločný tablet: pripája sa kódom stola a PIN-om od hostiteľa
  let padTries = [];
  socket.on('pad:join', (data, cb) => {
    data = data || {};
    const now = Date.now();
    padTries = padTries.filter((t) => now - t < 60000);
    if (padTries.length >= 8) return reply(cb, { error: 'Priveľa pokusov. Počkaj minútku.' });
    if (SEC.blocked('pin', ip, 15)) return reply(cb, { error: 'Priveľa pokusov. Počkaj pár minút.' });
    const room = typeof data.code === 'string' ? rooms.get(data.code.toUpperCase().trim()) : null;
    if (!room || data.pin !== room.padPin) {
      padTries.push(now);
      SEC.fail('pin', ip, 5 * MIN);
      // niekto PIN háda z viacerých miest: hostiteľ dostane nový
      if (room && SEC.fail('pinroom', room.code, 10 * MIN) % 30 === 0) {
        room.padPin = newPin();
        broadcastRoom(room);
      }
      return reply(cb, { error: 'Kód stola alebo PIN nesedí.' });
    }
    if (padRoom) socket.leave('pad:' + padRoom);
    padRoom = room.code;
    socket.join('pad:' + room.code);
    broadcastRoom(room);
    reply(cb, { ok: true, state: padView(room) });
  });
  socket.on('pad:action', (data, cb) => {
    const room = padRoom && rooms.get(padRoom);
    if (!room || !room.game) return reply(cb, { error: 'Hra práve nebeží.' });
    data = data || {};
    if (!['choose', 'word', 'award', 'skip', 'next'].includes(data.type)) return reply(cb, { error: 'Toto z tabletu nejde.' });
    if (room.gameId !== 'draw') return reply(cb, { error: 'Táto hra tablet nepoužíva.' });
    const res = room.game.action(room.game.leaderId, data.type, data.payload || {}, { host: true }) || {};
    if (res.ok) touch(room);
    checkGameEnd(room);
    broadcastRoom(room);
    reply(cb, res);
  });

  socket.on('room:start', (_d, cb) => {
    if (!need(cb)) return;
    const room = hostOnly(cb);
    if (!room) return;
    if (room.status === 'playing') return reply(cb, { error: 'Hra už beží.' });
    const def = GAMES[room.gameId];
    const err = def.canStart([...room.players.keys()], room.settings, room.custom);
    if (err) return reply(cb, { error: err });
    createGame(room);
    room.lastActive = Date.now();
    checkGameEnd(room);
    broadcastRoom(room);
    reply(cb, { ok: true });
  });

  socket.on('room:stop', (_d, cb) => {
    if (!need(cb)) return;
    const room = hostOnly(cb);
    if (!room) return;
    if (!room.game) return reply(cb, { ok: true });
    room.game = null;
    room.status = 'waiting';
    systemMessage(room, 'Hostiteľ ukončil hru. Späť k debate pri stole.');
    broadcastRoom(room);
    reply(cb, { ok: true });
  });

  socket.on('game:action', (data, cb) => {
    if (!need(cb)) return;
    const room = myRoom();
    if (!room || !room.game) return reply(cb, { error: 'Hra práve nebeží.' });
    if (!rateOk(s, 'act', 30, 5000)) return reply(cb, { error: 'Pomalšie, prosím.' });
    data = data || {};
    const res = room.game.action(s.id, String(data.type || ''), data.payload || {}, { host: room.hostId === s.id }) || {};
    if (room.game && res.ok) touch(room);
    checkGameEnd(room);
    broadcastRoom(room);
    reply(cb, res);
  });

  socket.on('chat:send', (data, cb) => {
    if (!need(cb)) return;
    const room = myRoom();
    if (!room) return reply(cb, { error: 'Nie si pri stole.' });
    const text = U.cleanString(data && data.text, 300);
    if (!text) return reply(cb, { error: 'Prázdna správa.' });
    if (!rateOk(s, 'chat', 6, 6000)) return reply(cb, { error: 'Píšeš príliš rýchlo.' });
    touch(room);
    // hádanie cez chat a ochrana pred prezradením slova
    const hook = room.game && room.game.onChat ? room.game.onChat(s.id, text) : null;
    if (hook) {
      if (!hook.error) {
        checkGameEnd(room);
        broadcastRoom(room);
      }
      return reply(cb, hook);
    }
    pushChat(room, { kind: 'user', from: s.id, name: s.name, avatar: s.avatar, text });
    reply(cb, { ok: true });
  });

  // ťuknutie do obrazovky: hráč premýšľa, ale je tu
  socket.on('active', () => {
    const room = myRoom();
    if (room && rateOk(s, 'active', 10, 60000)) touch(room);
  });

  socket.on('chat:react', (data, cb) => {
    if (!need(cb)) return;
    const room = myRoom();
    const allowed = ['haha', 'fuj', 'wow', 'potlesk', 'facepalm'];
    if (!room || !allowed.includes(data && data.r)) return reply(cb, { error: 'Nie.' });
    if (!rateOk(s, 'react', 6, 5000)) return reply(cb, { error: 'Pomaly.' });
    io.to(['r:' + room.code, 'tv:' + room.code]).emit('chat:react', { from: s.id, r: data.r });
    reply(cb, { ok: true });
  });

  socket.on('disconnect', () => {
    if (padRoom && rooms.has(padRoom)) broadcastRoom(rooms.get(padRoom));
    if (!s || s.socketId !== socket.id) return;
    s.socketId = null;
    s.lastSeen = Date.now();
    const room = myRoom();
    if (room) {
      if (room.game) room.game.onPresenceChange && room.game.onPresenceChange(s.id, false);
      broadcastRoom(room);
      startGrace(s, room);
    }
  });
});

// odpojený hráč: po minúte odovzdá hostiteľa, po GRACE_MS príde o miesto
function startGrace(who, room) {
  setTimeout(() => {
    if (who.socketId || Date.now() - who.lastSeen < HOST_AWAY_MS || rooms.get(room.code) !== room || room.hostId !== who.id) return;
    passHost(room, who.id, true);
    broadcastRoom(room);
  }, HOST_AWAY_MS + 500);
  who.graceTimer = setTimeout(() => {
    who.graceTimer = null;
    if (!who.socketId && who.roomCode) removeFromRoom(who, 'timeout');
  }, GRACE_MS);
}

// ---------------------------------------------------------------- uloženie a obnova stavu
function saveState() {
  try {
    STORE.save({
      sessions: [...sessions.values()].filter((x) => x.roomCode).map(({ token, id, name, avatar, roomCode }) => ({ token, id, name, avatar, roomCode })),
      rooms: [...rooms.values()].map(({ game, pending, ...room }) => {
        if (!game) return { room, game: null };
        const { ctx, ...fields } = game;
        return { room, game: fields };
      }),
    });
  } catch (e) {
    console.error('Stav sa nepodarilo uložiť: ' + e.message);
  }
}

function restoreState() {
  const d = STORE.load();
  if (!d) return;
  const now = Date.now();
  for (const x of d.sessions) {
    const s = { ...x, socketId: null, rate: {}, lastSeen: now };
    sessions.set(s.token, s);
    sessionsById.set(s.id, s);
  }
  for (const { room, game } of d.rooms) {
    if (!GAMES[room.gameId] || !GAMES[room.gameId].create) continue;
    room.game = null;
    room.lastActive = now;
    room.idleWarn = null;
    if (!/^\d{6}$/.test(room.padPin)) room.padPin = newPin();
    rooms.set(room.code, room);
    if (game) {
      room.game = Object.assign(GAMES[room.gameId].create(gameCtx(room)), game);
      room.game.s = room.settings;
      // bežiace odpočty začnú po reštarte odznova
      if (room.game.deadline) room.game.deadline = now + 60000;
    }
    for (const id of room.players.keys()) {
      const s = sessionsById.get(id);
      if (!s) continue;
      if (room.game && room.game.onPresenceChange) room.game.onPresenceChange(id, false);
      startGrace(s, room);
    }
  }
  if (rooms.size) console.log(`Obnovené stoly z posledného behu: ${rooms.size}`);
}

if (STORE.enabled) setInterval(saveState, 3000).unref();

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    console.log('Vypínam server...');
    saveState();
    io.close();
    setTimeout(() => process.exit(0), 300);
  });
}

// Neočakávaná chyba: ulož stoly a nechaj sa spustiť nanovo (Docker aj hosting to spravia samy).
process.on('uncaughtException', (e) => {
  console.error('Neočakávaná chyba:', e);
  if (!STORE.enabled && !SEC.HOSTED) return;
  saveState();
  process.exit(1);
});

// ---------------------------------------------------------------- časovač hier + upratovanie
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    // chyba pri jednom stole nesmie zhodiť ostatné
    try {
      if (room.game && room.game.tick(now)) {
        checkGameEnd(room);
        broadcastRoom(room);
      }
      checkIdle(room, now);
    } catch (e) {
      console.error(`Stôl ${room.code} mal chybu, zatváram ho:`, e);
      closeRoom(room, 'V hre nastala chyba.');
    }
  }
}, 500);

// Minigolf: pohyb loptičiek 30× za sekundu. Posiela sa, len keď sa niečo hýbe.
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (!room.game || !room.game.advance) continue;
    try {
      const r = room.game.advance(now);
      if (!r) continue;
      if (r.p) {
        const to = io.to(['r:' + room.code, 'tv:' + room.code]);
        (r.sure ? to : to.volatile).emit('golf:s', r.p); // medzipolohy sa pri pomalom internete môžu vynechať
      }
      if (r.changed) {
        checkGameEnd(room);
        broadcastRoom(room);
      }
    } catch (e) {
      console.error(`Stôl ${room.code} mal chybu, zatváram ho:`, e);
      closeRoom(room, 'V hre nastala chyba.');
    }
  }
}, 33);

setInterval(() => {
  const now = Date.now();
  for (const [token, s] of sessions) {
    if (!s.socketId && !s.roomCode && now - s.lastSeen > 30 * 60 * 1000) {
      sessions.delete(token);
      sessionsById.delete(s.id);
    }
  }
}, 5 * 60 * 1000);

function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  const p = require('child_process').spawn(cmd, args, { stdio: 'ignore', detached: true });
  p.on('error', () => {});
  p.unref();
}

// Obsadený port: skúsi ďalší v poradí (ak si port nevybral používateľ).
function listen(retries) {
  const onError = (e) => {
    if (e.code === 'EADDRINUSE' && retries > 0) {
      PORT++;
      return listen(retries - 1);
    }
    console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} je obsadený. Hra už možno beží v inom okne.` : e.message);
    process.exit(1);
  };
  server.once('error', onError);
  server.listen(PORT, '0.0.0.0', () => {
    server.removeListener('error', onError);
    const urls = NET.urls(PORT);
    console.log('');
    console.log(`  Stolovka beží na http://localhost:${PORT}`);
    console.log(`  Veľká obrazovka (notebook, TV): http://localhost:${PORT}/tv`);
    if (urls.length) console.log('  Telefóny v tej istej sieti: ' + urls.join('  alebo  '));
    else console.log('  Adresu pre telefóny som nezistil. Si pripojený k sieti? (V Dockeri nastav PUBLIC_URL.)');
    SEC.warn();
    console.log('  Hru vypneš zavretím tohto okna alebo Ctrl+C.');
    console.log('');
    if (process.env.OPEN_BROWSER === '1') openBrowser(`http://localhost:${PORT}/tv`);
  });
}

Promise.all(Object.values(GAMES).map((g) => (g.init ? g.init() : null)))
  .catch((e) => console.warn('Načítanie balíčkov zlyhalo:', e.message))
  .then(() => {
    restoreState();
    listen(process.env.PORT ? 0 : 10);
  });

module.exports = { server };
