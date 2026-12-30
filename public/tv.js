/* Veľká obrazovka na notebook alebo TV: ukazuje QR kód, stôl a karty. Hrá sa z telefónov. */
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
  const { esc, plural, blackCard, whiteCard, qrSvg, net } = UI;
  const $ = (s) => document.querySelector(s);
  const root = $('#tv');
  const CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#17131c" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  let code = (new URLSearchParams(location.search).get('stol') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
  let password = '';
  let room = null;
  let list = [];
  let addr = 0;
  let skew = 0;
  let asking = null;
  let lastOver = false;
  const totals = {};
  const socket = io({ reconnectionDelayMax: 3000 });

  function setUrl() {
    history.replaceState(null, '', '/tv' + (code ? '?stol=' + code : ''));
  }
  function watch(c, pw) {
    socket.emit('tv:watch', { code: c, password: pw }, (r) => {
      if (r.ok) {
        code = c;
        password = pw || '';
        asking = null;
        setUrl();
        return onState(r.state);
      }
      if (r.needPassword) asking = { code: c, name: r.name, error: r.error };
      else {
        code = '';
        asking = null;
        setUrl();
      }
      renderHome();
    });
  }
  socket.on('connect', () => {
    $('#conn').hidden = true;
    socket.emit('tv:hello', null, (r) => {
      list = r.rooms || [];
      if (code) watch(code, password);
      else home();
    });
  });
  socket.on('disconnect', () => ($('#conn').hidden = false));
  socket.on('lobby:rooms', (l) => {
    list = l || [];
    if (!room && !asking) home();
  });
  socket.on('tv:state', onState);
  socket.on('tv:closed', () => {
    UI.idleBar(null);
    room = null;
    code = password = '';
    setUrl();
    home();
  });
  socket.on('chat:react', (d) => {
    const seat = document.querySelector(`.seat[data-id="${CSS.escape(String(d.from))}"] .ava`);
    if (!seat) return;
    const b = document.createElement('span');
    b.className = 'bubble';
    b.textContent = { haha: 'Haha!', fuj: 'Fuj!', wow: 'Wow!', potlesk: 'Bravo!', facepalm: 'Ach jaj…' }[d.r] || '!';
    seat.appendChild(b);
    setTimeout(() => b.remove(), 2500);
  });

  // jediný voľný stôl v dome: rovno ho ukáž
  function home() {
    if (list.length === 1 && !list[0].locked) watch(list[0].code);
    else renderHome();
  }

  function qrBlock(c) {
    if (!net.bases.length) return `<div class="qrs"><p class="addr">Adresu pre telefóny som nezistil.</p><p>Pripoj notebook k Wi-Fi a obnov stránku. V Dockeri spusti hru cez štartovací skript, alebo nastav PUBLIC_URL v súbore .env.</p></div>`;
    const url = net.link(c, addr);
    return `<div class="qrs">${qrSvg(url)}<div class="addr">${esc(url.replace(/^http:\/\//, '').replace(/\/(\?.*)?$/, ''))}</div>
      ${net.bases.length > 1 ? '<button class="linkbtn" type="button" id="nextAddr">Nejde to? Skús inú adresu</button>' : ''}</div>`;
  }
  function bind() {
    const n = $('#nextAddr');
    if (n) n.onclick = () => {
      addr = (addr + 1) % net.bases.length;
      room ? render() : renderHome();
    };
    const f = $('#fs');
    if (f) f.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  }

  function renderHome() {
    room = null;
    document.body.dataset.phase = 'lobby';
    if (asking) {
      root.innerHTML = `<div class="champ"><form class="panel form-grid" id="pw"><h2>${esc(asking.name)} je zamknutý</h2>
        <label class="field">Heslo stola<input id="pwIn" type="password" autocomplete="off"></label>${asking.error ? `<p style="color:var(--hot);font-size:16px">${esc(asking.error)}</p>` : ''}
        <div class="modal-actions"><button class="btn ghost" type="button" id="pwNo">Späť</button><button class="btn primary">Ukázať stôl</button></div></form></div>`;
      $('#pw').onsubmit = (e) => {
        e.preventDefault();
        watch(asking.code, $('#pwIn').value);
      };
      $('#pwNo').onclick = () => {
        asking = null;
        code = '';
        setUrl();
        renderHome();
      };
      $('#pwIn').focus();
      return;
    }
    root.innerHTML = `<div class="join"><div><h1>Vytiahnite telefóny</h1>
      <ol><li>Pripojte sa na tú istú Wi-Fi ako tento počítač.</li><li>Naskenujte QR kód fotoaparátom.</li><li>Prvý založí stôl, ostatní si k nemu prisadnú.</li></ol>
      <div class="tv-actions">${list.map((r) => `<button class="btn" type="button" data-w="${esc(r.code)}">Ukázať: ${esc(r.name)}</button>`).join('')}
      <a class="btn primary" href="/">Hrať na tomto počítači</a><button class="btn ghost" type="button" id="fs">Celá obrazovka</button></div></div>${qrBlock('')}</div>`;
    root.querySelectorAll('[data-w]').forEach((b) => (b.onclick = () => watch(b.dataset.w)));
    bind();
  }

  // ------------------------------------------------------------ stôl
  function onState(v) {
    if (code && v.code !== code) return;
    room = v;
    skew = v.serverNow - Date.now();
    UI.idleBar(v);
    render();
    const over = !!(v.game && v.game.phase === 'over');
    if (over && !lastOver) confetti();
    lastOver = over;
  }
  function who(id) {
    const g = room.game;
    return room.players.find((p) => p.id === id) || (g && g.bot && g.bot.id === id ? { ...g.bot, online: true } : { id, name: 'Niekto', avatar: '11-0-0-0' });
  }
  function seats() {
    const g = room.game;
    const ids = g ? g.players.map((p) => p.id) : room.players.map((p) => p.id);
    return `<div class="tv-foot ${ids.length > 9 ? 'crowd' : ''}" style="--n:${ids.length}">${ids.map((id) => {
      const p = who(id);
      const gp = g && g.players.find((x) => x.id === id);
      const czar = g && g.czarId === id && g.phase !== 'over';
      const turn = g && g.turnId === id && g.phase === 'guess';
      const win = g && g.result && g.result.winnerId === id && g.phase !== 'playing';
      const st = g && (g.tone || g.phase) === 'playing' && gp.required ? (gp.played ? `<span class="st done">${CHECK}</span>` : '<span class="st think"><i></i><i></i><i></i></span>') : '';
      return `<div class="seat ${turn ? 'turn' : ''} ${czar ? 'czar' : ''} ${win ? 'win' : ''} ${p.online ? '' : 'off'}" data-id="${esc(id)}"><div class="ava">${Avatars.svg(p.avatar)}${czar ? `<span class="tag czar">${esc(g.leaderTag || 'Sudca')}</span>` : turn ? '<span class="tag">HÁDA</span>' : g && g.kind === 'golf' && g.phase === 'play' && gp ? `<span class="tag ${gp.state === 'in' ? 'done' : ''}">${gp.state === 'in' ? 'V jamke ' : gp.state === 'max' ? 'Limit ' : 'Úder '}${gp.strokes}</span>` : ''}${gp ? `<span class="score">${gp.score}</span>` : ''}${st}</div><span class="nm">${esc(p.name)}</span></div>`;
    }).join('')}</div>`;
  }

  function render() {
    const g = room.game;
    document.body.dataset.phase = g ? g.tone || g.phase : 'waiting';
    const old = $('#tvBoard');
    if (g && g.kind && g.phase !== 'over') return renderKind(g, old);
    if (old) GameUI.clear(old);
    root.classList.remove('golfing');
    if (!g) {
      const n = room.players.length;
      root.innerHTML = `<div class="join"><div><h1>${esc(room.name)}</h1>
        <ol><li>Pripojte sa na tú istú Wi-Fi.</li><li>Naskenujte QR kód, alebo zadajte kód stola.</li><li>Keď ste všetci, hostiteľ spustí hru.</li></ol>
        <p style="margin:1.2em 0 .2em;font-weight:800">Kód stola${room.locked ? ' (zamknutý heslom)' : ''}</p><div class="code-big">${esc(room.code)}</div>
        <div class="tv-actions"><button class="btn ghost" type="button" id="fs">Celá obrazovka</button></div></div>${qrBlock(room.code)}</div>
        <div style="text-align:center;font-weight:800">Pri stole: ${n} z ${room.settings.maxPlayers}</div>${seats()}`;
      return bind();
    }
    if (g.phase === 'over') {
      const top = UI.ranking(g)[0];
      const p = who(top.id);
      root.innerHTML = `<div class="champ">${Avatars.svg(p.avatar)}<h1>${esc(UI.winners(g, who))}</h1><p>${UI.points(g, top.score)} za ${g.round} ${g.lowWins ? plural(g.round, 'jamku', 'jamky', 'jamiek') : plural(g.round, 'kolo', 'kolá', 'kôl')}</p></div>${seats()}`;
      return;
    }
    const czar = who(g.czarId).name;
    let title = '';
    let main = '';
    let fills = null;
    if (g.phase === 'playing') {
      title = 'Vyberte kartu v telefóne';
      main = `<div class="big-msg"><h1>${g.submitted} z ${g.requiredCount}</h1><p>${plural(g.submitted, 'odpoveď je', 'odpovede sú', 'odpovedí je')} na stole. Sudca je ${esc(czar)}.</p></div>`;
    } else if (g.result && g.result.voided) {
      title = 'Kolo prepadlo';
      main = `<div class="big-msg"><p>${esc(g.result.reason)}</p></div>`;
    } else {
      const res = g.phase === 'result';
      title = res ? `Bod získava ${who(g.result.winnerId).name}` : g.table.some((t) => !t.revealed) ? `${czar} otáča karty` : `${czar} vyberá víťaza`;
      if (res) fills = g.result.cards;
      const n = g.table.length;
      const two = g.black.pick > 1;
      const cols = n > 12 ? (two ? 4 : 5) : two ? (n > 8 ? 3 : n > 3 ? 2 : 1) : n <= 3 ? n : n <= 8 ? Math.ceil(n / 2) : 4;
      main = `<div class="answers" style="--cols:${cols}">${g.table.map((t) => {
        const o = t.pid ? who(t.pid) : null;
        return `<div class="ans ${res ? (t.winner ? 'win' : 'lose') : ''}"><div class="cards">${t.revealed ? t.cards.map((c) => whiteCard(c)).join('') : Array.from({ length: t.count }, () => '<div class="card back"></div>').join('')}</div>${o ? `<div class="owner">${Avatars.svg(o.avatar)}${esc(o.name)}</div>` : ''}</div>`;
      }).join('')}</div>`;
    }
    if (g.deadline && !totals[g.deadline]) totals[g.deadline] = Math.max(1000, g.deadline - Date.now() - skew);
    root.innerHTML = `<div class="tv-head"><strong>${esc(title)}</strong>
      <div class="mini-join">${g.deadline ? `<div class="timer" data-d="${g.deadline}"><span></span></div>` : ''}<div>Kolo ${g.round}, hrá sa do ${g.scoreLimit}<br>Kód stola ${esc(room.code)}</div>${net.bases.length ? qrSvg(net.link(room.code, addr)) : ''}</div></div>
      <div class="play">${blackCard(g.black.text, fills, g.black.pick)}${main}</div>${seats()}`;
    const ans = $('.answers');
    if (ans) UI.fitAnswers(ans, 2.4);
    tick();
  }

  // Obesenec a Čmáranica: plátno musí prežiť každú zmenu stavu, preto sa mení len okolie
  function renderKind(g, old) {
    if (!old) root.innerHTML = '<div class="tv-head" id="tvHead"></div><div id="tvBoard"></div><div id="tvSeats"></div>';
    if (g.deadline && !totals[g.deadline]) totals[g.deadline] = Math.max(1000, g.deadline - Date.now() - skew);
    const name = { draw: 'Čmáranica', golf: 'Minigolf' }[g.kind] || 'Obesenec';
    const round = g.kind === 'golf' ? 'Jamka' : 'Kolo';
    root.classList.toggle('golfing', g.kind === 'golf');
    $('#tvHead').innerHTML = `<strong>${name}</strong><div class="mini-join">${g.deadline ? `<div class="timer" data-d="${g.deadline}"><span></span></div>` : ''}<div>${round} ${g.round} z ${g.total}<br>Kód stola ${esc(room.code)}</div>${net.bases.length ? qrSvg(net.link(room.code, addr)) : ''}</div>`;
    GameUI.render($('#tvBoard'), { g, me: null, host: false, who, screen: 'tv', sock: socket });
    $('#tvSeats').innerHTML = seats();
    tick();
  }

  function tick() {
    const el = $('.timer[data-d]');
    if (!el) return;
    const left = Math.max(0, el.dataset.d - Date.now() - skew);
    el.style.setProperty('--p', Math.min(1, left / totals[el.dataset.d]).toFixed(3));
    el.classList.toggle('low', left < 10000);
    el.firstChild.textContent = Math.ceil(left / 1000);
  }
  setInterval(tick, 250);
  window.addEventListener('resize', () => $('.answers') && UI.fitAnswers($('.answers'), 2.4));
  if (document.fonts) document.fonts.ready.then(() => $('.answers') && UI.fitAnswers($('.answers'), 2.4));

  function confetti() {
    const c = ['#ffd22e', '#fffdf7', '#d6004f', '#6ab8ff', '#35d08c'];
    $('#confetti').innerHTML = Array.from({ length: 120 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:${c[i % 5]};animation-duration:${2.5 + Math.random() * 2.5}s;animation-delay:${Math.random()}s"></i>`).join('');
    setTimeout(() => ($('#confetti').innerHTML = ''), 7000);
  }
  net.ready.then(() => (room ? render() : renderHome()));
})();
