/* Kreslenie kariet: spoločné pre hráča (app.js) aj veľkú obrazovku (tv.js). */
window.UI = (() => {
  'use strict';
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);
  const plural = (n, one, few, many) => (n === 1 ? one : n >= 2 && n <= 4 ? few : many);
  // dlhý text = menšie písmo
  const len = (t) => (t.length > 120 ? 'xl' : t.length > 70 ? 'lg' : t.length > 40 ? 'md' : '');

  function qrSvg(text) {
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 3} ${y + 3}h1v1h-1z`;
    return `<svg class="qr" viewBox="0 0 ${n + 6} ${n + 6}" role="img" aria-label="QR kód: ${esc(text)}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 6}v${n + 6}H0z"/><path fill="#000" d="${d}"/></svg>`;
  }

  // Adresa pre telefóny. Na localhoste ju treba zistiť od servera, inak platí tá, na ktorej práve sme.
  const isLocal = /^(localhost|127\.|\[?::1)/.test(location.hostname);
  let bases = isLocal ? [] : [location.origin];
  const ready = isLocal
    ? fetch('/api/net').then((r) => r.json()).then((d) => (bases = d.urls || [])).catch(() => {})
    : Promise.resolve();
  const net = { ready, get bases() { return bases; }, link: (code, i = 0) => (bases[i % (bases.length || 1)] || location.origin) + '/' + (code ? '?stol=' + code : '') };

  // poradie: pri golfe vyhráva najmenej úderov, inde najviac bodov
  const ranking = (g) => [...g.players].sort((a, b) => (g.lowWins ? a.score - b.score : b.score - a.score));
  // aj remíza má víťazov
  const winners = (g, who, me) => {
    const all = ranking(g);
    const top = all.filter((p) => p.score === all[0].score);
    if (top.length === 1) return top[0].id === me ? 'Vyhral(a) si!' : `${who(top[0].id).name} vyhráva!`;
    const names = top.slice(0, 3).map((p) => (p.id === me ? 'Ty' : who(p.id).name));
    return top.length > 3 ? `Remíza, prvých je ${top.length}!` : `Remíza: ${names.slice(0, -1).join(', ')} a ${names[names.length - 1]}!`;
  };
  const points = (g, n) => (g.lowWins ? `${n} ${plural(n, 'úder', 'údery', 'úderov')}` : `${n} ${plural(n, 'bod', 'body', 'bodov')}`);

  function trimDot(t) {
    return String(t).replace(/\s*\.\s*$/, '');
  }
  function cap(t) {
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
  }
  function blackHTML(text, fills) {
    const parts = String(text).split('_');
    if (parts.length === 1) {
      let h = esc(text);
      if (fills && fills.length) h += `<br><span class="fill">${esc(fills.map((f, i) => (i ? trimDot(f) : cap(fills.length > 1 ? trimDot(f) : f))).join(' + '))}</span>`;
      return h;
    }
    let h = '';
    let before = '';
    parts.forEach((p, i) => {
      h += esc(p);
      before += p;
      if (i < parts.length - 1) {
        const f = fills && fills[i];
        if (f != null) {
          const atStart = /^\s*$/.test(before) || /[.?!„]\s*$/.test(before);
          let t = trimDot(f);
          if (atStart) t = cap(t);
          h += `<span class="fill">${esc(t)}</span>`;
          before += t;
        } else h += '<span class="blank"></span>';
      }
    });
    // karta chce viac odpovedí, než má prázdnych miest
    for (const f of (fills || []).slice(parts.length - 1)) h += ` <span class="fill">+ ${esc(trimDot(f))}</span>`;
    return h;
  }
  function blackCard(text, fills, pick, extra) {
    return `<div class="card black ${len(text + (fills || []).join(' '))} ${extra || ''}"><p>${blackHTML(text, fills)}</p><i>Karty bez hanby</i>${pick > 1 ? `<span class="pick">ZAHRAJ <b>${pick}</b></span>` : ''}</div>`;
  }
  function whiteCard(text, extra, inner) {
    return `<div class="card white ${len(text)} ${extra || ''}"><p>${esc(text)}</p><i>Karty bez hanby</i>${inner || ''}</div>`;
  }

  // Zmenšuje písmo odpovedí, kým sa všetky nezmestia na svoje karty.
  function fitAnswers(el, max, min = 0.7) {
    const over = () => [...el.querySelectorAll('.card.white')].some((c) => {
      const p = c.firstElementChild;
      return p.getBoundingClientRect().bottom > c.getBoundingClientRect().bottom - 3 || p.scrollWidth > p.clientWidth + 1;
    });
    let fs = max;
    el.style.setProperty('--fs', fs);
    while (fs > min && over()) el.style.setProperty('--fs', (fs = Math.round((fs - 0.1) * 10) / 10));
    return !over();
  }

  // Upozornenie pred zavretím opusteného stola.
  let idle = null;
  let idleSkew = 0;
  function idleBar(state) {
    idle = state && state.idle;
    if (state) idleSkew = state.serverNow - Date.now();
    const el = document.getElementById('idleBar');
    el.hidden = !idle;
    if (!idle) return;
    el.firstElementChild.textContent = idle.rounds
      ? 'Ste tu ešte? Ak ani v tomto kole nikto nezahrá, stôl sa zavrie.'
      : `Ste tu ešte? Stôl sa zavrie o ${Math.max(0, Math.ceil((idle.at - Date.now() - idleSkew) / 1000))} s.`;
  }
  setInterval(() => idle && idle.at && idleBar({ idle, serverNow: Date.now() + idleSkew }), 500);

  return { ranking, points, winners, idleBar, fitAnswers, esc, plural, trimDot, cap, blackHTML, blackCard, whiteCard, qrSvg, net };
})();
