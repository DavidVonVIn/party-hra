/*
 * Minigolf: ovládanie a ukazovatele okolo 3D scény. Samotné kreslenie je vo view.js,
 * načíta sa až pri prvej jamke, aby ostatné hry neťahali 3D knižnicu.
 */
(() => {
  'use strict';
  const { esc, plural } = UI;
  const ICON = {
    map: '<svg viewBox="0 0 24 24"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z M9 4v14 M15 6v14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>',
    free: '<svg viewBox="0 0 24 24"><path d="M3 8h10v9H3z M13 11l7-4v11l-7-4" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round"/><circle cx="6" cy="5" r="2" fill="currentColor"/><circle cx="11" cy="5" r="2" fill="currentColor"/></svg>',
    left: '<svg viewBox="0 0 24 24"><path d="M9 5L4 10l5 5M4 10h9a7 7 0 0 1 7 7v2" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    right: '<svg viewBox="0 0 24 24"><path d="M15 5l5 5-5 5M20 10h-9a7 7 0 0 0-7 7v2" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    ball: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M4 10.5q8 4 16 0M4.6 14.5q7.4 3.6 14.8 0" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>',
    aim: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  };
  const set = (el, html) => {
    if (el._h !== html) {
      el._h = html;
      el.innerHTML = html;
    }
  };
  const hits = (n) => `${n} ${plural(n, 'úder', 'údery', 'úderov')}`;
  // slovné hodnotenie jamky
  function word(n, par) {
    if (n === 1) return 'Eso!';
    return { '-3': 'Albatros!', '-2': 'Eagle!', '-1': 'Birdie!', 0: 'Par', 1: 'Bogey', 2: 'Dvojitý bogey' }[n - par] || (n < par ? 'Neskutočné!' : 'Konečne v jamke');
  }
  const signed = (n) => (n > 0 ? '+' + n : n < 0 ? '−' + -n : '0');

  class Golf {
    constructor(el, v) {
      this.el = el;
      this.v = v;
      this.tv = v.screen === 'tv';
      el.innerHTML = `<div class="golf ${this.tv ? 'big' : ''}"><canvas aria-label="Minigolfová dráha"></canvas><div class="gl-tags" aria-hidden="true"></div>${this.tv ? '' : '<div class="gl-arrow" hidden aria-hidden="true"><i></i><svg viewBox="0 0 24 24"><path d="M7 21V4l11 4.5L7 13" fill="#e6194f" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/></svg></div>'}
        <div class="gl-top"><div class="gl-hole"></div><div class="gl-time"></div></div>
        <div class="gl-players"></div>
        ${this.tv ? '' : `<div class="gl-tools"><button type="button" data-gl="ball" aria-label="Zmeniť loptičku" title="Zmeniť loptičku (B)">${ICON.ball}</button><button type="button" data-gl="free" aria-label="Voľná kamera" title="Voľná kamera (F)">${ICON.free}</button><button type="button" data-gl="map" aria-label="Ukázať celú jamku" title="Celá jamka (M)">${ICON.map}</button><button type="button" data-gl="face" aria-label="Späť k loptičke, pohľad k jamke" title="Späť k loptičke">${ICON.aim}</button></div>`}
        <div class="gl-foot"><div class="gl-watch"></div><div class="gl-me"></div><div class="gl-hint" role="status"></div></div>
        <div class="gl-power" hidden><i></i><b></b></div>
        <div class="gl-word" aria-live="polite"></div>
        <div class="gl-look" hidden></div>
        <div class="gl-result" hidden></div>
        <div class="gl-load"><b>Pripravujem ihrisko…</b></div></div>`;
      this.q = (s) => el.querySelector(s);
      this.canvas = this.q('canvas');
      this.pts = new Map();
      this.drag = null;
      this.swing = null;
      this.charge = null;
      this.onShots = (m) => this.packet(m);
      this.early = [];
      v.sock.on('golf:s', this.onShots);
      this.controls();
      this.load();
    }

    async load() {
      try {
        const { GolfView } = await import('/golf/view.js');
        if (this.dead) return;
        this.view = new GolfView(this.canvas, {
          screen: this.v.screen,
          tags: this.q('.gl-tags'),
          arrow: this.q('.gl-arrow'),
          svg: Avatars.svg,
          esc,
          onEvent: (e) => this.event(e),
        });
        this.q('.gl-load').hidden = true;
        this.update(this.v);
        for (const m of this.early.splice(0)) this.packet(m);
      } catch (e) {
        console.error(e);
        if (!this.dead) this.q('.gl-load').innerHTML = `<b>3D sa nepodarilo spustiť.</b><p>${this.tv ? 'Skús hru otvoriť v inom prehliadači.' : 'Skontroluj, či má prehliadač zapnuté WebGL, alebo skús iný (Chrome, Safari).'}</p>`;
      }
    }

    destroy() {
      this.dead = true;
      this.v.sock.off('golf:s', this.onShots);
      document.removeEventListener('keydown', this.kd);
      document.removeEventListener('keyup', this.ku);
      document.removeEventListener('pointerlockchange', this.onLock);
      window.removeEventListener('blur', this.onBlur);
      this.el.removeEventListener('click', this.onTool);
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
      clearTimeout(this.hop);
      clearInterval(this.beat);
      if (this.view) this.view.destroy();
    }

    // ---------------------------------------------------------- údaje
    get g() { return this.v.g; }
    get mine() { return this.g.players.find((p) => p.id === this.v.me) || null; }
    /** môžem práve odpáliť? */
    get ready() {
      const m = this.mine;
      return !this.tv && this.g.phase === 'play' && !!m && m.state === 'play' && m.rest && !this.sent;
    }

    update(v) {
      this.v = v;
      const g = v.g;
      const w = this.view;
      if (w) {
        const fresh = w.setHole(g.hole.map, g.hole.i, g.moon);
        if (fresh) {
          this.stopAim();
          this.watched = false;
          clearTimeout(this.hop);
          this.hop = null;
          this.q('.gl-look').hidden = true;
          this.toMap(false);
        }
        if (g.time !== null) w.sync(g.time);
        w.setPlayers(g.players.map((p) => ({ ...p, ...v.who(p.id), id: p.id, n: p.n })), v.me);
        // moja uložená loptička
        const m = this.mine;
        const look = GolfBalls.read();
        if (m && look && !this.dressed && (look.c !== m.c || look.s !== m.s)) v.act('ball', look);
        if (m) this.dressed = true;
        // po zastavení sa kamera otočí k ceste
        if (m && m.rest && this.rolling) {
          this.rolling = false;
          if (m.strokes) setTimeout(() => this.view && !this.dead && !this.charge && this.view.face(), 350);
        }
        if (m && !m.rest) this.rolling = true;
        if (m && m.state !== 'play' && w.mode === 'ball' && g.phase === 'play' && !this.watched) {
          this.watched = true;
          setTimeout(() => this.view && !this.dead && this.mine && this.mine.state !== 'play' && this.view.mode === 'ball' && this.spectate(1), 1700);
        }
        if (m && m.state === 'play' && this.watched) {
          this.watched = false;
          this.toMap(false);
        }
        if (!m && !this.tv && w.mode === 'ball' && !this.watched) {
          this.watched = true;
          this.spectate(1);
        }
        this.keepWatching();
      }
      this.hud();
      this.result();
    }

    packet(m) {
      if (!this.view) {
        this.early.push(m);
        return;
      }
      if (m.r !== this.g.round) return;
      this.view.push(m);
    }

    // čo práve vidno na obrazovke: zvuky, vibrácie, nápisy
    event(e) {
      const [k, n] = e;
      const me = this.mine;
      const my = me && me.n === n;
      const snd = this.v.snd || (() => {});
      const near = my || this.tv ? 1 : 0.35;
      if (k === 'w') snd('wall', near * Math.min(1, e[2] / 7));
      else if (k === 'u') snd('bump', near);
      else if (k === 'b') {
        snd('ball', 1 * Math.min(1, 0.3 + e[3] / 7));
        if (me && (e[1] === me.n || e[2] === me.n) && navigator.vibrate) navigator.vibrate(30);
      } else if (k === 'p') snd('pipe', near);
      else if (k === 'j') snd('boing', near);
      else if (k === 'g') snd('gun', near);
      else if (k === 'i') {
        snd('hole', my ? 1 : 0.4);
        const p = this.g.players.find((x) => x.n === n);
        if (my) this.say(word(e[2], this.g.hole.par), hits(e[2]), e[2] <= this.g.hole.par ? 'good' : '');
        else if (p && (this.tv || e[2] === 1)) this.say(`${this.v.who(p.id).name}: ${word(e[2], this.g.hole.par)}`, hits(e[2]), 'good');
      } else if (k === 'o') {
        snd('splash', near);
        if (my) this.say({ candy: 'Do čokolády!', more: 'Žblnk!', tatry: 'Mimo dráhy!', vesmir: 'Stratená vo vesmíre!', salas: 'Mimo dráhy!', klasika: 'Mimo dráhy!', oly: 'Mimo trate!', vianoce: 'Zapadla do snehu!', hrad: 'Do priekopy!', scifi: 'Spojenie stratené!', telo: { 'Žalúdok': 'Strávila ťa kyselina!' }[this.g.hole.name] || 'Vypľuté!' }[this.g.hole.map], e[2] ? `Trest +${e[2]}` : 'Bez trestu, zhodil ťa súper', 'bad');
      } else if (k === 'm' && my) this.say('Došli údery', 'Jamka sa ti nepodarila', 'bad');
    }

    say(big, small, kind) {
      const w = this.q('.gl-word');
      w.innerHTML = `<div class="${kind || ''}"><b>${esc(big)}</b><span>${esc(small || '')}</span></div>`;
      clearTimeout(this.sayT);
      this.sayT = setTimeout(() => (w.innerHTML = ''), 2100);
    }

    hud() {
      const g = this.g;
      const v = this.v;
      const m = this.mine;
      const map = (window.GolfMaps.find((x) => x.id === g.hole.map) || {}).name || '';
      set(this.q('.gl-hole'), `<b>${esc(g.hole.name)}</b><span>${this.tv ? `${esc(map)} · ` : ''}Jamka ${g.round} z ${g.total} · par ${g.hole.par}</span>`);
      set(this.q('.gl-time'), !this.tv && g.deadline && g.phase === 'play' ? v.timer(g.deadline) : '');
      const seat = (p) => {
        const w = v.who(p.id);
        const st = p.state === 'in' ? 'done' : p.state === 'max' ? 'fail' : !p.rest ? 'roll' : '';
        return `<span data-n="${p.n}" class="gl-p ${st} ${p.id === v.me ? 'me' : ''} ${w.online === false ? 'off' : ''}" style="--c:${GolfBalls.COLORS[p.c]}" title="${esc(w.name)}">${Avatars.svg(w.avatar)}<b>${p.state === 'in' ? '✓ ' : p.state === 'max' ? '✗ ' : ''}${p.strokes}</b></span>`;
      };
      // na telefóne len ostatní, poradie: kto ešte hrá, je vpredu
      set(this.q('.gl-players'), this.tv || g.players.length < 2 || g.phase !== 'play' ? '' : [...g.players].sort((a, b) => (a.state === 'play' ? 0 : 1) - (b.state === 'play' ? 0 : 1)).map(seat).join(''));
      if (this.tv) return;
      set(this.q('.gl-me'), m && g.phase === 'play' ? (m.state === 'play' ? `Úder <b>${m.strokes + (m.rest ? 1 : 0)}</b>${g.limit ? ` z ${g.limit}` : ''}` : m.state === 'in' ? `V jamke na <b>${hits(m.strokes)}</b>` : 'Limit úderov') : '');
      const on = this.view && this.idle && this.view.mode === 'ball' && g.players.find((p) => p.n === this.view.follow);
      const w = on && v.who(on.id);
      set(this.q('.gl-watch'), on ? `${this.actors.length > 1 ? `<button type="button" data-gl="prev" aria-label="Predošlý hráč">‹</button>` : ''}<span>${Avatars.svg(w.avatar)}<span><b>${esc(w.name)}</b><small>${on.state === 'play' ? `úder ${on.strokes + (on.rest ? 1 : 0)}` : on.state === 'in' ? `v jamke na ${hits(on.strokes)}` : 'limit úderov'}</small></span></span>${this.actors.length > 1 ? `<button type="button" data-gl="next" aria-label="Ďalší hráč">›</button>` : ''}` : '');
      this.hint();
    }

    hint() {
      const g = this.g;
      const m = this.mine;
      let t = '';
      let extra = '';
      if (g.phase === 'play' && this.view && this.view.mode === 'free') t = matchMedia('(pointer: coarse)').matches ? 'Voľná kamera: ťahom sa posúvaš, dvoma prstami otáčaš a približuješ.' : 'Voľná kamera: myšou sa pozeráš, W A S D pohyb, Q a E výška, F späť k loptičke.';
      else if (g.phase === 'play' && this.ready && this.view && this.view.mode === 'map') t = 'Ťukni do mapy a si späť pri loptičke.';
      else if (g.phase === 'play' && m && m.state === 'play') {
        if (m.rest && !m.strokes && g.round === 1) t = matchMedia('(pointer: coarse)').matches ? 'Chyť loptičku, potiahni dozadu a pusti. Ťahom vedľa nej otáčaš kameru.' : this.locked ? 'Myšou sa pozeráš. Podrž ľavé tlačidlo, potiahni k sebe a pusti. Letí tam, kam sa pozeráš.' : 'Klikni do ihriska a hraj myšou: podrž ľavé tlačidlo, potiahni k sebe a pusti.';
      } else if (g.phase === 'play' && m) {
        const left = g.players.filter((p) => p.state === 'play' && this.v.who(p.id).online !== false).length;
        t = !left ? '' : this.view && this.view.mode === 'ball' && this.actors.length > 1 ? `Ešte hrá: ${left}. ${matchMedia('(pointer: coarse)').matches ? 'Ťuknutím' : 'Kliknutím'} prepneš na ďalšieho.` : `Ešte hrá: ${left}.`;
        if (left && this.v.host) extra = `<button type="button" class="btn sm" data-gl="end">${this.sure ? 'Naozaj ukončiť jamku?' : 'Už nečakať'}</button>`;
      } else if (g.phase === 'play') t = 'Pozeráš sa. Pridáš sa v ďalšej hre.';
      if (!t && this.locked && g.phase === 'play') t = 'Esc uvoľní myš · M mapa · F voľná kamera · Enter chat';
      set(this.q('.gl-hint'), t && `${t}${extra}`);
      if (this.view) this.view.ready = this.ready && !this.aim;
    }

    result() {
      const g = this.g;
      const el = this.q('.gl-result');
      if (g.phase !== 'result') {
        el.hidden = true;
        el._h = null;
        return;
      }
      this.stopAim();
      this.q('.gl-look').hidden = true;
      if (this.locked) document.exitPointerLock(); // na tlačidlá treba kurzor
      const v = this.v;
      const r = g.result;
      if (r.voided) {
        set(el, `<div class="gl-card"><h2>Jamka preskočená</h2><p>${esc(r.reason)}</p>${this.next()}</div>`);
        el.hidden = false;
        return;
      }
      const par = g.hole.par;
      const best = Math.min(...r.rows.filter((x) => x.ok).map((x) => x.n), 99);
      const rank = [...g.players].sort((a, b) => a.score - b.score);
      const pos = (p) => rank.findIndex((x) => x.score === p.score) + 1;
      set(el, `<div class="gl-card"><h2>Jamka ${g.round} z ${g.total}</h2><div class="gl-rows ${rank.length > 10 ? 'two' : ''}">${rank.map((p) => {
        const w = v.who(p.id);
        const x = r.rows.find((y) => y.id === p.id) || { n: '–', late: true };
        return `<div class="gl-row ${p.id === v.me ? 'me' : ''} ${x.ok && x.n === best ? 'top' : ''}"><i>${pos(p)}.</i>${Avatars.svg(w.avatar)}<span><b>${esc(w.name)}</b><small>${x.ok ? word(x.n, par).replace('!', '') : x.late ? 'práve prišiel(a)' : 'nedohral(a)'}</small></span><em>${x.ok || x.late ? '' : '✗ '}${x.n}</em><strong>${p.score}</strong></div>`;
      }).join('')}</div><div class="gl-legend"><span>úderov na jamke</span><span>spolu</span></div>${this.next()}</div>`);
      el.hidden = false;
    }
    next() {
      const g = this.g;
      const last = g.round >= g.total;
      if (this.tv) return `<p class="gl-next">${last ? 'O chvíľu konečné poradie.' : 'O chvíľu ďalšia jamka.'}</p>`;
      return this.v.host ? `<button type="button" class="btn primary" data-act="next">${last ? 'Konečné poradie' : 'Ďalšia jamka'}</button>${last ? '' : '<button type="button" class="linkbtn" data-gl="stop">Ukončiť celú hru</button>'}` : `<p class="gl-next">${last ? 'O chvíľu konečné poradie.' : 'O chvíľu ďalšia jamka.'}</p>`;
    }

    // ---------------------------------------------------------- mierenie a kamera
    // Telefón: chytíš loptičku a ťaháš ako prak, ťah vedľa nej otáča kameru, dva prsty približujú.
    // Počítač: klik chytí myš, pohybom sa obzeráš; podržíš ľavé tlačidlo, potiahneš a pustíš. Letí tam, kam sa pozeráš.
    controls() {
      if (this.tv) return;
      const c = this.canvas;
      const DEAD = 12;
      const FULL = 260; // koľko bodov ťahu myšou je plná sila
      this.pull = (p) => {
        const dx = p.x - p.sx;
        const dy = p.y - p.sy;
        const v = Math.max(0, Math.min(1, (Math.hypot(dx, dy) - DEAD) / (p.max - DEAD)));
        // obraz je sklonený, preto sa zvislý ťah prepočíta na dĺžku po zemi
        const down = dy / Math.max(0.35, Math.sin(this.view.pitch));
        const y = this.view.yaw;
        return { p: v, a: Math.atan2(Math.sin(y) * down - Math.cos(y) * dx, Math.cos(y) * down + Math.sin(y) * dx) };
      };
      c.addEventListener('contextmenu', (e) => e.preventDefault());
      c.addEventListener('pointerdown', (e) => {
        if (!this.view) return;
        e.preventDefault();
        if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
        this.view.intro = 0;
        const mouse = e.pointerType === 'mouse';
        if (mouse) {
          this.lastMouse = [e.clientX, e.clientY];
          if (this.idle && this.view.mode === 'ball' && (e.button === 0 || e.button === 2)) this.spectate(e.button === 0 ? 1 : -1);
          if (e.button === 0) {
            if (!this.locked && c.requestPointerLock && this.g.phase === 'play') {
              try {
                const r = c.requestPointerLock();
                if (r && r.catch) r.catch(() => {});
              } catch (x) { /* bez zamknutia sa hrá obyčajným ťahaním */ }
            }
            if (this.ready && this.view.mode === 'map') this.toMap(false);
            else if (this.ready && this.view.mode === 'ball') this.swing = { y: 0 };
            else if (!this.locked) this.looking = true;
          } else if (this.swing) this.stopAim();
          else this.looking = true;
          if (!this.locked) try { c.setPointerCapture(e.pointerId); } catch (x) { /* nič */ }
          return;
        }
        try { c.setPointerCapture(e.pointerId); } catch (x) { /* nič */ }
        const r = c.getBoundingClientRect();
        const room = Math.max(80, window.innerHeight - e.clientY - 14);
        const p = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, max: Math.min(room, Math.max(120, Math.min(220, Math.min(r.width, r.height) * 0.42))) };
        this.pts.set(e.pointerId, p);
        const ball = this.view.myBall();
        const near = ball && Math.hypot(ball[0] - (e.clientX - r.left), ball[1] - (e.clientY - r.top)) < 84;
        if (this.pts.size === 1 && this.ready && this.view.mode === 'ball' && near) this.drag = e.pointerId;
        else this.stopAim();
      });
      c.addEventListener('pointermove', (e) => {
        if (!this.view) return;
        if (e.pointerType === 'mouse') {
          let dx = e.movementX || 0;
          let dy = e.movementY || 0;
          if (!this.locked) {
            if (!this.lastMouse) this.lastMouse = [e.clientX, e.clientY];
            dx = e.clientX - this.lastMouse[0];
            dy = e.clientY - this.lastMouse[1];
            this.lastMouse = [e.clientX, e.clientY];
          }
          // niektoré prehliadače po zamknutí pošlú jeden obrovský skok
          if (Math.abs(dx) > 300 || Math.abs(dy) > 300) return;
          if (this.swing) {
            this.view.turn(dx * 0.0011 * this.sens);
            this.swing.y = Math.max(-FULL, Math.min(FULL, this.swing.y + dy));
            this.setAim({ p: Math.max(0, (Math.abs(this.swing.y) - 10) / (FULL - 10)), a: this.view.yaw });
          } else if (this.looking || (this.locked && this.view.mode !== 'map')) this.orbit(dx, dy, 1);
          return;
        }
        const p = this.pts.get(e.pointerId);
        if (!p) return;
        const dx = e.clientX - p.x;
        const dy = e.clientY - p.y;
        const two = this.pts.size === 2 && this.drag === null ? [...this.pts.values()] : null;
        const d0 = two && Math.hypot(two[0].x - two[1].x, two[0].y - two[1].y);
        p.x = e.clientX;
        p.y = e.clientY;
        if (this.drag === e.pointerId) return this.setAim(this.pull(p));
        if (two) {
          const d1 = Math.hypot(two[0].x - two[1].x, two[0].y - two[1].y);
          if (d0 > 20 && d1 > 20) this.view.zoom(d0 / d1);
          this.orbit(dx / 2, dy / 2, -1);
        } else if (this.pts.size === 1 && this.view.mode === 'free') {
          const k = 0.0032 * Math.max(3, this.view.freePos.y);
          this.view.roam(dy * k, -dx * k, 0);
        } else if (this.pts.size === 1) this.orbit(dx, dy, -1);
      });
      const up = (e) => {
        if (e.pointerType === 'mouse') {
          this.looking = false;
          if (e.button !== 0 && e.type === 'pointerup') return;
          if (!this.swing) return;
        } else {
          const p = this.pts.get(e.pointerId);
          if (!this.pts.delete(e.pointerId)) return;
          if (this.view.mode === 'map' && this.ready && e.type === 'pointerup' && !this.pts.size && Math.hypot(p.x - p.sx, p.y - p.sy) < 10) return this.toMap(false);
          if (this.idle && this.view.mode === 'ball' && e.type === 'pointerup' && !this.pts.size && Math.hypot(p.x - p.sx, p.y - p.sy) < 10) return this.spectate(1);
          if (this.drag !== e.pointerId) return;
        }
        const a = this.aim;
        this.stopAim();
        if (e.type === 'pointerup' && a && a.p > 0) this.shoot(a);
      };
      c.addEventListener('pointerup', up);
      c.addEventListener('pointercancel', up);
      c.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
      c.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (!this.view) return;
        // trackpad posiela desiatky malých posunov, koliesko pár veľkých
        const unit = e.deltaMode ? 30 : 1;
        const y = Math.max(-80, Math.min(80, e.deltaY * unit));
        const x = Math.max(-80, Math.min(80, e.deltaX * unit));
        if (Math.abs(x) > Math.abs(y)) this.orbit(x * 0.9, 0, 1, true);
        else this.view.zoom(Math.exp(y * (e.ctrlKey ? 0.009 : 0.0016)));
      }, { passive: false });
      this.onLock = () => {
        this.locked = document.pointerLockElement === c;
        this.lastMouse = null;
        if (!this.locked) this.stopAim();
        this.hint();
      };
      document.addEventListener('pointerlockchange', this.onLock);

      this.el.addEventListener('click', this.onTool = (e) => {
        const chip = e.target.closest('.gl-p');
        if (chip && this.idle) {
          const p = this.actors.find((x) => x.n === Number(chip.dataset.n));
          return p && this.spectate(0, p);
        }
        const b = e.target.closest('[data-gl]');
        if (!b || !this.view) return;
        const k = b.dataset.gl;
        if (k === 'ball') return this.wardrobe();
        if (k === 'stop') return this.v.stop();
        if (k === 'prev' || k === 'next') return this.spectate(k === 'next' ? 1 : -1);
        if (k === 'end') {
          if (this.sure) this.v.act('end', {});
          this.sure = !this.sure;
          clearTimeout(this.sureT);
          this.sureT = setTimeout(() => { this.sure = false; this.hint(); }, 4000);
          return this.hint();
        }
        if (k === 'free') this.toView(this.view.mode === 'free' ? 'ball' : 'free');
        else if (k === 'face') {
          this.toMap(false);
          this.view.face(true);
        } else this.toMap(this.view.mode !== 'map');
        // po dohraní sa z mapy alebo voľnej kamery vraciam k hráčovi, ktorého sledujem
        if (this.view.mode === 'ball' && this.idle) this.spectate(0);
        b.blur();
      });

      // klávesnica: šípky otáčajú, medzerník nabíja silu
      const keys = new Set();
      this.sens = 1;
      try { this.sens = Math.max(0.3, Math.min(3, Number(localStorage.getItem('stolovka.mys')) || 1)); } catch (x) { /* nič */ }
      const MOVE = { w: [1, 0, 0], s: [-1, 0, 0], a: [0, -1, 0], d: [0, 1, 0], q: [0, 0, -1], e: [0, 0, 1], ArrowUp: [1, 0, 0], ArrowDown: [-1, 0, 0], ArrowLeft: [0, -1, 0], ArrowRight: [0, 1, 0] };
      const typing = (e) => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || !document.querySelector('#modal[hidden]');
      this.kd = (e) => {
        if (!this.view || typing(e) || e.metaKey || e.ctrlKey) return;
        const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        if (this.idle && this.view.mode === 'ball' && ['ArrowLeft', 'ArrowRight', 'a', 'd'].includes(key)) {
          e.preventDefault();
          if (!e.repeat) this.spectate(key === 'ArrowRight' || key === 'd' ? 1 : -1);
          return;
        }
        if (MOVE[key]) {
          keys.add(key);
          e.preventDefault();
        } else if (e.key === ' ' && e.target.tagName !== 'BUTTON') {
          e.preventDefault();
          if (!this.charge && this.ready && this.view.mode === 'ball') this.charge = performance.now();
        } else if (e.key === 'Enter' && this.locked) {
          // rovno do chatu
          const chat = document.querySelector('#chatInput');
          document.exitPointerLock();
          if (chat && chat.offsetParent) chat.focus();
        } else if (key === '+' || key === '=' || key === '-') {
          this.sens = Math.max(0.3, Math.min(3, this.sens * (key === '-' ? 0.85 : 1.18)));
          try { localStorage.setItem('stolovka.mys', this.sens.toFixed(2)); } catch (x) { /* nič */ }
          this.v.say(`Citlivosť myši ${Math.round(this.sens * 100)} %`);
        } else if (key === 'f' && !e.repeat) this.toView(this.view.mode === 'free' ? 'ball' : 'free');
        else if (key === 'm' && !e.repeat) this.el.querySelector('[data-gl=map]').click();
        else if (key === 'b' && !e.repeat) this.wardrobe();
        else if (e.key === 'Escape') {
          this.charge = null;
          this.stopAim();
          this.q('.gl-look').hidden = true;
        } else if (e.key === 'Shift') keys.add('Shift');
      };
      this.ku = (e) => {
        keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
        if (e.key === ' ' && this.charge) {
          const a = this.aim;
          this.charge = null;
          this.stopAim();
          if (a) this.shoot(a);
        }
      };
      document.addEventListener('keydown', this.kd);
      document.addEventListener('keyup', this.ku);
      window.addEventListener('blur', this.onBlur = () => keys.clear());
      let was = performance.now();
      this.beat = setInterval(() => {
        // podľa času, nie počtu tikov: aj na pomalom počítači rovnako rýchlo
        const now = performance.now();
        const n = Math.min(12, (now - was) / 16.7);
        was = now;
        if (!this.view) return;
        if (this.view.mode === 'free') {
          const v = (keys.has('Shift') ? 0.42 : 0.17) * n;
          for (const k of keys) if (MOVE[k]) this.view.roam(MOVE[k][0] * v, MOVE[k][1] * v, MOVE[k][2] * v, true);
          return;
        }
        const s = (keys.has('Shift') ? 0.008 : 0.028) * n;
        if (keys.has('ArrowLeft') || keys.has('a')) this.view.turn(-s);
        if (keys.has('ArrowRight') || keys.has('d')) this.view.turn(s);
        if (keys.has('ArrowUp') || keys.has('w')) this.view.tilt(0.018 * n);
        if (keys.has('ArrowDown') || keys.has('s')) this.view.tilt(-0.018 * n);
        if (this.charge) {
          const u = ((now - this.charge) / 1300) % 2;
          this.setAim({ p: Math.max(0.04, u > 1 ? 2 - u : u), a: this.view.yaw });
        }
      }, 16);
    }

    /** koho sa dá sledovať: kto túto jamku ešte hrá */
    get actors() { return this.g.players.filter((p) => p.state === 'play' && p.ball && p.id !== this.v.me); }
    /** pozerám sa, lebo som dohral(a) alebo nie som v hre */
    get idle() { return !this.tv && this.g.phase === 'play' && (!this.mine || this.mine.state !== 'play'); }
    /** prepne na ďalšieho (1) alebo predošlého (-1) hráča; who = konkrétny */
    spectate(step, who) {
      if (!this.view || !this.idle) return;
      const l = this.actors;
      if (!l.length) return this.toView('map');
      const i = l.findIndex((p) => p.n === this.view.follow);
      const p = who || l[(i < 0 ? 0 : i + step + l.length) % l.length];
      if (this.view.mode !== 'ball') this.toView('ball');
      this.view.watch(p.n);
      this.stopped = p.rest;
      this.hud();
    }
    keepWatching() {
      if (!this.idle || this.view.mode !== 'ball' || !this.watched || this.view.follow === null) return;
      const p = this.actors.find((x) => x.n === this.view.follow);
      if (p) {
        // keď sa mu loptička zastaví, kamera sa otočí k jeho ceste
        if (p.rest && !this.stopped) setTimeout(() => this.view && !this.dead && this.idle && this.view.face(), 350);
        this.stopped = p.rest;
      } else if (!this.hop) this.hop = setTimeout(() => {
        // dohral: chvíľu necháme vidieť, ako dopadol, a ideme na ďalšieho
        this.hop = null;
        if (!this.dead && this.view && this.idle && this.view.mode === 'ball' && !this.actors.some((x) => x.n === this.view.follow)) this.spectate(1);
      }, 1700);
    }

    toMap(on) { this.toView(on ? 'map' : 'ball'); }
    toView(mode) {
      if (this.tv) return;
      if (mode !== 'ball') this.stopAim();
      if (mode === 'map' && this.locked) document.exitPointerLock();
      this.view.setMode(mode);
      for (const k of ['map', 'free']) this.q(`[data-gl=${k}]`).classList.toggle('on', mode === k);
      this.hint();
    }

    /** výber loptičky */
    wardrobe() {
      const el = this.q('.gl-look');
      const m = this.mine;
      if (!el.hidden || !m) {
        el.hidden = true;
        return;
      }
      this.stopAim();
      if (this.locked) document.exitPointerLock();
      el.innerHTML = '<div class="gl-card"><h2>Tvoja loptička</h2><div class="in"></div><button type="button" class="btn primary">Hotovo</button></div>';
      GolfBalls.picker(el.querySelector('.in'), { c: m.c, s: m.s }, (look) => this.v.act('ball', look));
      el.onclick = (e) => {
        if (e.target === el || e.target.closest('.btn')) el.hidden = true;
      };
      el.hidden = false;
    }

    /** way 1 = obzeranie myšou, -1 = ťahanie scény prstom */
    orbit(dx, dy, way, pad) {
      if (way > 0 && !pad) {
        dx *= this.sens;
        dy *= this.sens;
      }
      if (this.view.mode === 'map') {
        if (this.view.mapYaw === undefined) this.view.mapYaw = this.view.w > this.view.h && this.view.world.H > this.view.world.W * 1.15 ? 0 : -Math.PI / 2;
        this.view.mapYaw += dx * 0.005 * way;
        return;
      }
      this.view.turn(dx * (way > 0 ? 0.0024 : 0.0062) * way);
      this.view.tilt(dy * (way > 0 ? 0.0013 : 0.0034));
    }

    setAim(a) {
      if (!this.ready) return this.stopAim();
      this.aim = a;
      this.view.ready = false;
      this.view.aim(a.a, a.p, this.g.aim);
      const el = this.q('.gl-power');
      el.hidden = false;
      el.style.setProperty('--p', a.p.toFixed(3));
      el.classList.toggle('none', a.p <= 0);
      el.classList.toggle('touch', this.drag !== null);
      el.querySelector('b').textContent = a.p > 0 ? `${Math.round(a.p * 100)} %` : 'Zrušiť';
    }
    stopAim() {
      this.aim = null;
      this.drag = null;
      this.swing = null;
      this.charge = null;
      this.q('.gl-power').hidden = true;
      if (this.view) {
        this.view.aim(0, 0);
        this.view.ready = this.ready;
      }
    }

    async shoot(a) {
      if (!this.ready) return;
      if (!this.v.sock.connected) return this.v.say('Čakám na pripojenie, skús to o chvíľu.', 'bad');
      this.sent = true;
      if (navigator.vibrate) navigator.vibrate(12);
      if (this.v.snd) this.v.snd('hit', 0.4 + a.p * 0.6);
      this.view.predict(a.a, a.p);
      const t0 = performance.now();
      const r = await this.v.act('shot', { a: a.a, p: a.p });
      if (this.dead) return;
      if (r && r.ok) this.view.rtt = Math.min(0.5, (this.view.rtt || 0) * 0.5 + ((performance.now() - t0) / 1000) * 0.5);
      else this.view.unpredict();
      this.sent = false;
      if (r && r.ok) this.rolling = true;
      this.hint();
    }
  }

  GameUI.extend('golf', (el, v) => new Golf(el, v));
})();
