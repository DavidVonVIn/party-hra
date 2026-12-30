// cez slabý internet sa niektorý súbor nemusí stiahnuť: stránka sa sama skúsi načítať znova
if (typeof io === 'undefined' || typeof UI === 'undefined' || typeof Avatars === 'undefined') {
  const n = Number(new URLSearchParams(location.search).get('znova')) || 0;
  document.body.insertAdjacentHTML('afterbegin', '<p style="padding:24px;font-weight:800">Slabé spojenie, skúšam to znova…</p>');
  if (n < 5) setTimeout(() => {
    const u = new URL(location.href);
    u.searchParams.set('znova', n + 1);
    location.replace(u);
  }, 1500);
  throw new Error('Nenačítali sa všetky súbory');
}
(() => {
  'use strict';

  // ------------------------------------------------------------ pomocníci
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const { esc, plural, trimDot, cap, blackHTML, blackCard, whiteCard } = UI;
  const LS = {
    get(k, d) {
      try {
        const v = localStorage.getItem('stolovka.' + k);
        return v == null ? d : JSON.parse(v);
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem('stolovka.' + k, JSON.stringify(v));
      } catch (e) { /* súkromný režim */ }
    },
  };
  const ICON = {
    lock: '<svg class="lock" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#10301f" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    soundOn: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    soundOff: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    door: '<svg viewBox="0 0 24 24"><path d="M14 4H6v16h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M11 12h9M17 8.5l3.5 3.5-3.5 3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    link: '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  };
  const REACT_TEXT = { haha: 'Haha!', fuj: 'Fuj!', wow: 'Wow!', potlesk: 'Bravo!', facepalm: 'Ach jaj…' };

  // ------------------------------------------------------------ stav
  const state = {
    token: LS.get('token', null),
    profile: LS.get('profile', null) || { name: '', avatar: Avatars.random() },
    me: null,
    games: [],
    rooms: [],
    room: null,
    screen: null,
    sel: [],
    blankText: {},
    judgeSel: null,
    preview: null,
    dockTab: 'table',
    sideTab: 'chat',
    sideOpen: false,
    unread: 0,
    mute: LS.get('mute', false),
    skew: 0,
    pendingJoin: null,
    phaseKey: '',
    revealed: new Set(),
    totals: {},
    connectedOnce: false,
  };
  const params = new URLSearchParams(location.search);
  const urlCode = (params.get('stol') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
  if (urlCode) state.pendingJoin = urlCode;

  // ------------------------------------------------------------ zvuky
  let actx = null;
  const AC = window.AudioContext || window.webkitAudioContext;
  // minigolf: krátke zvuky podľa sily nárazu
  function golfSound(k, vol) {
    const v = Math.max(0.02, Math.min(1, vol));
    const S = {
      hit: [[190, 0.09, 0, 'triangle', 0.3 * v], [900, 0.03, 0, 'square', 0.05 * v]],
      wall: [[320, 0.05, 0, 'triangle', 0.22 * v]],
      ball: [[1250, 0.05, 0, 'sine', 0.22 * v], [1900, 0.04, 0.01, 'sine', 0.12 * v]],
      bump: [[260, 0.08, 0, 'sine', 0.2 * v], [520, 0.12, 0.05, 'sine', 0.2 * v]],
      boing: [[170, 0.12, 0, 'sine', 0.26 * v], [340, 0.12, 0.05, 'sine', 0.2 * v], [500, 0.1, 0.11, 'sine', 0.12 * v]],
      pipe: [[300, 0.09, 0, 'sine', 0.16 * v], [450, 0.09, 0.07, 'sine', 0.16 * v], [680, 0.12, 0.14, 'sine', 0.16 * v]],
      gun: [[90, 0.3, 0, 'sawtooth', 0.24 * v], [60, 0.35, 0.02, 'square', 0.14 * v]],
      splash: [[420, 0.1, 0, 'sine', 0.18 * v], [240, 0.16, 0.08, 'sine', 0.2 * v], [130, 0.22, 0.18, 'sine', 0.18 * v]],
      hole: [[660, 0.08, 0, 'triangle', 0.16 * v], [880, 0.08, 0.08, 'triangle', 0.16 * v], [1175, 0.2, 0.16, 'triangle', 0.18 * v]],
    }[k];
    if (S) beep(S);
  }
  document.addEventListener('pointerdown', () => {
    try {
      if (!actx && AC) actx = new AC();
      if (actx && actx.state === 'suspended') actx.resume();
    } catch (e) { /* bez zvuku */ }
  });
  function beep(seq) {
    if (state.mute || !actx) return;
    try {
      const t0 = actx.currentTime;
      for (const [f, d, delay = 0, type = 'sine', vol = 0.12] of seq) {
        const o = actx.createOscillator();
        const g = actx.createGain();
        o.type = type;
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0 + delay);
        g.gain.linearRampToValueAtTime(vol, t0 + delay + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + d);
        o.connect(g).connect(actx.destination);
        o.start(t0 + delay);
        o.stop(t0 + delay + d + 0.03);
      }
    } catch (e) { /* bez zvuku */ }
  }
  const SND = {
    card: () => beep([[520, 0.09, 0, 'triangle', 0.09]]),
    flip: () => beep([[330, 0.06, 0, 'square', 0.04], [440, 0.06, 0.05, 'square', 0.03]]),
    turn: () => beep([[660, 0.16], [880, 0.22, 0.14]]),
    win: () => beep([[523, 0.12], [659, 0.12, 0.1], [784, 0.12, 0.2], [1046, 0.35, 0.3]]),
    msg: () => beep([[880, 0.07, 0, 'sine', 0.05]]),
    point: () => beep([[700, 0.1, 0, 'triangle', 0.08], [1050, 0.18, 0.08, 'triangle', 0.08]]),
  };
  function renderSoundBtn() {
    const b = $('#btnSound');
    b.innerHTML = state.mute ? ICON.soundOff : ICON.soundOn;
    b.title = state.mute ? 'Zapnúť zvuk' : 'Vypnúť zvuk';
  }

  // ------------------------------------------------------------ UI drobnosti
  function toast(text, kind) {
    const t = document.createElement('div');
    t.className = 'toast' + (kind ? ' ' + kind : '');
    t.textContent = text;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), 3400);
  }

  // číslo vedľa posuvníka
  document.addEventListener('input', (e) => {
    if (e.target.type === 'range' && e.target.nextElementSibling) e.target.nextElementSibling.value = e.target.value;
  });

  let modalClose = null;
  function openModal(html, onMount, onClose) {
    $('#modalBody').innerHTML = html;
    $('#modal').hidden = false;
    modalClose = onClose || null;
    if (onMount) onMount($('#modalBody'));
    const first = $('#modalBody input:not([type=hidden]):not([type=checkbox]):not([type=range]), #modalBody .btn.primary');
    if (first && window.matchMedia('(pointer:fine)').matches) first.focus();
  }
  function closeModal() {
    $('#modal').hidden = true;
    $('#modalBody').innerHTML = '';
    const cb = modalClose;
    modalClose = null;
    if (cb) cb();
  }
  $('#modalX').addEventListener('click', closeModal);
  $('#modal').addEventListener('click', (e) => {
    if (e.target.id === 'modal') closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#modal').hidden) closeModal();
    else if (e.key === 'Escape' && state.sideOpen) toggleSide(false);
  });

  function confetti() {
    const box = $('#confetti');
    const colors = ['#ffcc33', '#fbf3ea', '#ff6b57', '#4aa8ff', '#3ddc97', '#ff6bb5'];
    let html = '';
    for (let i = 0; i < 90; i++) {
      const left = Math.random() * 100;
      const dur = 2.2 + Math.random() * 2.2;
      const delay = Math.random() * 0.8;
      html += `<i style="left:${left}%;background:${colors[i % colors.length]};animation-duration:${dur}s;animation-delay:${delay}s;transform:rotate(${Math.random() * 180}deg)"></i>`;
    }
    box.innerHTML = html;
    setTimeout(() => (box.innerHTML = ''), 5200);
  }

  // ------------------------------------------------------------ spojenie
  const socket = io({ reconnectionDelayMax: 4000 });
  function call(ev, data) {
    return new Promise((resolve) => {
      let done = false;
      const t = setTimeout(() => {
        if (!done) {
          done = true;
          resolve({ error: 'Server neodpovedá. Skús to znova.' });
        }
      }, 9000);
      socket.emit(ev, data, (r) => {
        if (done) return;
        done = true;
        clearTimeout(t);
        resolve(r || {});
      });
    });
  }

  socket.on('connect', () => {
    state.connectedOnce = true;
    $('#connBanner').hidden = true;
    if (state.profile.name) hello();
    else show('profile');
  });
  socket.on('disconnect', () => {
    if (state.connectedOnce) $('#connBanner').hidden = false;
  });
  socket.on('connect_error', () => {
    if (state.connectedOnce) $('#connBanner').hidden = false;
  });

  async function hello() {
    const p = state.profile;
    const wasInRoom = !!state.room;
    const r = await call('hello', { token: state.token, name: p.name, avatar: p.avatar });
    if (r.error) {
      toast(r.error, 'bad');
      show('profile');
      return;
    }
    state.token = r.token;
    LS.set('token', r.token);
    state.me = { id: r.id, name: r.name, avatar: r.avatar };
    state.games = r.games || [];
    renderMe();
    if (r.room) {
      show('room');
      if (early) onRoomState(early);
      early = null;
      return;
    }
    if (wasInRoom) toast('Boli ste preč príliš dlho, miesto pri stole sa uvoľnilo.', 'bad');
    state.room = null;
    show('lobby');
    renderLobby();
    if (state.pendingJoin) {
      const c = state.pendingJoin;
      state.pendingJoin = null;
      joinFlow(c);
    }
  }

  socket.on('lobby:rooms', (list) => {
    state.rooms = Array.isArray(list) ? list : [];
    if (state.screen === 'lobby') renderRooms();
  });

  socket.on('session:replaced', () => {
    openModal(
      `<h2 id="modalTitle">Hra je otvorená inde</h2><p>Stolovku máš otvorenú v inom okne alebo zariadení. Môžeš hrať len na jednom mieste naraz.</p>
       <div class="modal-actions"><button class="btn primary" id="useHere">Hrať tu</button></div>`,
      (m) => {
        $('#useHere', m).onclick = () => {
          closeModal();
          socket.connect();
        };
      }
    );
  });

  socket.on('room:closed', (d) => {
    state.room = null;
    setUrl(null);
    show('lobby');
    renderLobby();
    openModal(`<h2 id="modalTitle">Stôl sa zavrel</h2><p>${esc(d && d.reason)} Stôl <b>${esc(d && d.name)}</b> aj rozohraná hra sú preč. Môžete si založiť nový.</p><div class="modal-actions"><button class="btn primary" id="okc">Rozumiem</button></div>`, (m) => {
      $('#okc', m).onclick = closeModal;
    });
  });

  // každé ťuknutie dá serveru vedieť, že pri stole niekto je (najviac raz za 10 s)
  let lastPing = 0;
  const ping = () => {
    if (!state.room || !socket.connected || (Date.now() - lastPing < 10000 && !state.room.idle)) return;
    lastPing = Date.now();
    socket.emit('active');
  };
  document.addEventListener('pointerdown', ping);
  document.addEventListener('keydown', ping);
  $('#dock').addEventListener('scroll', ping, true);

  socket.on('room:kicked', (d) => {
    state.room = null;
    setUrl(null);
    show('lobby');
    renderLobby();
    openModal(`<h2 id="modalTitle">Vyhodili ťa od stola</h2><p>Hostiteľ stola <b>${esc(d && d.name)}</b> ťa poslal preč. Nevadí – iné stoly čakajú.</p><div class="modal-actions"><button class="btn primary" id="okk">Rozumiem</button></div>`, (m) => {
      $('#okk', m).onclick = closeModal;
    });
  });

  // ------------------------------------------------------------ obrazovky
  function show(name) {
    if (name !== 'room') document.body.classList.remove('golfing');
    if (state.screen === name && name !== 'room') return;
    if (name !== 'room') GameUI.clear($('#board'));
    state.screen = name;
    $('#scrProfile').hidden = name !== 'profile';
    $('#scrLobby').hidden = name !== 'lobby';
    $('#scrRoom').hidden = name !== 'room';
    $('#meChip').hidden = name === 'profile' || !state.me;
    document.body.classList.toggle('in-room', name === 'room');
    if (name !== 'room') document.body.dataset.phase = name;
    if (name === 'profile') renderProfile();
    if (name !== 'room') {
      UI.idleBar(null);
      toggleSide(false);
      renderTopMid();
    }
    window.scrollTo(0, 0);
  }

  function renderMe() {
    const chip = $('#meChip');
    if (!state.me) return;
    chip.innerHTML = Avatars.svg(state.me.avatar) + `<span>${esc(state.me.name)}</span>`;
  }

  function setUrl(code) {
    try {
      const u = new URL(location.href);
      if (code) u.searchParams.set('stol', code);
      else u.searchParams.delete('stol');
      history.replaceState(null, '', u.pathname + u.search);
    } catch (e) { /* nič */ }
  }

  const inviteLink = (code) => UI.net.link(code);

  // ------------------------------------------------------------ výber avatara
  function avatarPicker(el, initial, onChange) {
    let parts = Avatars.parse(initial);
    const groups = [
      { k: 0, title: 'Farba', labels: Avatars.LABELS.color },
      { k: 1, title: 'Oči', labels: Avatars.LABELS.eyes },
      { k: 2, title: 'Ústa', labels: Avatars.LABELS.mouth },
      { k: 3, title: 'Doplnok', labels: Avatars.LABELS.acc },
    ];
    function render() {
      const scrolls = $$('.av-opts', el).map((x) => x.scrollLeft);
      el.innerHTML = groups
        .map(
          (g) => `<div class="av-group"><h3>${g.title}</h3><div class="av-opts">${g.labels
            .map((label, i) => {
              const p = [...parts];
              p[g.k] = i;
              const on = parts[g.k] === i;
              const inner = g.k === 0 ? `<span style="background:${Avatars.COLORS[i]}"></span>` : Avatars.svg(p.join('-'));
              return `<button type="button" class="av-opt ${g.k === 0 ? 'swatch' : ''} ${on ? 'on' : ''}" data-g="${g.k}" data-i="${i}" title="${esc(label)}" aria-label="${g.title}: ${esc(label)}" aria-pressed="${on}">${inner}</button>`;
            })
            .join('')}</div></div>`
        )
        .join('');
      $$('.av-opts', el).forEach((x, i) => (x.scrollLeft = scrolls[i] || 0));
    }
    el.onclick = (e) => {
      const b = e.target.closest('.av-opt');
      if (!b) return;
      parts[+b.dataset.g] = +b.dataset.i;
      render();
      onChange(parts.join('-'));
    };
    render();
    return {
      set(code) {
        parts = Avatars.parse(code);
        render();
      },
    };
  }

  // ------------------------------------------------------------ profil
  let profilePicker = null;
  function renderProfile() {
    const prev = $('#avPreview');
    let av = state.profile.avatar;
    const paint = () => (prev.innerHTML = Avatars.svg(av));
    paint();
    $('#nameInput').value = state.profile.name || '';
    profilePicker = avatarPicker($('#avGroups'), av, (code) => {
      av = code;
      state.profile.avatar = code;
      paint();
    });
    $('#avRandom').onclick = () => {
      av = Avatars.random();
      state.profile.avatar = av;
      profilePicker.set(av);
      paint();
    };
  }
  $('#profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#nameInput').value.trim();
    if (name.length < 2) {
      toast('Meno musí mať aspoň 2 znaky.', 'bad');
      return;
    }
    state.profile.name = name;
    LS.set('profile', state.profile);
    if (!socket.connected) {
      toast('Pripájam sa k serveru…');
      return;
    }
    await hello();
  });

  $('#meChip').addEventListener('click', () => {
    let av = state.me.avatar;
    openModal(
      `<h2 id="modalTitle">Tvoj profil</h2>
       <div class="av-top"><div class="av-preview" id="mAvPrev"></div>
         <div class="av-top-side"><label class="field">Meno<input id="mName" maxlength="20" value="${esc(state.me.name)}"></label>
         <button type="button" class="btn ghost" id="mRand">Náhodný avatar</button></div></div>
       <div class="av-groups" id="mGroups"></div>
       <div class="modal-actions"><button class="btn ghost" id="mCancel" type="button">Zrušiť</button><button class="btn primary" id="mSave" type="button">Uložiť</button></div>`,
      (m) => {
        const paint = () => ($('#mAvPrev', m).innerHTML = Avatars.svg(av));
        paint();
        const pk = avatarPicker($('#mGroups', m), av, (c) => {
          av = c;
          paint();
        });
        $('#mRand', m).onclick = () => {
          av = Avatars.random();
          pk.set(av);
          paint();
        };
        $('#mCancel', m).onclick = closeModal;
        $('#mSave', m).onclick = async () => {
          const name = $('#mName', m).value.trim();
          const r = await call('profile', { name, avatar: av });
          if (r.error) return toast(r.error, 'bad');
          state.me.name = r.name;
          state.me.avatar = r.avatar;
          state.profile = { name: r.name, avatar: r.avatar };
          LS.set('profile', state.profile);
          renderMe();
          closeModal();
          toast('Profil uložený.', 'good');
        };
      }
    );
  });

  // ------------------------------------------------------------ lobby
  function renderLobby() {
    const g = $('#gamesList');
    g.innerHTML = state.games
      .map((x) => {
        if (x.available) {
          return `<button type="button" class="game-card live" data-game="${esc(x.id)}">
            ${GameUI.art[x.id] ? GameUI.art[x.id]() : '<div class="mini-fan" aria-hidden="true"><div class="card black"><p>Čo ma drží pri živote?</p></div><div class="card white"><p>Rezne v alobale.</p></div></div>'}
            <h3>${esc(x.name)}</h3><p>${esc(x.tagline)}</p>
            <div class="pill-row"><span class="pill">${x.minPlayers}–${x.maxPlayers} hráčov</span><span class="pill">po slovensky</span><span class="pill gold">Založiť stôl</span></div>
          </button>`;
        }
        return `<div class="game-card"><span class="soon">Čoskoro</span><h3>${esc(x.name)}</h3><p>${esc(x.tagline)}</p></div>`;
      })
      .join('');
    renderRooms();
  }
  $('#gamesList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-game]');
    if (b) openCreate(b.dataset.game);
  });

  function renderRooms() {
    const el = $('#roomsList');
    if (!state.rooms.length) {
      el.innerHTML = `<div class="empty"><b>Zatiaľ tu nikto nesedí.</b>Založ prvý stôl a pošli kamarátom odkaz.</div>`;
      return;
    }
    el.innerHTML = state.rooms
      .map((r) => {
        const full = r.players >= r.max;
        const st = r.status === 'waiting' ? 'Čaká sa na hráčov' : r.status === 'playing' ? 'Hrá sa' : 'Po hre';
        return `<div class="room-row">
          ${Avatars.svg(r.hostAvatar)}
          <div><b>${r.locked ? ICON.lock + ' ' : ''}${esc(r.name)}</b>
          <small><span>${esc(r.game)}</span><span>·</span><span>${r.players}/${r.max} hráčov</span><span>·</span><span>${st}</span></small></div>
          <button class="btn ${full ? '' : 'primary'} sm" data-join="${esc(r.code)}" ${full ? 'disabled' : ''}>${full ? 'Plno' : 'Prisadnúť'}</button>
        </div>`;
      })
      .join('');
  }
  $('#roomsList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-join]');
    if (b) joinFlow(b.dataset.join);
  });
  $('#joinCodeForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const c = $('#codeInput').value.toUpperCase().replace(/[^A-Z]/g, '');
    if (c.length !== 5) return toast('Kód stola má 5 písmen.', 'bad');
    joinFlow(c);
  });
  $('#btnCreate').addEventListener('click', () => openCreate('cah'));

  async function joinFlow(code, password) {
    const r = await call('room:join', { code, password });
    if (r.ok) {
      closeModal();
      return;
    }
    if (r.needPassword) askPassword(code, password ? r.error : null);
    else toast(r.error || 'Nepodarilo sa prisadnúť.', 'bad');
  }

  async function askPassword(code, err) {
    const peek = await call('room:peek', { code });
    const name = peek && peek.name ? peek.name : code;
    openModal(
      `<h2 id="modalTitle">${ICON.lock} ${esc(name)}</h2>
       <p>Tento stôl je zamknutý. Heslo ti musí dať hostiteľ.</p>
       <form id="pwForm" class="form-grid">
         <label class="field">Heslo<input id="pwIn" type="password" maxlength="40" autocomplete="off" required></label>
         ${err ? `<p style="color:var(--hot);margin:0">${esc(err)}</p>` : ''}
         <div class="modal-actions"><button class="btn ghost" type="button" id="pwCancel">Zrušiť</button><button class="btn primary" type="submit">Prisadnúť</button></div>
       </form>`,
      (m) => {
        $('#pwCancel', m).onclick = closeModal;
        $('#pwForm', m).onsubmit = (e) => {
          e.preventDefault();
          joinFlow(code, $('#pwIn', m).value);
        };
        setTimeout(() => $('#pwIn', m).focus(), 50);
      }
    );
  }

  // ------------------------------------------------------------ nastavenia stola
  // Málo používané voľby sú schované pod tlačidlom, ktoré ukazuje, koľko ich je zmenených.
  let advOpen = false;
  const advanced = (html) => `<div class="adv"><button type="button" class="adv-btn" id="advBtn" aria-expanded="${advOpen}" aria-controls="advBody">
      <span><b>Rozšírené nastavenia</b><small id="advNote"></small></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <div class="adv-body form-grid" id="advBody" ${advOpen ? '' : 'hidden'}>${html}</div></div>`;
  function setAdvanced(m, open) {
    advOpen = open;
    $('#advBody', m).hidden = !open;
    $('#advBtn', m).setAttribute('aria-expanded', open);
  }
  function wireAdvanced(m, game) {
    const form = $('form', m);
    const same = (a, b) => JSON.stringify(Array.isArray(a) ? [...a].sort() : a) === JSON.stringify(Array.isArray(b) ? [...b].sort() : b);
    const note = () => {
      if (!$('#advNote', m)) return; // okno sa medzitým zavrelo
      const now = readSettings(form, game);
      let n = game.settingsSchema.filter((f) => f.adv && !same(now[f.key], game.defaultSettings[f.key])).length;
      if (form.elements.hidden.checked) n++;
      if (form.elements.customText && form.elements.customText.value.trim()) n++;
      $('#advNote', m).textContent = n ? `Zmenené: ${n}` : 'Netreba meniť, stačí začať hrať.';
      $('#advBtn', m).classList.toggle('changed', n > 0);
    };
    $('#advBtn', m).onclick = () => {
      setAdvanced(m, !advOpen);
      if (advOpen) $('#advBtn', m).scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
    form.addEventListener('input', note);
    form.addEventListener('change', note);
    form.addEventListener('click', () => setTimeout(note)); // tlačidlá Všetky a Žiadne
    note();
  }

  function settingsFields(game, values, extraPacks, adv) {
    return (game.settingsSchema || [])
      .filter((f) => !!f.adv === adv)
      .map((f) => {
        const v = values[f.key];
        if (f.type === 'range') {
          return `<label class="field">${esc(f.label)}<div class="range-row"><input type="range" name="${f.key}" min="${f.min}" max="${f.max}" value="${v}"><output>${v}</output></div></label>`;
        }
        if (f.type === 'select') {
          return `<label class="field">${esc(f.label)}<select name="${f.key}">${f.options.map(([val, lab]) => `<option value="${val}" ${val === v ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select></label>`;
        }
        if (f.type === 'packs') {
          const all = f.options.concat((extraPacks || []).map((p) => ({ ...p, group: 'Nahraté pri stole' })));
          const groups = [...new Set(all.map((p) => p.group))];
          return `<div class="field editions"><div class="pick-head"><span>${esc(f.label)}</span>${allNone('pack')}</div>
            ${groups.map((g) => `<div class="ed-group" role="group" aria-label="${esc(g)}"><div class="ed-head"><b>${esc(g)}</b><button type="button" data-only="${esc(g)}">Len tieto</button></div>
              <div class="cat-grid">${all.filter((p) => p.group === g).map((p) => `<label class="cat ed"><input type="checkbox" name="pack" value="${esc(p.id)}" data-group="${esc(g)}" ${v.includes(p.id) ? 'checked' : ''}><span>${esc(p.name)}<small>${p.black + p.white}</small></span></label>`).join('')}</div></div>`).join('')}
            <p class="deck-sum" aria-live="polite"></p></div>`;
        }
        if (f.type === 'cats') {
          const offN = f.options.filter((c) => !v.includes(c.id)).length;
          return `<details class="custom-box cats-box" ${offN ? 'open' : ''}><summary><b>Vynechať témy</b><span>napr. bez sexu alebo politiky</span></summary><div class="field">${allNone(f.key)}
            <div class="cat-grid">${f.options.map((c) => `<label class="cat"><input type="checkbox" name="${f.key}" value="${esc(c.id)}" data-bit="${c.bit}" ${v.includes(c.id) ? 'checked' : ''}><span>${esc(c.name)}</span></label>`).join('')}</div>
            <small class="cat-hint">Vypnutá téma vyradí každú kartu, ktorá do nej patrí. Hra triedi karty podľa slov a zamerania balíčka. Občas sa niektorá prešmykne.</small></div></details>`;
        }
        if (f.type === 'chips') {
          return `<div class="field"><div class="pick-head"><span>${esc(f.label)}</span></div><div class="cat-grid">${f.options.map((c) => `<label class="cat ed"><input type="checkbox" name="${f.key}" value="${esc(c.id)}" ${v.includes(c.id) ? 'checked' : ''}><span>${esc(c.name)}<small>${c.count}</small></span></label>`).join('')}</div></div>`;
        }
        if (f.type === 'bool') {
          return `<label class="toggle"><input type="checkbox" name="${f.key}" ${v ? 'checked' : ''}><span><b>${esc(f.label)}</b><small>${esc(f.hint || '')}</small></span></label>`;
        }
        return '';
      })
      .join('');
  }
  // ---------- vlastné karty (napr. preklad z internetu, aj z PDF)
  function customBox(current) {
    return `<details class="custom-box">
      <summary><b>Vlastné karty</b><span>nahraj PDF alebo text s kartami</span></summary>
      ${current ? `<p class="hint">Pri stole sú nahraté karty <b>${esc(current.name)}</b>: ${current.black} čiernych, ${current.white} bielych. Nové karty ich nahradia.</p>` : ''}
      <div class="custom-row"><label class="btn primary sm file-btn">Nahrať PDF alebo .txt<input type="file" accept=".pdf,.txt,application/pdf,text/plain" hidden></label><span class="custom-count" aria-live="polite"></span></div>
      <div class="custom-sample"></div>
      <p class="hint">Alebo vlož text: každá karta na samostatný riadok (alebo oddelené prázdnym riadkom). Čierne karty spoznám podľa <b>____</b> a otáznika, prípadne ich daj pod nadpis <b>[čierne]</b> a biele pod <b>[biele]</b>. Značky <b>PICK 2</b> či <b>(vyber 2)</b> rozumiem. Pred založením stola môžeš karty v poli opraviť.</p>
      <textarea name="customText" rows="8" spellcheck="false" placeholder="[čierne]&#10;Čo ma drží pri živote?&#10;Novinka roka: ____.&#10;[biele]&#10;Fernet o desiatej ráno.&#10;Pomstychtivý holub."></textarea>
      <label class="toggle"><input type="checkbox" name="onlyCustom"><span><b>Hrať len s vlastnými kartami</b><small>Balíčky z priečinka cards/ sa vypnú.</small></span></label>
    </details>`;
  }

  let pdfjsPromise = null;
  function loadPdfJs() {
    if (!pdfjsPromise) {
      const base = new URL('vendor/pdfjs/', location.href).href;
      pdfjsPromise = import(base + 'pdf.min.mjs').then((m) => {
        m.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
        return m;
      });
      pdfjsPromise.catch(() => (pdfjsPromise = null));
    }
    return pdfjsPromise;
  }

  // Vytiahne text z PDF: riadky podľa polohy, karty oddelí prázdnym riadkom
  // (skok hore, väčšia medzera, iný stĺpec alebo iná veľkosť písma).
  async function pdfToText(file, progress) {
    const pdfjs = await loadPdfJs();
    const data = new Uint8Array(await file.arrayBuffer());
    const doc = await pdfjs.getDocument({ data, isEvalSupported: false, disableFontFace: true }).promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      progress(n, doc.numPages);
      const page = await doc.getPage(n);
      const tc = await page.getTextContent();
      const out = PdfCards.itemsToText(tc.items);
      pages.push(out);
    }
    return pages.join('\n\n');
  }

  function wireCustomBox(m) {
    const ta = $('textarea[name=customText]', m);
    if (!ta) return;
    const out = $('.custom-count', m);
    const sample = $('.custom-sample', m);
    const show = (deck) => {
      if (!ta.value.trim()) {
        out.textContent = '';
        sample.innerHTML = '';
        return;
      }
      out.textContent = `Rozpoznané: ${deck.black.length} čiernych, ${deck.white.length} bielych` + (deck.skipped ? ` · vynechané: ${deck.skipped}` : '');
      const ex = (arr, n) => arr.slice(0, n).map((x) => esc(typeof x === 'string' ? x : x.text).replace(/_/g, '____'));
      sample.innerHTML = deck.black.length || deck.white.length
        ? `<div class="sample-col"><b>Čierne</b>${ex(deck.black, 3).map((t) => `<span class="mini black">${t}</span>`).join('')}</div><div class="sample-col"><b>Biele</b>${ex(deck.white, 3).map((t) => `<span class="mini white">${t}</span>`).join('')}</div>`
        : '';
    };
    let t = null;
    ta.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(() => show(DeckParser.parseDeck(ta.value)), 250);
    });
    const fi = $('.file-btn input', m);
    fi.addEventListener('change', async () => {
      const f = fi.files && fi.files[0];
      fi.value = '';
      if (!f) return;
      const isPdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
      if (f.size > (isPdf ? 25e6 : 2e6)) return toast('Súbor je príliš veľký.', 'bad');
      try {
        let text;
        if (isPdf) {
          out.textContent = 'Čítam PDF…';
          text = await pdfToText(f, (n, total) => (out.textContent = `Čítam PDF… strana ${n}/${total}`));
        } else text = await f.text();
        const deck = DeckParser.parseDeck(text, { paragraphs: isPdf });
        if (!deck.black.length && !deck.white.length) {
          out.textContent = '';
          return toast(isPdf ? 'V PDF som nenašiel text kariet. Možno je to len obrázok (sken).' : 'V súbore som nenašiel žiadne karty.', 'bad');
        }
        if (!deck.name) deck.name = f.name.replace(/\.(pdf|txt)$/i, '').slice(0, 40);
        ta.value = DeckParser.toText(deck);
        show(deck);
        toast(`Načítané: ${deck.black.length} čiernych, ${deck.white.length} bielych kariet.`, 'good');
      } catch (e) {
        out.textContent = '';
        toast('Súbor sa nepodarilo prečítať.', 'bad');
      }
    });
  }
  function customToast(c) {
    if (c) toast(`Nahraté vlastné karty: ${c.black} čiernych, ${c.white} bielych.`, 'good');
  }

  // koľko kariet zostane po filtri (živý náhľad v okne)
  const allNone = (n) => `<span class="all-none"><button type="button" data-all="${n}">Všetky</button><button type="button" data-none="${n}">Žiadne</button></span>`;
  function wireFilter(m, game, custom) {
    if (!hasPacks(game)) return;
    const form = $('form', m);
    const packs = (game.settingsSchema.find((f) => f.type === 'packs') || { options: [] }).options.concat(custom ? [{ id: 'vlastne', ...custom }] : []);
    const upd = () => {
      const on = $$('input[name=pack]:checked', form).map((x) => x.value);
      const off = $$('input[name=cats]:not(:checked)', form).reduce((a, x) => a | Number(x.dataset.bit), 0);
      let b = 0;
      let w = 0;
      for (const p of packs) if (on.includes(p.id)) for (const [mask, pb, pw] of p.masks || []) if (!(mask & off)) { b += pb; w += pw; }
      const el = $('.deck-sum', form);
      el.textContent = `V hre bude ${b} čiernych a ${w} bielych kariet.` + (!b || w < 50 ? ' To je málo, zapni niečo ďalšie.' : '');
      el.classList.toggle('few', !b || w < 50);
    };
    form.addEventListener('change', upd);
    form.addEventListener('click', (e) => {
      const only = e.target.closest('[data-only]');
      if (only) {
        $$('input[name=pack]', form).forEach((x) => (x.checked = x.dataset.group === only.dataset.only));
        return upd();
      }
      const b = e.target.closest('[data-all],[data-none]');
      if (!b) return;
      $$(`input[name=${b.dataset.all || b.dataset.none}]`, form).forEach((x) => (x.checked = !!b.dataset.all));
      upd();
    });
    upd();
  }

  const hasPacks = (game) => (game.settingsSchema || []).some((f) => f.type === 'packs');
  // spoločná kontrola formulára; vráti text chyby
  function badForm(f, game) {
    if (hasPacks(game)) {
      if (!$('input[name=pack]:checked', f) && !f.elements.customText.value.trim()) return 'Vyber aspoň jeden balíček.';
      if (!$('input[name=cats]:checked', f)) {
        setAdvanced(f, true); // chyba je v schovanej časti
        return 'Zapni aspoň jednu tému.';
      }
    }
    const c = (game.settingsSchema || []).find((x) => x.type === 'chips');
    return c && !$(`input[name=${c.key}]:checked`, f) ? 'Zapni aspoň jednu tému slov.' : '';
  }
  const gameTabs = (cur) => `<div class="game-tabs" role="group" aria-label="Hra">${state.games.filter((g) => g.available).map((g) => `<button type="button" data-g="${esc(g.id)}" class="${g.id === cur ? 'on' : ''}" aria-pressed="${g.id === cur}">${esc(g.name)}</button>`).join('')}</div>`;

  function readSettings(form, game) {
    const out = {};
    for (const f of game.settingsSchema || []) {
      if (f.type === 'range') out[f.key] = Number(form.elements[f.key].value);
      else if (f.type === 'select') out[f.key] = (f.options.find((o) => String(o[0]) === form.elements[f.key].value) || [])[0];
      else if (f.type === 'chips') out[f.key] = $$(`input[name=${f.key}]:checked`, form).map((x) => x.value);
      else if (f.type === 'bool') out[f.key] = form.elements[f.key].checked;
      else if (f.type === 'cats') out[f.key] = $$(`input[name=${f.key}]:checked`, form).map((x) => x.value);
      else if (f.type === 'packs') out[f.key] = $$('input[name=pack]:checked', form).map((x) => x.value);
    }
    return out;
  }

  function openCreate(gameId, keep) {
    const game = state.games.find((g) => g.id === gameId && g.available) || state.games.find((g) => g.available);
    if (!game) return;
    openModal(
      `<h2 id="modalTitle">Nový stôl</h2>${gameTabs(game.id)}
       <form id="createForm" class="form-grid">
         <div class="row2">
           <label class="field">Názov stola<input name="name" maxlength="32" placeholder="Stôl hráča ${esc(state.me.name)}"></label>
           <label class="field">Heslo (nepovinné)<input name="password" type="text" maxlength="40" placeholder="bez hesla = ktokoľvek" autocomplete="off"></label>
         </div>
         ${settingsFields(game, game.defaultSettings, null, false)}
         ${advanced(`<label class="toggle"><input type="checkbox" name="hidden"><span><b>Skrytý stôl</b><small>Nezobrazí sa v zozname. Pripojí sa len ten, kto má odkaz alebo kód.</small></span></label>
         ${settingsFields(game, game.defaultSettings, null, true)}
         ${hasPacks(game) ? customBox(null) : ''}`)}
         <div class="modal-actions"><button class="btn ghost" type="button" id="cCancel">Zrušiť</button><button class="btn primary" type="submit">Založiť stôl</button></div>
       </form>`,
      (m) => {
        $('#cCancel', m).onclick = closeModal;
        const ff = $('#createForm', m).elements;
        if (keep) for (const k of ['name', 'password', 'hidden']) ff[k][k === 'hidden' ? 'checked' : 'value'] = keep[k];
        $$('.game-tabs button', m).forEach((b) => (b.onclick = () => openCreate(b.dataset.g, { name: ff.name.value, password: ff.password.value, hidden: ff.hidden.checked })));
        wireCustomBox(m);
        wireFilter(m, game, null);
        wireAdvanced(m, game);
        $('#createForm', m).onsubmit = async (e) => {
          e.preventDefault();
          const f = e.target;
          const bad = badForm(f, game);
          if (bad) return toast(bad, 'bad');
          const r = await call('room:create', {
            gameId: game.id,
            name: f.elements.name.value,
            password: f.elements.password.value,
            hidden: f.elements.hidden.checked,
            settings: readSettings(f, game),
            customText: f.elements.customText ? f.elements.customText.value : '',
            onlyCustom: !!f.elements.onlyCustom && f.elements.onlyCustom.checked,
          });
          if (r.error) return toast(r.error, 'bad');
          const hadPw = !!f.elements.password.value.trim();
          closeModal();
          customToast(r.custom);
          if (hadPw) toast('Stôl je zamknutý. Heslo pošli kamarátom zvlášť.', 'good');
        };
      }
    );
  }

  function openRoomSettings() {
    const room = state.room;
    const game = state.games.find((g) => g.id === room.gameId);
    if (!game) return;
    openModal(
      `<h2 id="modalTitle">Nastavenia stola</h2>
       <form id="setForm" class="form-grid">
         <label class="field">Názov stola<input name="name" maxlength="32" value="${esc(room.name)}"></label>
         <label class="toggle"><input type="checkbox" name="locked" ${room.locked ? 'checked' : ''}><span><b>Zamknúť heslom</b><small>${room.locked ? 'Stôl je zamknutý. Nové heslo zmeníš nižšie, prázdne pole = heslo ostáva.' : 'Kto chce prisadnúť, musí zadať heslo.'}</small></span></label>
         <label class="field">Nové heslo<input name="password" maxlength="40" autocomplete="off" placeholder="${room.locked ? 'nechaj prázdne, ak nemeníš' : 'zadaj heslo'}"></label>
         ${settingsFields(game, room.settings, room.custom ? [{ id: 'vlastne', name: room.custom.name, desc: 'Nahraté pri tomto stole.', black: room.custom.black, white: room.custom.white }] : [], false)}
         ${advanced(`<label class="toggle"><input type="checkbox" name="hidden" ${room.hidden ? 'checked' : ''}><span><b>Skrytý stôl</b><small>Nezobrazí sa v zozname otvorených stolov.</small></span></label>
         ${settingsFields(game, room.settings, null, true)}
         ${hasPacks(game) ? customBox(room.custom) : ''}`)}
         <div class="modal-actions"><button class="btn ghost" type="button" id="sCancel">Zrušiť</button><button class="btn primary" type="submit">Uložiť</button></div>
       </form>`,
      (m) => {
        $('#sCancel', m).onclick = closeModal;
        wireCustomBox(m);
        wireFilter(m, game, room.custom);
        wireAdvanced(m, game);
        $('#setForm', m).onsubmit = async (e) => {
          e.preventDefault();
          const f = e.target;
          const bad = badForm(f, game);
          if (bad) return toast(bad, 'bad');
          const payload = { name: f.elements.name.value, hidden: f.elements.hidden.checked, settings: readSettings(f, game) };
          const ct = f.elements.customText ? f.elements.customText.value : '';
          if (ct.trim()) {
            payload.customText = ct;
            payload.onlyCustom = f.elements.onlyCustom.checked;
          }
          const pw = f.elements.password.value.trim();
          if (!f.elements.locked.checked) payload.password = '';
          else if (pw) payload.password = pw;
          else if (!room.locked) return toast('Zadaj heslo, alebo vypni zamknutie.', 'bad');
          const r = await call('room:settings', payload);
          if (r.error) return toast(r.error, 'bad');
          closeModal();
          if (r.custom) customToast(r.custom);
          else toast('Nastavenia uložené.', 'good');
        };
      }
    );
  }

  function openTablet() {
    const room = state.room;
    const base = UI.net.bases[0] || location.origin;
    const url = `${base.replace(/\/$/, '')}/tablet#${room.code}-${room.padPin}`;
    openModal(
      `<h2 id="modalTitle">Pripojiť tablet</h2><p>Naskenuj iPadom. Bude slúžiť na kreslenie a budete si ho podávať, hráč naň netreba.</p>
       <div class="qr-box">${UI.qrSvg(url)}</div>
       <p>Alebo na ňom otvor <b>${esc(base.replace(/^https?:\/\//, '').replace(/\/$/, ''))}/tablet</b> a zadaj kód stola <b>${esc(room.code)}</b> a PIN:</p><p class="pin">${esc(room.padPin)}</p>
       <p style="color:var(--muted)">PIN nikomu neukazuj, na tablete vidno tajné slovo.</p>
       <div class="modal-actions"><button class="btn primary" id="tOk" type="button">Hotovo</button></div>`,
      (m) => ($('#tOk', m).onclick = closeModal)
    );
  }
  function openGamePick() {
    openModal(`<h2 id="modalTitle">Čo si zahráte?</h2><p>Všetci ostanú sedieť pri stole, zmení sa len hra.</p>${gameTabs(state.room.gameId)}`, (m) => {
      $$('.game-tabs button', m).forEach((b) => (b.onclick = async () => {
        const r = await call('room:game', { gameId: b.dataset.g });
        if (r.error) return toast(r.error, 'bad');
        closeModal();
      }));
    });
  }

  function openShare() {
    const room = state.room;
    const link = inviteLink(room.code);
    openModal(
      `<h2 id="modalTitle">Pozvi kamarátov</h2>
       <div class="qr-box">${UI.qrSvg(link)}</div>
       <p>Nech naskenujú QR kód (musia byť na tej istej Wi-Fi), alebo im pošli odkaz či kód stola <b style="letter-spacing:.15em;color:var(--hot)">${esc(room.code)}</b>.</p>
       <div class="share-box"><input id="shLink" readonly value="${esc(link)}"><button class="btn primary" id="shCopy" type="button">Kopírovať</button></div>
       <a class="btn ghost" href="/tv?stol=${esc(room.code)}" target="_blank" rel="noopener">Otvoriť veľkú obrazovku (TV)</a>
       ${navigator.share ? '<button class="btn" id="shShare" type="button">Zdieľať…</button>' : ''}
       ${room.locked ? '<p style="margin-top:14px;color:var(--muted)">Stôl je zamknutý heslom – heslo im povedz zvlášť.</p>' : ''}`,
      (m) => {
        $('#shCopy', m).onclick = async () => {
          try {
            await navigator.clipboard.writeText(link);
            toast('Odkaz skopírovaný.', 'good');
          } catch (e) {
            const i = $('#shLink', m);
            i.select();
            // cez http v domácej sieti moderná schránka nefunguje, skúsime staršiu
            let ok = false;
            try { ok = document.execCommand('copy'); } catch (e2) { /* nič */ }
            toast(ok ? 'Odkaz skopírovaný.' : 'Označil som odkaz – skopíruj ho ručne.', ok ? 'good' : '');
          }
        };
        const sh = $('#shShare', m);
        if (sh) sh.onclick = () => navigator.share({ title: 'Stolovka', text: `Prisadni k stolu „${room.name}“`, url: link }).catch(() => {});
      }
    );
  }

  const TABLE_RULES = `<h3>Stoly</h3><p>Opustený stôl sa zavrie sám po dvoch kolách, v ktorých sa nikto neozval, v hre bez časového limitu po dvoch minútach. Predtým vás upozorní. Ak ti vypadne internet alebo zhasne displej, miesto aj body ti držíme 10 minút.</p>`;
  const RULES = {
    golf: `<ol><li>Všetci hráte <b>naraz</b> na tej istej jamke, každý so svojou loptičkou.</li><li><b>Telefón:</b> chyť loptičku, potiahni ju dozadu ako prak a pusti.</li><li><b>Počítač:</b> klikni do ihriska a myšou sa obzeraj. Podrž ľavé tlačidlo, potiahni k sebe a pusti. Letí tam, kam sa pozeráš.</li><li>Dlhší ťah = silnejší úder. Keď sa vrátiš na začiatok, úder sa zruší.</li><li>Odpáliť môžeš, keď loptička stojí. Do súperov sa dá trafiť a odpáliť ich.</li></ol>
       <h3>Body</h3><ul><li>Počítajú sa údery, <b>vyhráva najmenej</b>.</li><li>Kto spadne z dráhy, vráti sa, odkiaľ letel. V rozšírených nastaveniach sa za to dá pridať trestný úder.</li><li>Kto minie všetky údery, má zapísaný limit a jeden navyše. Komu dôjde čas, dostane aspoň par + 3. Na dlhých jamkách sa limit sám zvýši.</li><li><b>Puding a trampolíny</b> ťa vyhodia do vzduchu, dá sa nimi preskočiť medzera.</li></ul>
       <h3>Kamera</h3><ul><li>Keď dohráš, automaticky sleduješ ostatných. <b>Ťuknutím alebo kliknutím</b> prepneš na ďalšieho, alebo ťukni na hráča hore.</li><li><b>Telefón:</b> ťahom vedľa loptičky otáčaš, dvoma prstami približuješ, tlačidlo s mapou ukáže celú jamku, tlačidlo s kamerou zapne voľný pohyb.</li><li><b>Počítač:</b> koliesko približuje, <b>M</b> ukáže mapu, <b>F</b> zapne voľnú kameru (W A S D, Q a E), <b>+</b> a <b>−</b> menia citlivosť myši, <b>Esc</b> uvoľní myš, pravé tlačidlo zruší úder. Dá sa hrať aj klávesnicou: šípky otáčajú, medzerník drž, kým nemáš správnu silu, a pusti.</li></ul>
       <h3>Nastavenia</h3><ul><li>Mapa (alebo mix zo všetkých), počet jamiek, limit úderov, čas a sila triafania.</li><li>V rozšírených: trest za vypadnutie, zameriavač a mesačná gravitácia.</li></ul>`,
    hangman: `<ol><li>Hráč na rade napíše <b>tajné slovo</b> a prípadne nápovedu.</li>
       <li>Ostatní hádajú písmená: ťuknutím na klávesnicu, jedným písmenom v chate, alebo nahlas (podľa nastavenia).</li>
       <li>Za každú chybu, aj za zlé celé slovo, pribudne <b>časť šibenice alebo postavičky</b>. Keď je obesenec hotový alebo praskne posledný balón, vyhráva autor.</li></ol>
       <h3>Body</h3><ul><li>Za každé odkryté políčko <b>1 bod</b>, za dokončenie slova <b>5 bodov</b>.</li><li>Autor má <b>5 bodov</b>, ak slovo nikto neuhádne, inak bod za každé dve chyby.</li></ul>
       <h3>Nastavenia</h3><ul><li><b>Použité písmená</b> sa dajú skryť. Potom si ich musíte pamätať, opakovaná chyba sa ráta znova.</li><li><b>Naživo</b>: hádate nahlas a písmená ťuká autor slova.</li><li><b>Čo sa kreslí</b>: šibenica s obesencom alebo autor slova na balónoch.</li><li><b>Hádať po jednom</b>: po chybe ide ďalší hráč.</li></ul>`,
    draw: `<ol><li>Maliar si vyberie jedno z <b>troch slov</b>, alebo napíše vlastné.</li><li>Kreslí na svojom telefóne alebo na <b>spoločnom tablete</b>. Ostatní vidia kresbu naživo v telefóne aj na televízore.</li>
       <li>Tipy píšete do políčka alebo chatu, diakritika nevadí. Tesný tip ukáže „Blízko!“ len tebe.</li></ol>
       <h3>Body</h3><ul><li>Prvý má <b>5 bodov</b>, ďalší 4, 3 a potom 2. Maliar má 2 body za každého, kto uhádol, najviac 8.</li><li>Naživo: kto uhádol, má 5 bodov, maliar 3.</li></ul>
       <h3>Jeden iPad pre všetkých</h3><p>Hostiteľ otvorí <b>Pripojiť tablet</b> a iPadom naskenuje QR kód. Tablet nie je hráč: pred každým kolom ukáže, komu ho podať. Kto kreslí, sa buď strieda, alebo ho vyberá hostiteľ.</p>`,
  };
  function openRules(id) {
    const cur = typeof id === 'string' ? id : state.room ? state.room.gameId : 'cah';
    const wireTabs = (m) => $$('.game-tabs button', m).forEach((b) => (b.onclick = () => openRules(b.dataset.g)));
    if (RULES[cur]) {
      return openModal(`<div class="rules"><h2 id="modalTitle">Pravidlá</h2>${gameTabs(cur)}${RULES[cur]}${TABLE_RULES}<div class="modal-actions"><button class="btn primary" id="rOk" type="button">Jasné</button></div></div>`, (m) => {
        wireTabs(m);
        $('#rOk', m).onclick = closeModal;
      });
    }
    openModal(
      `<div class="rules"><h2 id="modalTitle">Pravidlá</h2>${gameTabs(cur)}
       <ol>
         <li>Každý hráč má v ruke <b>10 bielych kariet</b>.</li>
         <li>V každom kole je jeden hráč <b>sudca</b>. Na stôl sa vyloží <b>čierna karta</b> – otázka alebo veta s prázdnym miestom.</li>
         <li>Ostatní vyberú bielu kartu, ktorá ju doplní čo najvtipnejšie. Ak čierna karta žiada <b>2 karty</b>, vyber ich v poradí, v akom sa dosadia.</li>
         <li>Zahrané karty sa zamiešajú a ležia na stole lícom nadol – nikto nevie, kto čo zahral. Sudca ich otáča, číta a vyberie víťaza.</li>
         <li>Autor víťaznej karty získa <b>bod</b>. Všetci si doberú do 10 kariet a sudcom sa stáva ďalší hráč.</li>
         <li>Vyhráva, kto prvý dosiahne nastavený počet bodov.</li>
       </ol>
       <h3>Domáce pravidlá (zapína hostiteľ)</h3>
       <ul>
         <li><b>Náhodný Ferko</b> – bot, ktorý hrá náhodné karty. Ak vyhrá hru, všetci idete domov s hanbou.</li>
         <li><b>Nová ruka</b> – za 1 bod si môžeš vymeniť celú ruku.</li>
         <li><b>Prázdne karty</b> – v balíku sú karty, na ktoré napíšeš vlastnú odpoveď.</li>
         <li><b>Čas na ťah</b> – kto nestihne zahrať, v kole nehrá. Ak sudca nestihne vybrať, kolo prepadá.</li>
       </ul>
       <h3>Stoly</h3>
       <p>Opustený stôl sa zavrie sám: s časovým limitom po dvoch kolách, v ktorých sa nikto neozval, bez limitu po dvoch minútach. Predtým vás upozorní. </p><p>Hostiteľ môže stôl zamknúť heslom, skryť ho zo zoznamu, meniť pravidlá, vyhodiť hráča alebo odovzdať úlohu hostiteľa. Ak ti vypadne internet, alebo zhasne displej, miesto pri stole ti držíme 10 minút. Hráč, ktorý prisadne počas hry, dostane karty a hrá od ďalšieho kola.</p>
       <p style="color:var(--muted);font-size:13px">Inšpirované hrou Cards Against Humanity (licencia CC BY-NC-SA). Hra neobsahuje žiadne karty, nahraté balíčky patria ich autorom. Obsah je pre dospelých.</p>
       <div class="modal-actions"><button class="btn primary" id="rOk" type="button">Jasné</button></div></div>`,
      (m) => {
        wireTabs(m);
        $('#rOk', m).onclick = closeModal;
      }
    );
  }
  $('#btnRules').addEventListener('click', openRules);
  $('#btnSound').addEventListener('click', () => {
    state.mute = !state.mute;
    LS.set('mute', state.mute);
    renderSoundBtn();
    if (!state.mute) SND.card();
  });

  // ------------------------------------------------------------ stôl: dáta
  function pinfo(id) {
    const room = state.room;
    const p = room && room.players.find((x) => x.id === id);
    if (p) return p;
    const g = room && room.game;
    if (g && g.bot && g.bot.id === id) return { id, name: g.bot.name, avatar: g.bot.avatar, online: true, bot: true };
    return { id, name: 'Niekto', avatar: '11-0-0-0', online: false };
  }
  const isHost = () => state.room && state.me && state.room.hostId === state.me.id;

  function timerHTML(deadline) {
    if (!deadline) return '';
    if (!state.totals[deadline]) state.totals[deadline] = Math.max(1000, deadline - (Date.now() + state.skew));
    return `<div class="timer" data-deadline="${deadline}"><span></span></div>`;
  }
  setInterval(() => {
    for (const el of $$('.timer[data-deadline]')) {
      const d = Number(el.dataset.deadline);
      const left = Math.max(0, d - (Date.now() + state.skew));
      const total = state.totals[d] || left || 1;
      el.style.setProperty('--p', Math.min(1, left / total).toFixed(3));
      el.classList.toggle('low', left < 10000);
      el.firstChild.textContent = Math.ceil(left / 1000);
    }
  }, 250);

  // ------------------------------------------------------------ stôl: udalosti
  // stav stola môže prísť skôr než potvrdenie prihlásenia; vtedy počká
  let early = null;
  socket.on('room:state', (v) => {
    if (!state.me) return (early = v);
    onRoomState(v);
  });
  function onRoomState(v) {
    const prev = state.room;
    state.room = v;
    state.skew = v.serverNow - Date.now();
    if (!prev || prev.code !== v.code) {
      state.phaseKey = '';
      state.revealed = new Set();
      setUrl(v.code);
      state.unread = 0;
      renderBadge();
    }
    UI.idleBar(v);
    if (state.screen !== 'room') show('room');
    onGameChange(prev && prev.code === v.code ? prev.game : null, v.game);
    renderRoom();
  }

  function onGameChange(pg, g) {
    if (!g) {
      state.phaseKey = '';
      return;
    }
    const meId = state.me && state.me.id;
    const key = g.round + ':' + g.phase;
    if (key === state.phaseKey) {
      if (g.kind) {
        if (pg && g.kind === 'hang') {
          if (g.errors > pg.errors) SND.flip();
          else if (g.hits.length > pg.hits.length) SND.card();
          if (g.turnId === meId && pg.turnId !== meId) SND.turn();
        } else if (pg && g.guesses && g.guesses.filter((x) => x.ok).length > pg.guesses.filter((x) => x.ok).length) SND.point();
        return;
      }
      // drobné zmeny počas fázy
      const hand = new Set(g.hand.map((c) => c.id));
      state.sel = state.sel.filter((id) => hand.has(id));
      if (pg && g.phase === 'playing' && g.submitted > pg.submitted) SND.card();
      if (pg && g.phase === 'judging') {
        const before = pg.table.filter((t) => t.revealed).length;
        const now = g.table.filter((t) => t.revealed).length;
        if (now > before) SND.flip();
      }
      return;
    }
    const prevRound = state.phaseKey.split(':')[0];
    state.phaseKey = key;
    if (String(g.round) !== prevRound) {
      state.sel = [];
      state.blankText = {};
      state.judgeSel = null;
      state.preview = null;
      state.revealed = new Set();
      state.dockTab = 'table';
    }
    if ((g.phase === 'playing' || g.phase === 'word' || g.phase === 'pick') && g.czarId === meId) {
      SND.turn();
    }
    if (g.phase === 'judging') {
      state.dockTab = 'table';
      state.judgeSel = null;
      if (g.czarId === meId) {
        SND.turn();
      }
    }
    if (g.phase === 'result' && g.result && !g.result.voided) {
      state.dockTab = 'table';
      if (g.result.winnerId === meId) {
        SND.win();
      } else SND.point();
    }
    if (g.phase === 'over') {
      confetti();
      SND.win();
    }
  }

  // ------------------------------------------------------------ stôl: vykreslenie
  function renderTopMid() {
    const el = $('#topMid');
    if (state.screen !== 'room' || !state.room) {
      el.innerHTML = '';
      return;
    }
    const r = state.room;
    el.innerHTML = `<span class="room-title">${r.locked ? ICON.lock.replace('class="lock"', 'class="lock" style="width:15px;height:15px;display:inline-block;vertical-align:-2px;margin-right:4px"') : ''}${esc(r.name)}</span>
      <button class="code-chip" id="codeChip" type="button" title="Pozvať kamarátov">${ICON.link}${esc(r.code)}</button>
      <button class="icon-btn" id="btnLeave" type="button" title="Odísť od stola" aria-label="Odísť od stola">${ICON.door}<span>Odísť</span></button>`;
    $('#codeChip').onclick = openShare;
    $('#btnLeave').onclick = confirmLeave;
  }

  function confirmLeave() {
    const playing = state.room && state.room.status === 'playing';
    openModal(
      `<h2 id="modalTitle">Odísť od stola?</h2><p>${playing ? 'Hra beží – tvoje body prepadnú.' : 'Kedykoľvek sa môžeš vrátiť, ak stôl ešte bude existovať.'}</p>
       <div class="modal-actions"><button class="btn ghost" id="lNo" type="button">Zostať</button><button class="btn danger" id="lYes" type="button">Odísť</button></div>`,
      (m) => {
        $('#lNo', m).onclick = closeModal;
        $('#lYes', m).onclick = async () => {
          closeModal();
          await call('room:leave');
          state.room = null;
          setUrl(null);
          show('lobby');
          renderLobby();
        };
      }
    );
  }

  function renderRoom() {
    if (!state.room) return;
    renderTopMid();
    const g = state.room.game;
    $('#scrRoom').classList.toggle('playing', !!g);
    document.body.dataset.phase = g ? g.tone || g.phase : 'waiting';
    const flat = !!(g && g.kind && g.phase !== 'over');
    $('#scrRoom').classList.toggle('flat', flat);
    $('#scrRoom').classList.toggle('golfing', flat && g.kind === 'golf');
    document.body.classList.toggle('golfing', flat && g.kind === 'golf');
    renderSeats();
    if (flat) GameUI.render($('#board'), { g, me: state.me.id, host: isHost(), who: pinfo, act: gameAction, timer: timerHTML, say: toast, snd: golfSound, stop: confirmStop, sock: socket, screen: 'player', pads: state.room.pads });
    else {
      if ($('#board')._key) GameUI.clear($('#board'));
      renderCenter();
      renderDock();
    }
    renderPlayersTab();
    renderHistoryTab();
  }

  function seatList() {
    const room = state.room;
    const g = room.game;
    let ids = g ? g.players.map((p) => p.id) : room.players.map((p) => p.id);
    // hráči pri stole, ktorí ešte nie sú v hre (prišli po konci)
    if (g) for (const p of room.players) if (!ids.includes(p.id)) ids.push(p.id);
    const meIdx = ids.indexOf(state.me.id);
    if (meIdx > 0) ids = ids.slice(meIdx).concat(ids.slice(0, meIdx));
    return ids;
  }

  function renderSeats() {
    const room = state.room;
    const g = room.game;
    const ids = seatList();
    const n = ids.length;
    const narrow = $('#stage').clientWidth < 700;
    const rx = narrow ? 42 : 45;
    const ry = narrow ? 41 : 35;
    const hasMe = ids[0] === state.me.id;
    const winnerId = g && (g.phase === 'result' || g.phase === 'over') && g.result && !g.result.voided ? g.result.winnerId : null;
    // pri plnom stole: menšie miesta a rovnaké rozostupy po obvode, nie po uhle
    $('#seats').classList.toggle('crowd', n > 12);
    const W = $('#stage').clientWidth || 1;
    const Hh = $('#stage').clientHeight || 1;
    const arc = [0];
    for (let k = 1; k <= 360; k++) {
      const t = (Math.PI / 180) * k;
      arc.push(arc[k - 1] + Math.hypot(rx * W * Math.sin(t), ry * Hh * Math.cos(t)) * 0.0001745);
    }
    const even = (i) => {
      const want = (arc[90] + (i / n) * arc[360]) % arc[360];
      return (arc.findIndex((v) => v >= want) * Math.PI) / 180;
    };
    $('#seats').innerHTML = ids
      .map((id, i) => {
        const a = n > 12 ? even(i) : (Math.PI / 2) + (i * 2 * Math.PI) / Math.max(n, 1) + (hasMe ? 0 : Math.PI / Math.max(n, 1));
        const x = 50 + rx * Math.cos(a);
        const y = 50 + ry * Math.sin(a);
        const p = pinfo(id);
        const gp = g && g.players.find((q) => q.id === id);
        const czar = g && g.czarId === id && g.phase !== 'over';
        let tag = '';
        const turn = g && g.turnId === id && g.phase === 'guess';
        if (czar) tag = `<span class="tag czar">${esc(g.leaderTag || 'SUDCA')}</span>`;
        else if (turn) tag = '<span class="tag">HÁDA</span>';
        else if (!p.online && !p.bot) tag = '<span class="tag off">OFFLINE</span>';
        else if (room.hostId === id) tag = '<span class="tag host">HOSTITEĽ</span>';
        let st = '';
        if (g && (g.tone || g.phase) === 'playing' && gp && !czar) {
          if (gp.played) st = `<span class="st done" title="Zahral(a)">${ICON.check}</span>`;
          else if (gp.required) st = '<span class="st think" title="Vyberá"><i></i><i></i><i></i></span>';
        }
        const cls = ['seat', turn ? 'turn' : '', id === state.me.id ? 'me' : '', czar ? 'czar' : '', !p.online && !p.bot ? 'off' : '', winnerId === id ? 'win' : ''].join(' ');
        return `<div class="${cls}" data-id="${esc(id)}" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%">
          <div class="ava">${Avatars.svg(p.avatar)}${tag}${gp ? `<span class="score" title="Body">${gp.score}</span>` : ''}${st}</div>
          <span class="nm">${esc(id === state.me.id ? 'Ty' : p.name)}</span></div>`;
      })
      .join('');
  }

  function renderCenter() {
    const room = state.room;
    const g = room.game;
    const el = $('#center');
    if (!g) {
      const isCah = room.gameId === 'cah';
      const gameDef = state.games.find((x) => x.id === room.gameId);
      const need = !isCah ? gameDef.minPlayers : room.settings.rando ? 2 : 3;
      const n = room.players.length;
      const timeOpt = gameDef && gameDef.settingsSchema ? (gameDef.settingsSchema.find((f) => f.key === 'roundTime') || { options: [] }).options.find((o) => o[0] === room.settings.roundTime) : null;
      const opt = (k) => ((gameDef.settingsSchema.find((f) => f.key === k) || { options: [] }).options.find((o) => o[0] === room.settings[k]) || [])[1];
      const s = room.settings;
      const chips = !isCah ? [
        ...(room.gameId === 'golf' ? [opt('map'), `${s.holes} ${plural(s.holes, 'jamka', 'jamky', 'jamiek')}`, s.limit ? `Najviac ${s.limit} úderov` : 'Bez limitu úderov', { on: 'Loptičky sa zrážajú', hard: 'Silné zrážky', off: 'Bez zrážok' }[s.hit], s.holeTime ? `${opt('holeTime')} na jamku` : '', s.moon ? 'Mesačná gravitácia' : ''] : []),
        room.gameId === 'golf' ? '' : s.mode === 'live' ? 'Hádate nahlas' : 'Hádate v telefóne',
        room.gameId === 'golf' ? '' : s.picker === 'host' ? 'Hráča na rade vyberá hostiteľ' : 'Všetci sa striedajú',
        room.gameId === 'golf' ? '' : room.gameId === 'hangman' ? `Vydržíte ${s.lives} chýb` : opt('drawTime'),
        room.gameId === 'hangman' ? (s.showUsed ? 'Použité písmená vidno' : 'Použité písmená skryté') : '',
        s.turns && s.mode === 'app' ? 'Hádate po jednom' : '',
        room.gameId === 'draw' && room.pads ? 'Tablet pripojený' : '',
      ].filter(Boolean) : [
        `Do ${room.settings.scoreLimit} bodov`,
        timeOpt ? timeOpt[1] : 'Bez limitu',
        ...(() => {
          const opts = ((gameDef && gameDef.settingsSchema.find((f) => f.type === 'packs')) || { options: [] }).options;
          const names = opts.filter((p) => room.settings.packs.includes(p.id)).map((p) => p.name);
          return names.length <= 4 ? names : names.length === opts.length ? ['Všetky edície'] : [`Edície: ${names.length} z ${opts.length}`];
        })(),
        room.settings.packs.includes('vlastne') && room.custom ? `Vlastné karty (${room.custom.black + room.custom.white})` : '',
        gameDef && (() => {
          const all = (gameDef.settingsSchema.find((f) => f.type === 'cats') || { options: [] }).options;
          const off = all.filter((c) => !room.settings.cats.includes(c.id));
          return !off.length ? '' : off.length <= 2 ? 'Bez: ' + off.map((c) => c.name).join(', ') : `Témy: ${all.length - off.length} z ${all.length}`;
        })(),
        room.settings.rando ? 'Ferko hrá' : '',
        room.settings.blanks ? 'Prázdne karty' : '',
      ].filter(Boolean);
      el.innerHTML = `<div class="wait-box">
        <h2>${n >= need ? 'Môžeme začať!' : 'Čakáme na hráčov'}</h2>
        <p><b>${esc(gameDef.name)}.</b> Pri stole ${plural(n, 'sedí', 'sedia', 'sedí')} ${n} z ${room.settings.maxPlayers}. ${n >= need ? '' : `Na hru treba aspoň ${need}.`}</p>
        <div class="chips">${chips.map((c) => `<span class="pill">${esc(c)}</span>`).join('')}</div>
        <div class="btns">
          ${isHost() ? `<button class="btn primary" id="cStart" type="button" ${n >= need ? '' : 'disabled'}>${isCah ? 'Rozdať karty' : 'Začať hru'}</button><button class="btn" id="cGame" type="button">Zmeniť hru</button>${room.gameId === 'draw' ? '<button class="btn" id="cPad" type="button">Pripojiť tablet</button>' : ''}<button class="btn" id="cSet" type="button">${ICON.gear.replace('<svg', '<svg width="18" height="18"')} Nastavenia</button>` : '<span class="pill">Hru spúšťa hostiteľ</span>'}
          ${room.gameId === 'golf' ? `<button class="btn" id="cBall" type="button"><img src="${GolfBalls.icon(...Object.values(GolfBalls.read() || { c: 0, s: 0 }))}" alt="" width="24" height="24">Moja loptička</button>` : ''}<button class="btn ghost" id="cInvite" type="button">Pozvať</button>
        </div></div>`;
      if ($('#cStart')) $('#cStart').onclick = startGame;
      if ($('#cSet')) $('#cSet').onclick = openRoomSettings;
      if ($('#cGame')) $('#cGame').onclick = openGamePick;
      if ($('#cPad')) $('#cPad').onclick = openTablet;
      if ($('#cBall')) $('#cBall').onclick = () => openModal('<h2>Moja loptička</h2><div id="ballBox"></div><div class="modal-actions"><button class="btn primary" type="button" id="ballOk">Hotovo</button></div>', (m) => {
        GolfBalls.picker($('#ballBox', m), GolfBalls.read() || { c: 0, s: 0 }, () => {});
        $('#ballOk', m).onclick = closeModal;
      }, renderRoom);
      $('#cInvite').onclick = openShare;
      return;
    }
    if (g.phase === 'over') {
      const ranking = UI.ranking(g);
      const w = ranking[0];
      const p = pinfo(w.id);
      el.innerHTML = `<div class="winner-box">${Avatars.svg(p.avatar)}<h2>${esc(UI.winners(g, pinfo, state.me.id))}</h2><p>${UI.points(g, w.score)} · ${g.round} ${g.lowWins ? plural(g.round, 'jamka', 'jamky', 'jamiek') : plural(g.round, 'kolo', 'kolá', 'kôl')}${p.bot ? ' · Všetci idete domov s hanbou.' : ''}</p></div>`;
      return;
    }
    if (!g.black) {
      el.innerHTML = '';
      return;
    }
    let fills = null;
    if ((g.phase === 'result') && g.result && !g.result.voided) fills = g.result.cards;
    else if (g.phase === 'judging' && state.preview) {
      const t = g.table.find((x) => x.id === state.preview && x.revealed);
      if (t) fills = t.cards;
    } else if (g.phase === 'playing' && state.sel.length) {
      const hand = g.hand;
      fills = state.sel.map((id) => {
        const c = hand.find((h) => h.id === id);
        return c ? (c.blank ? state.blankText[id] || '…' : c.text) : '';
      });
    } else if (g.phase === 'playing' && g.mySub) fills = g.mySub;
    let side = '';
    if (g.phase === 'playing') {
      const n = g.submitted;
      side = `<div class="pile-box"><div class="pile">${n ? `<span class="pile-count">${n}</span>` : ''}${Array.from({ length: Math.min(n, 4) || 1 }, (_, i) => `<div class="card back" style="transform:rotate(${(i - 1.5) * 6}deg) translate(${i * 3}px,${-i * 2}px);${n ? '' : 'opacity:.25'}"></div>`).join('')}</div><div class="pile-label">Zahrané ${n}/${g.requiredCount}</div></div>`;
    } else if (g.phase === 'result' && g.result && !g.result.voided) {
      const p = pinfo(g.result.winnerId);
      side = `<div class="winner-box round" style="max-width:150px">${Avatars.svg(p.avatar)}<h2 style="font-size:20px">${esc(g.result.winnerId === state.me.id ? 'Ty!' : p.name)}</h2><p>+1 bod</p></div>`;
    } else if (g.phase === 'result' && g.result && g.result.voided) {
      side = `<div class="wait-box" style="max-width:200px"><p>${esc(g.result.reason)}</p></div>`;
    } else if (g.phase === 'judging') {
      const czar = pinfo(g.czarId);
      side = `<div class="wait-box judge-hint" style="max-width:170px"><p>${g.czarId === state.me.id ? 'Si sudca. Otáčaj karty dole a vyber víťaza.' : esc(czar.name) + ' otáča karty a vyberá.'}</p></div>`;
    }
    el.innerHTML = blackCard(g.black.text, fills, g.black.pick, 'big') + side;
  }

  function startGame() {
    call('room:start').then((r) => {
      if (r.error) toast(r.error, 'bad');
    });
  }

  function keepScroll(sel, fn) {
    const old = $(sel);
    const left = old ? old.scrollLeft : 0;
    fn();
    const now = $(sel);
    if (now) now.scrollLeft = left;
  }

  function renderDock() {
    const room = state.room;
    const g = room.game;
    const dock = $('#dock');
    const meId = state.me.id;
    const def = state.games.find((x) => x.id === room.gameId);
    if (!g && def && def.steps) {
      dock.innerHTML = `<div class="steps">${def.steps.map(([a, b], i) => `<div class="step"><b>${i + 1}. ${esc(a)}</b>${esc(b)}</div>`).join('')}</div>`;
      return;
    }
    if (!g) {
      dock.innerHTML = `<div class="steps">
        <div class="step"><b>1. Čierna karta</b>Sudca vyloží otázku alebo vetu s dierou.</div>
        <div class="step"><b>2. Biele karty</b>Ostatní ju doplnia najhoršou možnou odpoveďou.</div>
        <div class="step"><b>3. Bod</b>Sudca vyberie najvtipnejšiu. Kto má prvý ${room.settings.scoreLimit} bodov, vyhráva.</div></div>`;
      return;
    }
    const me = g.players.find((p) => p.id === meId);
    const isCzar = g.czarId === meId;

    if (g.phase === 'over') {
      const ranking = UI.ranking(g);
      dock.innerHTML = `<div class="dock-bar"><div class="status">Koniec hry<small>${isHost() ? 'Zahráte si ešte raz?' : 'Hostiteľ rozhodne, či sa ide znova.'}</small></div>
        ${isHost() ? '<button class="btn ghost" id="dStop" type="button">Späť k stolu</button><button class="btn" id="dGame" type="button">Iná hra</button><button class="btn primary" id="dAgain" type="button">Hrať znova</button>' : ''}</div>
        <div class="ranking">${ranking
          .map((p, i) => {
            const pi = pinfo(p.id);
            const at = ranking.findIndex((q) => q.score === p.score); // rovnaký počet = rovnaké miesto
            return `<div class="rank ${at === 0 ? 'first' : ''}"><span class="pos">${at + 1}.</span>${Avatars.svg(pi.avatar)}<b>${esc(pi.name)}</b><span>${p.score}</span></div>`;
          })
          .join('')}</div>`;
      if ($('#dAgain')) $('#dAgain').onclick = startGame;
      if ($('#dGame')) $('#dGame').onclick = openGamePick;
      if ($('#dStop')) $('#dStop').onclick = () => call('room:stop').then((r) => r.error && toast(r.error, 'bad'));
      return;
    }

    if (!g.inGame) {
      dock.innerHTML = `<div class="dock-bar"><div class="status">Pozeráš sa<small>Karty dostaneš v ďalšej hre.</small></div></div>`;
      return;
    }

    const showTable = (g.phase === 'judging' || g.phase === 'result') && state.dockTab === 'table';
    const tabs = g.phase === 'judging' || g.phase === 'result'
      ? `<div class="dock-tabs"><button type="button" data-dt="table" class="${showTable ? 'on' : ''}">Na stole</button><button type="button" data-dt="hand" class="${showTable ? '' : 'on'}">Moja ruka</button></div>`
      : '';

    let status = '';
    let actions = '';
    if (g.phase === 'playing') {
      if (isCzar) status = `Si sudca<small>Počkaj, kým ostatní zahrajú (${g.submitted}/${g.requiredCount}).</small>`;
      else if (g.canPlay) {
        const need = g.black.pick;
        status = need === 1 ? 'Vyber 1 kartu<small>Ťukni na kartu a potvrď.</small>' : `Vyber ${need} karty<small>V poradí, v akom sa dosadia (${state.sel.length}/${need}).</small>`;
        actions = `${g.rules.swap && me && me.score > 0 ? '<button class="btn ghost sm" id="dSwap" type="button">Nová ruka (−1 bod)</button>' : ''}<button class="btn primary" id="dPlay" type="button" ${state.sel.length === need ? '' : 'disabled'}>Zahrať</button>`;
      } else if (g.mySub) status = `Zahrané!<small>Čaká sa na ostatných (${g.submitted}/${g.requiredCount}).</small>`;
      else status = 'Prisadol si uprostred kola<small>Hráš od ďalšieho kola.</small>';
    } else if (g.phase === 'judging') {
      if (isCzar) {
        const unrevealed = g.table.filter((t) => !t.revealed).length;
        status = unrevealed ? `Otoč karty<small>Ťukni na kartu lícom nadol (${unrevealed} ${plural(unrevealed, 'zostáva', 'zostávajú', 'zostáva')}).</small>` : 'Vyber víťaza<small>Ťukni na najlepšiu odpoveď a potvrď.</small>';
        actions = `<button class="btn primary" id="dPick" type="button" ${state.judgeSel ? '' : 'disabled'}>Toto vyhráva!</button>`;
      } else status = `Sudca ${esc(pinfo(g.czarId).name)} vyberá<small>Ťukni na otočenú kartu a uvidíš celú vetu.</small>`;
    } else if (g.phase === 'result') {
      if (g.result && g.result.voided) status = `Kolo prepadlo<small>${esc(g.result.reason)}</small>`;
      else status = `${g.result.winnerId === meId ? 'Bod pre teba!' : 'Bod získava ' + esc(pinfo(g.result.winnerId).name)}<small>Ďalšie kolo o chvíľu.</small>`;
      if (isCzar) actions = '<button class="btn primary sm" id="dNext" type="button">Ďalšie kolo</button>';
    }

    const bar = `<div class="dock-bar">${timerHTML(g.deadline)}<div class="status"><div>${status}</div></div>${tabs}${actions}</div>`;

    if (showTable) {
      const canFlip = g.phase === 'judging' && isCzar;
      const groups = g.table
        .map((t) => {
          const newly = t.revealed && !state.revealed.has(t.id);
          if (t.revealed) state.revealed.add(t.id);
          const cls = ['group', g.phase === 'judging' ? 'can' : '', state.judgeSel === t.id && g.phase === 'judging' ? 'sel' : '', t.winner && g.phase === 'result' ? 'win' : ''].join(' ');
          const cards = t.revealed ? t.cards.map((c) => whiteCard(c, newly ? 'flip-in' : '')).join('') : Array.from({ length: t.count }, () => '<div class="card back"></div>').join('');
          let owner = '';
          if (t.pid) {
            const p = pinfo(t.pid);
            owner = `<span class="owner">${Avatars.svg(p.avatar)}${esc(t.pid === meId ? 'Ty' : p.name)}${t.winner ? ' · víťaz' : ''}</span>`;
          } else if (!t.revealed && canFlip) owner = '<span class="owner">Ťukni a otoč</span>';
          return `<button type="button" class="${cls}" data-sub="${esc(t.id)}" aria-label="${t.revealed ? 'Odpoveď: ' + esc(t.cards.join(' / ')) : 'Karta lícom nadol'}"><div class="cards">${cards}</div>${owner}</button>`;
        })
        .join('');
      keepScroll('.spread', () => {
        dock.innerHTML = bar + `<div class="spread">${groups || '<p class="dock-note">Na stole nič neleží.</p>'}</div>`;
      });
    } else {
      const can = g.phase === 'playing' && g.canPlay;
      const cards = g.hand
        .map((c) => {
          const idx = state.sel.indexOf(c.id);
          const num = idx >= 0 && g.black && g.black.pick > 1 ? `<span class="num">${idx + 1}</span>` : '';
          if (c.blank) {
            const t = state.blankText[c.id];
            return `<div class="card white blankcard ${t ? 'filled' : ''} ${idx >= 0 ? 'sel' : ''}" data-card="${esc(c.id)}" role="button" tabindex="0" aria-pressed="${idx >= 0}"><p>${esc(t || 'Prázdna karta – napíš vlastnú odpoveď')}</p><i>Karty bez hanby</i><span class="edit">${t ? 'upraviť' : 'napísať'}</span>${num}</div>`;
          }
          return `<div class="card white ${idx >= 0 ? 'sel' : ''}" data-card="${esc(c.id)}" role="button" tabindex="0" aria-pressed="${idx >= 0}"><p>${esc(c.text)}</p><i>Karty bez hanby</i>${num}</div>`;
        })
        .join('');
      const note = g.mySub && g.phase === 'playing' ? `<div class="dock-note">Tvoja odpoveď: <b>${esc(g.mySub.map((x) => cap(trimDot(x))).join(' / '))}</b></div>` : '';
      keepScroll('.hand', () => {
        dock.innerHTML = bar + note + `<div class="hand ${can ? 'can' : 'dim'}">${cards}</div>`;
      });
    }

    // väzby
    $$('[data-dt]', dock).forEach((b) => (b.onclick = () => {
      state.dockTab = b.dataset.dt;
      renderDock();
    }));
    if ($('#dPlay')) $('#dPlay').onclick = playCards;
    if ($('#dSwap')) $('#dSwap').onclick = confirmSwap;
    if ($('#dPick')) $('#dPick').onclick = pickWinner;
    if ($('#dNext')) $('#dNext').onclick = () => gameAction('next');
  }

  // klik na kartu v ruke / na stole
  $('#dock').addEventListener('click', (e) => {
    const g = state.room && state.room.game;
    if (!g) return;
    const card = e.target.closest('[data-card]');
    if (card) return onHandCard(card.dataset.card);
    const grp = e.target.closest('[data-sub]');
    if (grp) return onGroup(grp.dataset.sub);
  });
  $('#dock').addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-card]')) {
      e.preventDefault();
      onHandCard(e.target.dataset.card);
    }
  });

  function onHandCard(id) {
    const g = state.room.game;
    if (!(g.phase === 'playing' && g.canPlay)) return;
    const c = g.hand.find((h) => h.id === id);
    if (!c) return;
    const idx = state.sel.indexOf(id);
    if (c.blank && (idx < 0 || !state.blankText[id])) return editBlank(id, idx < 0);
    if (idx >= 0) state.sel.splice(idx, 1);
    else {
      if (state.sel.length >= g.black.pick) {
        if (g.black.pick === 1) state.sel = [];
        else return toast(`Už máš vybrané ${g.black.pick} karty. Jednu najprv zruš.`);
      }
      state.sel.push(id);
    }
    renderDock();
    renderCenter();
  }

  function editBlank(id, addAfter) {
    const g = state.room.game;
    openModal(
      `<h2 id="modalTitle">Prázdna karta</h2><p>Napíš vlastnú odpoveď (max. 80 znakov). Ostatní uvidia len text, nie autora.</p>
       <form id="blForm" class="form-grid"><label class="field">Text karty<input id="blIn" maxlength="80" value="${esc(state.blankText[id] || '')}" placeholder="napr. svokrina tajná playlistina" required></label>
       <div class="modal-actions">${state.sel.includes(id) ? '<button type="button" class="btn ghost" id="blRemove">Zrušiť výber</button>' : ''}<button class="btn primary" type="submit">Hotovo</button></div></form>`,
      (m) => {
        const rm = $('#blRemove', m);
        if (rm) rm.onclick = () => {
          state.sel = state.sel.filter((x) => x !== id);
          closeModal();
          renderDock();
          renderCenter();
        };
        $('#blForm', m).onsubmit = (e) => {
          e.preventDefault();
          const t = $('#blIn', m).value.trim();
          if (!t) return;
          state.blankText[id] = t;
          if (!state.sel.includes(id)) {
            if (g.black.pick === 1) state.sel = [];
            if (state.sel.length < g.black.pick) state.sel.push(id);
          }
          closeModal();
          renderDock();
          renderCenter();
        };
        setTimeout(() => $('#blIn', m).focus(), 50);
      }
    );
  }

  async function gameAction(type, payload) {
    const r = await call('game:action', { type, payload });
    if (r.error) toast(r.error, 'bad');
    return r;
  }

  async function playCards() {
    const g = state.room.game;
    if (state.sel.length !== g.black.pick) return;
    const cards = state.sel.map((id) => ({ id, text: state.blankText[id] || undefined }));
    const r = await gameAction('play', { cards });
    if (r.ok) {
      state.sel = [];
      SND.card();
    }
  }

  function confirmSwap() {
    openModal(
      `<h2 id="modalTitle">Nová ruka?</h2><p>Obetuješ <b>1 bod</b> a dostaneš 10 úplne nových kariet.</p>
       <div class="modal-actions"><button class="btn ghost" id="swNo" type="button">Nechať tak</button><button class="btn primary" id="swYes" type="button">Vymeniť</button></div>`,
      (m) => {
        $('#swNo', m).onclick = closeModal;
        $('#swYes', m).onclick = async () => {
          closeModal();
          state.sel = [];
          state.blankText = {};
          await gameAction('swap');
        };
      }
    );
  }

  function onGroup(subId) {
    const g = state.room.game;
    if (g.phase !== 'judging') return;
    const t = g.table.find((x) => x.id === subId);
    if (!t) return;
    const isCzar = g.czarId === state.me.id;
    if (!t.revealed) {
      if (isCzar) gameAction('flip', { subId });
      return;
    }
    state.preview = subId;
    if (isCzar) state.judgeSel = subId;
    renderDock();
    renderCenter();
  }

  async function pickWinner() {
    if (!state.judgeSel) return;
    await gameAction('pick', { subId: state.judgeSel });
  }

  // ------------------------------------------------------------ bočný panel
  function toggleSide(open) {
    state.sideOpen = open;
    $('#side').classList.toggle('open', open);
    if (open && state.sideTab === 'chat') {
      state.unread = 0;
      renderBadge();
    }
  }
  $('#fabChat').addEventListener('click', () => toggleSide(true));
  $('#sideClose').addEventListener('click', () => toggleSide(false));
  $$('.tab').forEach((t) =>
    t.addEventListener('click', () => {
      state.sideTab = t.dataset.tab;
      $$('.tab').forEach((x) => x.classList.toggle('on', x === t));
      $('#tabChat').hidden = state.sideTab !== 'chat';
      $('#tabPlayers').hidden = state.sideTab !== 'players';
      $('#tabHistory').hidden = state.sideTab !== 'history';
      if (state.sideTab === 'chat') {
        state.unread = 0;
        renderBadge();
        scrollChat();
      }
    })
  );
  function chatVisible() {
    return state.sideTab === 'chat' && (state.sideOpen || window.innerWidth >= 1100);
  }
  function renderBadge() {
    const b = $('#chatBadge');
    b.hidden = !state.unread;
    b.textContent = state.unread > 9 ? '9+' : state.unread;
  }
  function scrollChat() {
    const log = $('#chatLog');
    log.scrollTop = log.scrollHeight;
  }
  function msgHTML(m) {
    if (m.kind === 'system') return `<div class="msg sys">${esc(m.text)}</div>`;
    const mine = state.me && m.from === state.me.id;
    return `<div class="msg ${mine ? 'mine' : ''}">${Avatars.svg(m.avatar)}<div><b>${esc(m.name)}</b>${esc(m.text)}</div></div>`;
  }
  socket.on('chat:history', (list) => {
    $('#chatLog').innerHTML = (list || []).map(msgHTML).join('');
    scrollChat();
  });
  socket.on('chat:msg', (m) => {
    const log = $('#chatLog');
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
    log.insertAdjacentHTML('beforeend', msgHTML(m));
    while (log.children.length > 120) log.firstChild.remove();
    if (atBottom) scrollChat();
    if (m.kind === 'user' && state.me && m.from !== state.me.id) {
      if (!chatVisible()) {
        state.unread++;
        renderBadge();
      }
      SND.msg();
    }
  });
  socket.on('chat:react', (d) => {
    const seat = $(`.seat[data-id="${CSS.escape(String(d.from))}"] .ava`);
    if (!seat) return;
    const b = document.createElement('span');
    b.className = 'bubble';
    b.textContent = REACT_TEXT[d.r] || '!';
    seat.appendChild(b);
    setTimeout(() => b.remove(), 2500);
  });
  $('#chatForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const i = $('#chatInput');
    const text = i.value.trim();
    if (!text) return;
    i.value = '';
    const r = await call('chat:send', { text });
    if (r.error) {
      toast(r.error, 'bad');
      i.value = text;
    }
  });
  $('#reacts').addEventListener('click', (e) => {
    const b = e.target.closest('[data-r]');
    if (b) call('chat:react', { r: b.dataset.r });
  });

  function renderPlayersTab() {
    const room = state.room;
    const g = room.game;
    const rows = room.players
      .map((p) => {
        const gp = g && g.players.find((q) => q.id === p.id);
        const me = p.id === state.me.id;
        const notes = [me ? 'ty' : '', p.isHost ? 'hostiteľ' : '', !p.online ? 'offline' : '', g && g.czarId === p.id && g.phase !== 'over' ? (g.leaderTag || 'sudca').toLowerCase() : '', gp ? UI.points(g, gp.score) : ''].filter(Boolean).join(' · ');
        const acts = isHost() && !me ? `<div class="acts"><button class="btn ghost sm" data-host="${esc(p.id)}" type="button">Hostiteľom</button><button class="btn danger sm" data-kick="${esc(p.id)}" type="button">Vyhodiť</button></div>` : '';
        return `<div class="prow">${Avatars.svg(p.avatar)}<div class="who"><b>${esc(p.name)}</b><small>${esc(notes)}</small></div>${acts}</div>`;
      })
      .join('');
    const bot = g && g.bot ? (() => {
      const gp = g.players.find((q) => q.id === g.bot.id);
      return `<div class="prow">${Avatars.svg(g.bot.avatar)}<div class="who"><b>${esc(g.bot.name)}</b><small>bot · ${gp ? gp.score : 0} ${plural(gp ? gp.score : 0, 'bod', 'body', 'bodov')}</small></div></div>`;
    })() : '';
    $('#tabPlayers').innerHTML = `<div class="plist">${rows}${bot}
      <button class="btn" id="pInvite" type="button">${ICON.link.replace('<svg', '<svg width="18" height="18"')} Pozvať kamarátov</button>
      ${isHost() ? `<button class="btn" id="pSettings" type="button" ${room.status === 'playing' ? 'disabled title="Počas hry sa pravidlá meniť nedajú"' : ''}>Nastavenia stola</button>` : ''}
      ${isHost() && room.gameId === 'draw' ? '<button class="btn" id="pPad" type="button">Pripojiť tablet</button>' : ''}
      ${isHost() && room.status === 'playing' ? '<button class="btn ghost" id="pStop" type="button">Ukončiť hru</button>' : ''}
      <button class="btn danger" id="pLeave" type="button">Odísť od stola</button></div>`;
    $('#pInvite').onclick = openShare;
    if ($('#pPad')) $('#pPad').onclick = openTablet;
    $('#pLeave').onclick = confirmLeave;
    if ($('#pSettings')) $('#pSettings').onclick = openRoomSettings;
    if ($('#pStop')) $('#pStop').onclick = confirmStop;
  }
  function confirmStop() {
      openModal(`<h2 id="modalTitle">Ukončiť hru?</h2><p>Body sa vynulujú a všetci sa vrátia k stolu.</p><div class="modal-actions"><button class="btn ghost" id="stNo" type="button">Hrať ďalej</button><button class="btn danger" id="stYes" type="button">Ukončiť</button></div>`, (m) => {
        $('#stNo', m).onclick = closeModal;
        $('#stYes', m).onclick = () => {
          closeModal();
          call('room:stop').then((r) => r.error && toast(r.error, 'bad'));
        };
      });
  }
  $('#tabPlayers').addEventListener('click', (e) => {
    const k = e.target.closest('[data-kick]');
    const h = e.target.closest('[data-host]');
    if (k) {
      const p = pinfo(k.dataset.kick);
      openModal(`<h2 id="modalTitle">Vyhodiť ${esc(p.name)}?</h2><p>Hráč sa k tomuto stolu už nebude môcť vrátiť.</p><div class="modal-actions"><button class="btn ghost" id="kNo" type="button">Nie</button><button class="btn danger" id="kYes" type="button">Vyhodiť</button></div>`, (m) => {
        $('#kNo', m).onclick = closeModal;
        $('#kYes', m).onclick = () => {
          closeModal();
          call('room:kick', { playerId: p.id }).then((r) => r.error && toast(r.error, 'bad'));
        };
      });
    } else if (h) {
      call('room:host', { playerId: h.dataset.host }).then((r) => r.error && toast(r.error, 'bad'));
    }
  });

  function renderHistoryTab() {
    const g = state.room.game;
    const hist = g ? g.history : [];
    $('#tabHistory').innerHTML = hist.length
      ? `<div class="hist">${hist
          .map((h) => {
            const p = pinfo(h.winnerId);
            return `<div class="hist-item"><p>${blackHTML(h.black, h.cards)}</p><small>${Avatars.svg(p.avatar)} ${esc(p.name)} · ${g.lowWins ? 'jamka' : 'kolo'} ${h.round}</small></div>`;
          })
          .join('')}</div>`
      : '<div class="hist"><p class="dock-note">Odohrané kolá sa budú zbierať tu.</p></div>';
  }

  // po odomknutí telefónu sa pripoj hneď, nečakaj na časovač
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !socket.connected && $('#modal').hidden) socket.connect();
  });

  let resizeT = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => state.room && state.screen === 'room' && renderSeats(), 120);
  });

  // ------------------------------------------------------------ štart
  renderSoundBtn();
  if (!state.profile.name) show('profile');
  else show('lobby');
})();
