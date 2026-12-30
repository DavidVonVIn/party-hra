/* Spoločný tablet na kreslenie. Nie je to hráč: vždy patrí tomu, kto je práve na rade. */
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
  const { esc } = UI;
  const root = document.querySelector('#padMain');
  const socket = io({ reconnectionDelayMax: 3000 });
  let room = null;
  let skew = 0;
  const totals = {};
  // údaje prídu z QR kódu za mriežkou, takže sa neposielajú serveru v adrese
  const m = /^#([A-Za-z]{5})-(\d{6})$/.exec(location.hash);
  let creds = m ? { code: m[1].toUpperCase(), pin: m[2] } : null;
  if (!creds) try { creds = JSON.parse(sessionStorage.getItem('tablet')); } catch (e) { /* nič */ }

  function say(text, kind) {
    const t = document.createElement('div');
    t.className = 'toast ' + (kind || '');
    t.textContent = text;
    document.querySelector('#toasts').appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }
  const act = (type, payload) => new Promise((res) => socket.emit('pad:action', { type, payload }, (r) => {
    if (r && r.error) say(r.error, 'bad');
    res(r || {});
  }));
  function join(c) {
    socket.emit('pad:join', c, (r) => {
      if (r.error) {
        creds = null;
        form();
        return say(r.error, 'bad');
      }
      creds = c;
      try { sessionStorage.setItem('tablet', JSON.stringify(c)); } catch (e) { /* nič */ }
      onState(r.state);
    });
  }
  function clear() {
    if (root.firstElementChild && root.firstElementChild.id === 'board') GameUI.clear(root.firstElementChild);
  }
  function form() {
    clear();
    room = null;
    document.body.dataset.phase = 'lobby';
    root.innerHTML = `<div class="pad-center"><form class="panel form-grid"><h1>Kresliaci tablet</h1>
      <p>Hostiteľ stola má v telefóne tlačidlo <b>Pripojiť tablet</b>. Naskenuj QR kód, alebo opíš kód stola a PIN.</p>
      <label class="field">Kód stola<input name="code" maxlength="5" autocapitalize="characters" autocomplete="off" required style="text-transform:uppercase"></label>
      <label class="field">PIN<input name="pin" inputmode="numeric" maxlength="6" autocomplete="off" required></label>
      <button class="btn primary big">Pripojiť</button></form></div>`;
    root.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      join({ code: e.target.elements.code.value.toUpperCase().trim(), pin: e.target.elements.pin.value.trim() });
    };
  }
  function message(title, text, phase) {
    clear();
    document.body.dataset.phase = phase;
    root.innerHTML = `<div class="pad-center"><div class="g-wait"><h1>${esc(title)}</h1><p class="lead">${esc(text)}</p></div></div>`;
  }
  function who(id) {
    return room.players.find((p) => p.id === id) || { id, name: 'Niekto', avatar: '11-0-0-0' };
  }
  function timer(deadline) {
    if (!totals[deadline]) totals[deadline] = Math.max(1000, deadline - Date.now() - skew);
    return `<div class="timer" data-d="${deadline}"><span></span></div>`;
  }
  function onState(v) {
    room = v;
    skew = v.serverNow - Date.now();
    const g = v.game;
    if (v.gameId !== 'draw') return message('Tablet je pripojený', `Pri stole ${v.name} sa práve hrá niečo bez kreslenia.`, 'waiting');
    if (!g) return message('Tablet je pripojený', `Stôl ${v.name}. Keď hostiteľ spustí hru, ukáže sa tu, kto kreslí.`, 'waiting');
    if (g.phase === 'over') {
      const w = UI.ranking(g)[0];
      return message(`${who(w.id).name} vyhráva!`, 'Ďalšiu hru spustí hostiteľ v telefóne.', 'over');
    }
    document.body.dataset.phase = g.tone;
    let el = document.querySelector('#board');
    if (!el) {
      root.innerHTML = '<div id="board"></div>';
      el = root.firstElementChild;
    }
    GameUI.render(el, { g, me: g.czarId, host: true, who, act, timer, say, sock: socket, screen: 'pad' });
    tick();
  }
  function tick() {
    document.querySelectorAll('.timer[data-d]').forEach((el) => {
      const left = Math.max(0, el.dataset.d - Date.now() - skew);
      el.style.setProperty('--p', Math.min(1, left / totals[el.dataset.d]).toFixed(3));
      el.classList.toggle('low', left < 10000);
      el.firstChild.textContent = Math.ceil(left / 1000);
    });
  }
  setInterval(tick, 250);
  socket.on('connect', () => {
    document.querySelector('#conn').hidden = true;
    if (creds) join(creds);
    else form();
  });
  socket.on('disconnect', () => (document.querySelector('#conn').hidden = false));
  socket.on('pad:state', onState);
  socket.on('pad:closed', () => {
    creds = null;
    try { sessionStorage.removeItem('tablet'); } catch (e) { /* nič */ }
    form();
    say('Stôl sa zavrel.', 'bad');
  });
})();
