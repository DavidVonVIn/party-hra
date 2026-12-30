/*
 * Zobrazenie Obesenca a Čmáranice. Rovnaký kód kreslí telefón, televízor aj spoločný tablet.
 * Kostra sa postaví raz za fázu a potom sa len dopĺňa, aby sa nestrácalo písanie ani plátno.
 */
window.GameUI = (() => {
  'use strict';
  const { esc, plural } = UI;
  const COLORS = ['#17131c', '#ffffff', '#8d8794', '#d81e3a', '#ff8a1f', '#ffd22e', '#35b86b', '#6ab8ff', '#2450c8', '#8a3fd1', '#ff7ab8', '#8a5a34'];
  const NAMES = ['čierna', 'biela', 'sivá', 'červená', 'oranžová', 'žltá', 'zelená', 'svetlomodrá', 'modrá', 'fialová', 'ružová', 'hnedá'];
  const WIDTHS = [6, 14, 34, 80];
  const W = 1600;
  const H = 1200;
  const set = (el, html) => {
    if (el && el._h !== html) {
      el._h = html;
      el.innerHTML = html;
    }
  };

  // ------------------------------------------------------------ balóny
  const BALLOON = ['#d6004f', '#ffd22e', '#6ab8ff', '#45d99a', '#ff8a1f', '#8a3fd1', '#ff9ac4', '#fffdf7', '#2450c8', '#35b86b'];
  function balloons(avatar, lives, errors, state) {
    const left = Math.max(0, lives - errors);
    const drop = state === 'lost' ? 1 : errors / lives;
    const lift = state === 'won' ? 46 : 0;
    const y = state === 'lost' ? 330 : 196 + drop * 74 - lift;
    const cx = 200;
    const spots = Array.from({ length: lives }, (_, i) => {
      const top = Math.ceil(lives / 2);
      const row = i < top ? 0 : 1;
      const n = row ? lives - top : top;
      const k = row ? i - top : i;
      return [cx + (k - (n - 1) / 2) * 62, 52 + row * 66 + Math.abs(k - (n - 1) / 2) * 9 + drop * 50 - lift / 2];
    });
    // praskajú striedavo z krajov, aby zostali v strede
    const order = spots.map((s, i) => [Math.abs(s[0] - cx) + (i % 2) * 5, i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
    const popped = new Set(order.slice(0, lives - left));
    const lastPop = order[lives - left - 1];
    const one = ([x, by], i) => {
      if (popped.has(i)) {
        if (i !== lastPop || state === 'won') return '';
        return `<g class="burst" stroke="#17131c" stroke-width="5" stroke-linecap="round">${[0, 45, 90, 135, 180, 225, 270, 315].map((d) => {
          const r = (d * Math.PI) / 180;
          return `<path d="M${x + Math.cos(r) * 14} ${by + Math.sin(r) * 14}L${x + Math.cos(r) * 28} ${by + Math.sin(r) * 28}"/>`;
        }).join('')}</g>`;
      }
      return `<path d="M${x} ${by + 34}Q${(x + cx) / 2 + 8} ${(by + y) / 2 + 20} ${cx} ${y + 8}" fill="none" stroke="#17131c" stroke-width="2.5"/>
        <path d="M${x - 6} ${by + 40}h12l-6-9z" fill="${BALLOON[i % 10]}" stroke="#17131c" stroke-width="3" stroke-linejoin="round"/>
        <ellipse cx="${x}" cy="${by}" rx="27" ry="33" fill="${BALLOON[i % 10]}" stroke="#17131c" stroke-width="4"/><path d="M${x - 13} ${by - 8}q2-11 11-14" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".8"/>`;
    };
    const face = Avatars.svg(avatar).replace('<svg ', `<svg x="${cx - 48}" y="${y}" width="96" height="108" `);
    return `<svg class="balloons" viewBox="0 0 400 430" role="img" aria-label="Zostáva ${left} z ${lives} balónov">
      <ellipse cx="200" cy="408" rx="150" ry="18" fill="#8a5a34" stroke="#17131c" stroke-width="4"/>
      ${spots.map(one).join('')}${face}
      ${state === 'lost' ? '<path d="M70 408q20-30 44-8q14-40 40-12q18 14 46 10q30 6 48-10q26-26 40 12q26-20 44 8q-120 26-262 0z" fill="#8a5a34" stroke="#17131c" stroke-width="4" stroke-linejoin="round"/>' : ''}</svg>`;
  }

  // Štyri časti šibenice a šesť častí postavičky. Pri kratšej hre pribudnú aj dve naraz.
  function gallows(lives, errors, state) {
    const won = state === 'won';
    const lost = state === 'lost';
    const progress = (n) => Math.round(10 * n / lives);
    const now = progress(errors);
    const part = (n, svg) => {
      if (n > now && !(won && n > 4)) return '';
      const fresh = !won && n > progress(errors - 1);
      return `<g data-part="${n}"${fresh ? ' class="fresh"' : ''}>${svg}</g>`;
    };
    const face = lost ? '<path d="M197 111l12 12m0-12-12 12m30-12 12 12m0-12-12 12M210 142q8-10 16 0"/>'
      : won ? '<path d="M196 120q7-13 14 0m16 0q7-13 14 0m-36 13q14 18 28 0"/>'
      : '<path d="M205 114v7m26-7v7m-24 18q11-8 22 0"/>';
    const label = won ? 'Slovo uhádnuté' : lost ? 'Obesenec na šibenici' : 'Šibenica';
    return `<svg class="gallows" viewBox="0 0 340 360" role="img" aria-label="${label}. Chyby: ${errors} z ${lives}">
      <g stroke="#17131c" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none">
        <rect x="5" y="5" width="330" height="350" rx="26" fill="#fffdf7"/>
        <circle cx="170" cy="177" r="141" fill="${won ? '#bcf5d6' : lost ? '#ffcdc2' : '#d6edff'}" stroke="none"/>
        <path d="M19 324H321M104 337H240"/>
        <path fill="#45d99a" d="M34 324l-8-23 21 12 4-24 13 27 16-8-2 16zm235 0 2-23 13 10 16-27-1 26 16-6-9 20z"/>
        <path d="M68 298V38H267" stroke="#17131c" stroke-width="5" opacity=".18" stroke-dasharray="7 13"/>
        ${part(1, '<path fill="#d78a44" d="M55 321V38h26v283z"/><path d="M69 114v49m0 32v82" stroke="#934c26" stroke-width="4"/><path fill="#edaa5b" d="M38 323l18-36h25l18 36z"/>')}
        ${part(2, '<path fill="#edaa5b" d="M36 25h234v26H36z"/><path d="M105 38h51m90 0h8" stroke="#ae622e" stroke-width="4"/><circle cx="68" cy="38" r="4" fill="#fffdf7" stroke-width="4"/>')}
        ${part(3, '<path fill="#f3b86c" d="M57 110l82-82 14 14-82 82z"/><path d="M70 111h.1M139 42h.1" stroke-width="9"/>')}
        ${!won ? part(4, '<path d="M218 48v77c-32 40 32 40 0 0" stroke-width="10"/><path d="M218 48v77c-32 40 32 40 0 0" stroke="#ffc460" stroke-width="3"/><path fill="#ffb745" d="M206 24h24v30h-24z"/><path d="M217 27v24" stroke-width="4"/>') : ''}
        <g transform="translate(0 ${won ? 32 : 0})" stroke-width="11">
          ${part(6, '<path d="M218 149v82"/>')}
          ${part(7, won ? '<path d="M218 177l-51-45"/>' : '<path d="M218 177l-47 38"/>')}
          ${part(8, won ? '<path d="M218 177l51-45"/>' : '<path d="M218 177l47 38"/>')}
          ${part(9, '<path d="M218 230l-33 56h-11"/>')}
          ${part(10, '<path d="M218 230l33 56h11"/>')}
          ${part(5, `<g transform="rotate(${lost ? 14 : 0} 218 159)"><circle cx="218" cy="121" r="38" fill="#ffd22e" stroke-width="7"/><g stroke-width="6">${face}</g></g>${won ? '' : '<path d="M206 161l24 2" stroke-width="12"/><path d="M206 161l24 2" stroke="#ffc460" stroke-width="5"/>'}`)}
        </g>
        ${won ? '<path d="M142 130l-10-14m5 39-16 1m166-17 13-9m-12 34 15 5" stroke="#008860" stroke-width="8"/>' : ''}
      </g></svg>`;
  }

  // slovo rozdelené na políčka; dlhé slovo sa zmenší, slová sa nelámu v strede
  function cells(list) {
    const words = [[]];
    for (const c of list) {
      if (c.sep === ' ') words.push([]);
      else words[words.length - 1].push(c);
    }
    const longest = Math.max(1, ...words.map((w) => w.length));
    return `<div class="cells" style="--n:${Math.max(6, longest)}" role="img" aria-label="${esc(list.map((c) => c.sep || c.c || '_').join(' '))}">${words
      .map((w) => `<span class="cw">${w.map((c) => (c.sep ? `<i class="dash">${esc(c.sep)}</i>` : `<b class="${c.c ? 'on' : ''} ${c.miss ? 'miss' : ''}">${esc(c.c || '')}</b>`)).join('')}</span>`)
      .join('')}</div>`;
  }

  // ------------------------------------------------------------ plátno
  class Board {
    constructor(canvas, sock, canDraw) {
      this.el = canvas;
      canvas.width = W;
      canvas.height = H;
      this.x = canvas.getContext('2d');
      this.strokes = [];
      this.color = 0;
      this.width = 14;
      this.sock = sock;
      this.paint();
      this.onOp = (op) => this.apply(op);
      this.load = () => sock.emit('draw:get', null, (r) => {
        this.strokes = (r && r.strokes) || [];
        this.paint();
      });
      sock.on('draw:op', this.onOp);
      sock.on('connect', this.load);
      this.load();
      if (canDraw) this.listen();
    }
    destroy() {
      this.sock.off('draw:op', this.onOp);
      this.sock.off('connect', this.load);
      clearInterval(this.timer);
    }
    line(st, from) {
      const c = this.x;
      const p = st.p;
      c.strokeStyle = c.fillStyle = COLORS[st.c] || COLORS[0];
      c.lineWidth = st.w;
      c.lineCap = c.lineJoin = 'round';
      if (p.length === 2) {
        c.beginPath();
        c.arc(p[0], p[1], st.w / 2, 0, 7);
        return c.fill();
      }
      c.beginPath();
      const i0 = Math.max(0, from - 2);
      c.moveTo(p[i0], p[i0 + 1]);
      for (let i = i0 + 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
      c.stroke();
    }
    paint() {
      this.x.fillStyle = '#fff';
      this.x.fillRect(0, 0, W, H);
      for (const s of this.strokes) this.line(s, 0);
    }
    apply(op) {
      if (op.t === 's') {
        const st = { c: op.c, w: op.w, p: [...op.p] };
        this.strokes.push(st);
        this.line(st, 0);
      } else if (op.t === 'p') {
        const st = this.strokes[this.strokes.length - 1];
        if (!st) return;
        const n = st.p.length;
        st.p.push(...op.p);
        this.line(st, n);
      } else if (op.t === 'u' || op.t === 'c') {
        if (op.t === 'u') this.strokes.pop();
        else this.strokes = [];
        this.paint();
      }
    }
    send(op) {
      this.apply(op);
      this.sock.emit('draw:op', op);
    }
    flush() {
      if (!this.buf || !this.buf.length) return;
      this.sock.emit('draw:op', { t: 'p', p: this.buf });
      this.buf = [];
    }
    undo() { this.flush(); if (this.strokes.length) this.send({ t: 'u' }); }
    clear() { this.flush(); if (this.strokes.length) this.send({ t: 'c' }); }
    listen() {
      const el = this.el;
      const at = (e) => {
        const r = el.getBoundingClientRect();
        const lim = (v, m) => Math.max(0, Math.min(m, Math.round(v * m)));
        return [lim((e.clientX - r.left) / r.width, W), lim((e.clientY - r.top) / r.height, H)];
      };
      let id = null;
      let pen = false; // keď sa kreslí perom, dlaň na skle sa ignoruje
      let last = null;
      el.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'pen') pen = true;
        if (id !== null || (pen && e.pointerType === 'touch') || e.button > 0) return;
        e.preventDefault();
        id = e.pointerId;
        try { el.setPointerCapture(id); } catch (x) { /* nič */ }
        last = at(e);
        this.buf = [];
        this.send({ t: 's', c: this.color, w: this.width, p: last });
      });
      el.addEventListener('pointermove', (e) => {
        if (e.pointerId !== id) return;
        const pts = [];
        const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
        for (const v of evs.length ? evs : [e]) {
          const p = at(v);
          if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 4) continue;
          pts.push(...p);
          last = p;
        }
        if (!pts.length) return;
        this.apply({ t: 'p', p: pts });
        this.buf.push(...pts);
        if (this.buf.length > 300) this.flush();
      });
      const up = (e) => {
        if (e.pointerId !== id) return;
        id = null;
        this.flush();
      };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
      this.timer = setInterval(() => this.flush(), 45);
    }
  }

  const tools = () => `<div class="tools"><div class="colors">${COLORS.map((c, i) => `<button type="button" data-c="${i}" style="--c:${c}" class="${i ? '' : 'on'}" aria-label="${i === 1 ? 'Guma (biela)' : NAMES[i]}">${i === 1 ? 'Guma' : ''}</button>`).join('')}</div>
    <div class="tool-row"><div class="widths">${WIDTHS.map((w, i) => `<button type="button" data-w="${w}" class="${w === 14 ? 'on' : ''}" aria-label="Hrúbka ${i + 1}"><i style="--d:${[5, 9, 16, 25][i]}px"></i></button>`).join('')}</div>
    <button type="button" class="btn sm" data-undo>Späť</button><button type="button" class="btn sm" data-clear>Zmazať</button></div></div>`;

  // ------------------------------------------------------------ pomocné kúsky
  const ROWS = ['QWERTZUIOP', 'ASDFGHJKL', 'YXCVBNM'];
  const ACCENTS = ['ÁÄČĎÉÍĽĹŇ', 'ÓÔŔŠŤÚÝŽ'];
  const keys = (accents) => `<div class="keys">${ROWS.concat(accents ? ACCENTS : []).map((r) => `<div>${[...r].map((l) => `<button type="button" data-l="${l}">${l}</button>`).join('')}</div>`).join('')}</div>`;
  const chips = (v, attr) => v.g.players.filter((p) => p.id !== v.g.czarId || attr === 'choose').map((p) => {
    const w = v.who(p.id);
    return `<button type="button" class="pchip" data-${attr}="${esc(p.id)}">${Avatars.svg(w.avatar)}<span>${esc(p.id === v.me ? (v.screen === 'pad' ? w.name : 'Ja') : w.name)}</span></button>`;
  }).join('');
  const nm = (v, id) => (id === v.me && v.screen === 'player' ? 'Ty' : v.who(id).name);
  const timer = (v) => (v.g.deadline && v.screen !== 'tv' ? v.timer(v.g.deadline) : '');
  const bar = (title, sub) => `<div class="status">${title}${sub ? `<small>${sub}</small>` : ''}</div>`;

  function resultText(v) {
    const g = v.g;
    if (g.result.voided) return ['Kolo prepadlo', esc(g.result.reason)];
    const w = g.result.winnerId;
    const lead = esc(nm(v, g.czarId));
    if (g.kind === 'hang') {
      if (g.result.lost) return [g.look === 'balloons' ? 'Spadol do bahna!' : 'Obesenec visí!', `Slovo nikto neuhádol, 5 bodov: ${lead}.`];
      return [w ? `Uhádnuté! ${esc(nm(v, w))}: +5 bodov` : 'Uhádnuté!', g.errors > 1 ? `Autor ${lead} má ${plural(Math.floor(g.errors / 2), 'bod', 'body', 'body')} za vaše chyby: ${Math.floor(g.errors / 2)}.` : 'Ľahké slovo, autor je bez bodu.'];
    }
    if (!w) return ['Nikto neuhádol', 'Čas vypršal, body nemá nikto.'];
    const n = (g.result.solvers || []).length;
    return [`${n > 1 ? 'Najrýchlejšie' : 'Uhádnuté'}: ${esc(nm(v, w))}`, `Uhádli: ${n}. Maliar: ${lead}.`];
  }
  const nextBtn = (v) => (v.g.isLeader || v.host ? '<button type="button" class="btn primary sm" data-act="next">Ďalšie kolo</button>' : '');
  const skipBtn = (v) => (v.g.isLeader || v.host ? '<button type="button" class="linkbtn" data-act="skip">Preskočiť kolo</button>' : '');

  // ------------------------------------------------------------ Obesenec
  const hang = {
    key: (v) => [v.g.phase, v.g.round, v.g.isLeader, v.host].join(),
    build(v) {
      const g = v.g;
      const ctl = v.screen !== 'tv';
      if (g.phase === 'word') {
        if (g.isLeader && ctl) {
          return `<form class="g-form" data-form="word">${bar('Vymysli slovo', 'Ostatní ho nevidia. Môže to byť aj viac slov.')}
            <input name="word" maxlength="40" placeholder="Tajné slovo" autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="off" required aria-label="Tajné slovo">
            <input name="hint" maxlength="40" placeholder="Nápoveda (nepovinná), napr. zviera" autocomplete="off" aria-label="Nápoveda">
            <div class="modal-actions"><button type="button" class="btn ghost" data-suggest>Navrhni slovo</button><button class="btn primary">Hotovo</button></div>${skipBtn(v)}</form>`;
        }
        return `<div class="g-wait"><div class="scene" data-p="scene"></div>${bar(esc(nm(v, g.czarId)) + ' vymýšľa slovo', 'Chvíľu strpenia, možno hľadá pravopis.')}${ctl ? skipBtn(v) : ''}</div>`;
      }
      const lead = g.isLeader && ctl;
      const live = g.mode === 'live';
      return `<div class="g-hang ${lead ? 'is-lead' : ''}"><div class="scene" data-p="scene"></div>
        <div class="g-side"><div class="g-head" data-p="head"></div><div data-p="cells"></div><div class="used" data-p="used"></div>
        ${ctl && g.phase === 'guess' && g.inGame && (live ? lead : !lead) ? `<div data-p="pad">${keys(g.accents)}
          ${live ? `<div class="award"><b>Kto uhádol celé slovo?</b><div class="pchips">${chips(v, 'award')}</div><button type="button" class="btn ghost sm" data-act="miss">Zlé celé slovo (chyba)</button></div>`
            : '<form class="g-line" data-form="solve"><input name="text" maxlength="40" placeholder="Viem celé slovo…" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="send" aria-label="Celé slovo"><button class="btn primary">Hádať</button></form>'}</div>` : ''}
        <div class="g-act" data-p="act"></div></div></div>`;
    },
    patch(v, p) {
      const g = v.g;
      const over = g.phase === 'result';
      const st = !over || g.result.voided ? '' : g.result.lost ? 'lost' : 'won';
      set(p('scene'), g.look === 'balloons' ? balloons(v.who(g.czarId).avatar, g.lives, g.errors, st) : gallows(g.lives, g.errors, st));
      set(p('cells'), g.cells.length ? cells(g.cells) : '');
      let t;
      if (over) t = resultText(v);
      else {
        const left = g.lives - g.errors;
        const l = g.last;
        const by = l && l.by ? esc(nm(v, l.by)) + ': ' : '';
        const sub = !l ? (g.hint ? '' : 'Prvé písmeno je na vás.') : l.kind === 'word' ? `${by}${l.ok ? 'uhádnuté' : 'zlé slovo'}` : l.letter ? `${by}${esc(l.letter)} ${l.ok ? 'tam je' : 'tam nie je'}${l.repeat ? ' (už padlo)' : ''}` : `${by}vedľa${l.repeat ? ', a už to raz padlo' : ''}`;
        const title = g.turnId ? (g.turnId === v.me && v.screen === 'player' ? 'Hádaš ty' : 'Háda ' + esc(v.who(g.turnId).name)) : g.look === 'balloons' ? `${left} ${plural(left, 'balón', 'balóny', 'balónov')}` : `Ešte ${left} ${plural(left, 'chyba', 'chyby', 'chýb')}`;
        t = [title, [g.hint ? `Nápoveda: <b>${esc(g.hint)}</b>` : '', sub].filter(Boolean).join(' · ')];
        if (g.mode === 'live' && !g.isLeader && !l && !g.hint) t[1] = 'Hádajte nahlas!';
      }
      set(p('head'), bar(t[0], t[1]) + timer(v));
      set(p('used'), g.misses && g.misses.length ? `<span>Vedľa:</span> ${g.misses.map((x) => `<s>${esc(x)}</s>`).join('')}` : !g.misses && !over ? '<span>Použité písmená sa neukazujú. Pamätajte si ich!</span>' : '');
      const pad = p('pad');
      if (pad) {
        pad.querySelectorAll('[data-l]').forEach((b) => {
          const l = b.dataset.l;
          const hit = g.hits.includes(l);
          const miss = !!(g.showUsed && g.misses && g.misses.includes(l));
          b.className = !g.showUsed ? '' : hit ? 'hit' : miss ? 'miss' : '';
          b.disabled = !g.canGuess && g.mode === 'app' ? true : g.showUsed && (hit || miss);
        });
      }
      set(p('act'), v.screen === 'tv' ? '' : over ? nextBtn(v) : `${g.isLeader && g.word ? `<p class="secret">Tvoje slovo: <b>${esc(g.word)}</b></p>` : ''}${skipBtn(v)}`);
    },
  };

  // ------------------------------------------------------------ Čmáranica
  const draw = {
    key: (v) => [v.g.phase, v.g.round, v.g.isLeader, v.host].join(),
    build(v) {
      const g = v.g;
      const ctl = v.screen !== 'tv';
      if (g.phase === 'pick') {
        if (g.isLeader && ctl) {
          const inner = `<div class="g-head">${bar('Čo nakreslíš?', 'Vyber jedno slovo.')}${timer(v)}</div>
            <div class="choices">${g.choices.map((w, i) => `<button type="button" class="btn big" data-choice="${i}">${esc(w)}</button>`).join('')}</div>
            ${g.ownWord ? '<form class="g-line" data-form="word"><input name="word" maxlength="30" placeholder="alebo vlastné slovo…" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="Vlastné slovo"><button class="btn">Kresliť</button></form>' : ''}${skipBtn(v)}`;
          if (v.screen === 'pad') return `<div class="g-form cover">${Avatars.svg(v.who(g.czarId).avatar)}<h1>Kreslí ${esc(v.who(g.czarId).name)}</h1><p>Podajte tablet. Ostatní sa nepozerajú!</p><button type="button" class="btn primary big" data-uncover>Som to ja, ukáž slová</button></div><div class="g-form" hidden>${inner}</div>`;
          return `<div class="g-form">${inner}${v.pads ? '<p class="hint-line">Slovo môžeš vybrať aj na spoločnom tablete.</p>' : ''}</div>`;
        }
        return `<div class="g-wait"><div class="scene pencil">${Avatars.svg(v.who(g.czarId).avatar)}</div>${bar(`Kreslí ${esc(nm(v, g.czarId))}`, 'Práve si vyberá slovo.')}${ctl ? skipBtn(v) : ''}</div>`;
      }
      const lead = g.isLeader && ctl && g.phase === 'draw';
      return `<div class="g-draw ${lead ? 'is-lead' : ''}"><div class="paper"><canvas></canvas></div>
        <div class="g-side"><div class="g-head" data-p="head"></div>${lead ? tools() : '<div data-p="cells"></div>'}
        ${lead && g.mode === 'live' ? `<div class="award"><b>Kto uhádol?</b><div class="pchips">${chips(v, 'award')}</div></div>` : ''}
        ${ctl && !lead && g.phase === 'draw' && g.mode === 'app' && g.inGame ? '<form class="g-line" data-form="guess"><input class="guess-in" name="text" maxlength="40" placeholder="Čo to je?" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="send" aria-label="Tvoj tip"><button class="btn primary">Hádať</button></form>' : ''}
        <div class="tips" data-p="tips" aria-live="polite"></div><div class="g-act" data-p="act"></div></div></div>`;
    },
    patch(v, p, el) {
      const g = v.g;
      if (g.phase === 'pick') return;
      const over = g.phase === 'result';
      const lead = g.isLeader && v.screen !== 'tv' && !over;
      let t;
      if (over) t = resultText(v);
      else if (lead) t = [`<button type="button" class="word-btn" data-hide>${v.hideWord ? 'Ukázať slovo' : esc(g.word)}</button>`, g.mode === 'live' ? 'Kto uhádne, na toho ťukni.' : 'Písmená a čísla nekresli. Ťuknutím slovo skryješ.'];
      else if (g.solvedByMe) t = ['Máš to!', 'Neprezrádzaj, ostatní ešte hádajú.'];
      else t = [`Kreslí ${esc(nm(v, g.czarId))}`, g.mode === 'live' ? 'Hádajte nahlas!' : v.screen === 'tv' ? 'Tipy píšte v telefóne.' : ''];
      set(p('head'), bar(t[0], t[1]) + timer(v));
      set(p('cells'), g.word && !over ? cells([...g.word].map((c) => (/[\p{L}\p{N}]/u.test(c) ? { c: c.toUpperCase() } : { sep: c }))) : cells(g.cells));
      const f = el.querySelector('[data-form=guess]');
      if (f) f.hidden = !g.canGuess;
      set(p('tips'), over ? '' : [...g.guesses].reverse().slice(0, v.screen === 'tv' ? 9 : 6).map((x) => `<span class="tip ${x.ok ? 'ok' : ''}">${Avatars.svg(v.who(x.pid).avatar)}<b>${esc(nm(v, x.pid))}</b> ${x.ok ? 'to má!' : esc(x.text)}</span>`).join(''));
      set(p('act'), v.screen === 'tv' ? '' : over ? nextBtn(v) : skipBtn(v));
    },
  };

  const MODS = { hang, draw };
  const LIVE = {}; // hry s vlastnou scénou, napr. minigolf

  function choose(v) {
    const role = v.g.kind === 'draw' ? 'maliar' : 'autor slova';
    if (v.host && v.screen !== 'tv') return `<div class="g-form">${bar(`Kto bude ${role}?`, 'Môže to byť aj niekto, kto už bol.')}<div class="pchips">${chips(v, 'choose')}</div><button type="button" class="btn" data-random>Nech rozhodne náhoda</button></div>`;
    return `<div class="g-wait">${bar(`Kto bude ${role}?`, 'Vyberá hostiteľ.')}</div>`;
  }

  // ------------------------------------------------------------ vstup
  function render(el, v) {
    const g = v.g;
    if (LIVE[g.kind]) {
      el._v = v;
      wire(el);
      if (el._key !== g.kind) {
        if (el._board) el._board.destroy();
        el._key = g.kind;
        el._h = null;
        el._board = LIVE[g.kind](el, v);
      }
      return el._board.update(v);
    }
    const mod = MODS[g.kind];
    if (g.phase === 'choose') {
      if (el._board) el._board.destroy();
      el._board = null;
      el._key = 'choose';
      wire(el);
      el._v = v;
      return set(el, choose(v));
    }
    const key = v.screen + g.kind + mod.key(v);
    v.hideWord = el._key === key && el._hide;
    el._v = v;
    wire(el);
    if (el._key !== key) {
      if (el._board) el._board.destroy();
      el._board = null;
      el._hide = false;
      el._key = key;
      el._h = null;
      el.innerHTML = mod.build(v);
      const c = el.querySelector('canvas');
      if (c) el._board = new Board(c, v.sock, el.querySelector('.tools'));
    }
    mod.patch(v, (n) => el.querySelector(`[data-p="${n}"]`), el);
  }

  function clear(el) {
    if (el._board) el._board.destroy();
    el._board = el._key = el._h = null;
    el.innerHTML = '';
  }

  function wire(el) {
    if (el._wired) return;
    el._wired = true;
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      const v = el._v;
      if (!b || b.disabled || !v) return;
      const d = b.dataset;
      if (d.l) v.act('letter', { letter: d.l });
      else if (d.act) v.act(d.act, {});
      else if (d.award) v.act('award', { playerId: d.award });
      else if (d.choose) v.act('choose', { playerId: d.choose });
      else if ('random' in d) {
        const on = v.g.players.filter((p) => v.who(p.id).online !== false);
        v.act('choose', { playerId: on[Math.floor(Math.random() * on.length)].id });
      } else if (d.choice) v.act('word', { index: Number(d.choice) });
      else if ('uncover' in d) {
        el.querySelector('.cover').hidden = true;
        el.querySelector('.cover + .g-form').hidden = false;
      } else if ('suggest' in d) {
        const r = await v.act('suggest', {});
        const f = b.form;
        if (r && r.word) {
          f.elements.word.value = r.word;
          f.elements.hint.value = r.hint;
        }
      } else if ('hide' in d) {
        el._hide = !el._hide;
        render(el, v);
      } else if (el._board && (d.c || d.w)) {
        if (d.c) el._board.color = Number(d.c);
        else el._board.width = Number(d.w);
        b.parentNode.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      } else if ('undo' in d) el._board.undo();
      else if ('clear' in d) el._board.clear();
    });
    el.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const v = el._v;
      const kind = f.dataset.form;
      if (kind === 'word') return v.act('word', { word: f.elements.word.value, hint: f.elements.hint ? f.elements.hint.value : '' });
      const i = f.elements.text;
      const text = i.value.trim();
      if (!text) return;
      i.value = '';
      const r = await v.act(kind, { text });
      if (r && r.close) v.say('Blízko! „' + text + '“ je skoro ono.', 'good');
      else if (r && r.ok && r.hit === false) v.say('To nie je ono.', 'bad');
    });
  }

  // obrázky do zoznamu hier
  const art = {
    hangman: () => `<div class="game-art">${gallows(10, 10, 'lost')}</div>`,
    draw: () => '<div class="game-art"><svg viewBox="0 0 400 300" aria-hidden="true"><rect x="26" y="20" width="330" height="246" rx="16" fill="#fffdf7" stroke="#17131c" stroke-width="7" transform="rotate(-3 190 140)"/><path d="M92 214q-22-86 56-92q18-52 74-30q66 4 64 66q46 54-18 60z" fill="none" stroke="#2450c8" stroke-width="13" stroke-linejoin="round"/><path d="M130 226l-14 26M184 226l-10 28M238 226l-8 26" stroke="#6ab8ff" stroke-width="13" stroke-linecap="round"/><path d="M262 236l84-128 28 18-84 128-34 14z" fill="#ffd22e" stroke="#17131c" stroke-width="7" stroke-linejoin="round"/></svg></div>',
  };

  art.golf = () => '<div class="game-art"><svg viewBox="0 0 400 300" aria-hidden="true"><path d="M40 236l70-108h180l70 108z" fill="#35b070" stroke="#17131c" stroke-width="7" stroke-linejoin="round"/><path d="M40 236h320v26H40z" fill="#8a3527" stroke="#17131c" stroke-width="7" stroke-linejoin="round"/><path d="M110 128h180l-3-15H113z" fill="#d05a41" stroke="#17131c" stroke-width="6" stroke-linejoin="round"/><ellipse cx="238" cy="160" rx="24" ry="9" fill="#17131c"/><path d="M238 160V34" stroke="#17131c" stroke-width="9" stroke-linecap="round"/><path d="M240 36l74 25-74 25z" fill="#e6194f" stroke="#17131c" stroke-width="7" stroke-linejoin="round"/><path d="M152 206q34-10 62-34" fill="none" stroke="#fffdf7" stroke-width="6" stroke-dasharray="3 13" stroke-linecap="round"/><circle cx="132" cy="204" r="21" fill="#fff" stroke="#17131c" stroke-width="7"/><path d="M114 208q18 8 36 0" fill="none" stroke="#e6194f" stroke-width="6"/></svg></div>';
  const extend = (kind, make) => (LIVE[kind] = make);

  return { render, clear, art, balloons, extend };
})();
