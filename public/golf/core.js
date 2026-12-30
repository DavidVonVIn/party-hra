/*
 * Minigolf: dráhy a fyzika. Rovnaký súbor používa server (počíta skutočnú hru)
 * aj prehliadač (kreslí dráhu a ukazuje, kam loptička poletí).
 *
 * Dráha je mriežka políčok T×T. Znaky:
 *   p  P  puding: vyhodí loptičku do vzduchu, P poriadne vysoko
 *   #  zem      s  brzdí (karamel, sneh, blato)      i  ľad      > < ^ v  prúd, ktorý loptičku ženie
 *   .  okolie (dráha má pri ňom mantinel)            ~  voda alebo prázdno (bez mantinelu, dá sa spadnúť)
 *   1 2 3 4  oblý roh (chýba SZ, SV, JV, JZ)         5 6 7 8  šikmý roh (chýba SZ, SV, JV, JZ)
 * Výšky (h): číslica = poschodie, a b c = polposchodia (0,5 1,5 2,5), N E S W = rampa, ktorá stúpa tým smerom.
 * Súradnice vecí na dráhe sú v políčkach, uhly v stupňoch (0 = doprava, 90 = dole, 270 = hore).
 */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.GolfCore = make();
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  const T = 2; // políčko
  const R = 0.2; // polomer loptičky
  const CUP = 0.38; // polomer jamky
  const LV = 0.5; // výška poschodia
  const WALL = 0.42; // výška mantinelu
  const GLASS = 2.6; // pokiaľ siaha neviditeľné sklo nad vonkajším mantinelom
  const GRAV = 8.4; // gravitácia; 12 pôsobilo ťažko
  const TH = 0.1; // polovica hrúbky mantinelu
  const DT = 1 / 240;
  const VMIN = 1.6;
  const VMAX = 17.5;
  const VCAP = 21;
  const rad = Math.PI / 180;
  // trenie: [stále, rastúce s rýchlosťou]
  const GRIP = { '#': [1.3, 0.55], s: [5.5, 2.4], i: [0.32, 0.12], b: [1.3, 0.55], p: [1.3, 0.55], P: [1.3, 0.55] };
  // skákací povrch (puding, trampolína): ako vysoko vyhodí; P preletí aj mantinel
  const HOP = { p: 2.85, P: 4.7 };
  const PUSH = { '>': [1, 0], '<': [-1, 0], '^': [0, -1], v: [0, 1] };
  const DIRS = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
  const BACK = { N: 'S', S: 'N', E: 'W', W: 'E' };
  // ktoré strany rohu chýbajú a okolo ktorého vrcholu sa točí oblúk
  const CORNER = {
    1: { miss: 'NW', c: [1, 1], a: 180 }, 2: { miss: 'NE', c: [0, 1], a: 270 }, 3: { miss: 'SE', c: [0, 0], a: 0 }, 4: { miss: 'SW', c: [1, 0], a: 90 },
  };
  CORNER[5] = CORNER[1]; CORNER[6] = CORNER[2]; CORNER[7] = CORNER[3]; CORNER[8] = CORNER[4];
  // číslica = poschodie, a b c = pol, jeden a pol, dva a pol poschodia
  const lvl = (c) => (c >= '0' && c <= '9' ? Number(c) : c >= 'a' && c <= 'e' ? 'abcde'.indexOf(c) + 0.5 : null);
  const speedOf = (p) => VMIN + (VMAX - VMIN) * Math.pow(Math.max(0, Math.min(1, p)), 1.25);

  // ---------------------------------------------------------------- stavba dráhy
  function build(hole, theme) {
    const rows = hole.t;
    const H = rows.length;
    const W = Math.max(...rows.map((r) => r.length));
    const G = (theme && theme.g) || GRAV;
    const base = hole.k || '#';
    const ch = (i, j) => (j >= 0 && j < H && i >= 0 && rows[j][i]) || '.';
    const hh = (i, j) => (hole.h && j >= 0 && j < H && i >= 0 && hole.h[j][i]) || '0';
    const tiles = [];
    const at = (i, j) => (i >= 0 && j >= 0 && i < W && j < H ? tiles[j * W + i] : null);
    const solid = (i, j) => !'.~'.includes(ch(i, j));

    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const c = ch(i, j);
        if (!solid(i, j)) { tiles.push(null); continue; }
        const corner = CORNER[c] || null;
        const push = PUSH[c] || null;
        const kind = corner ? base : push ? 'b' : c;
        const l = hh(i, j);
        let gx = 0;
        let gy = 0;
        let z0 = 0; // výška v bode (0,0) sveta
        if (DIRS[l]) {
          // rampa: spojí poschodie pod ňou s poschodím nad ňou
          const [dx, dy] = DIRS[l];
          let a = 0;
          let b = 0;
          while (solid(i - dx * (a + 1), j - dy * (a + 1)) && hh(i - dx * (a + 1), j - dy * (a + 1)) === l) a++;
          while (solid(i + dx * (b + 1), j + dy * (b + 1)) && hh(i + dx * (b + 1), j + dy * (b + 1)) === l) b++;
          const lowAt = [i - dx * (a + 1), j - dy * (a + 1)];
          const topAt = [i + dx * (b + 1), j + dy * (b + 1)];
          const num = (p, d) => (solid(...p) && lvl(hh(...p)) !== null ? lvl(hh(...p)) : d);
          const low = num(lowAt, 0);
          const top = num(topAt, low + 1);
          const n = a + b + 1;
          const sl = ((top - low) * LV) / (n * T);
          gx = dx * sl;
          gy = dy * sl;
          // bod na začiatku rampy
          const sx = dx > 0 ? (i - a) * T : dx < 0 ? (i + a + 1) * T : 0;
          const sy = dy > 0 ? (j - a) * T : dy < 0 ? (j + a + 1) * T : 0;
          z0 = low * LV - gx * sx - gy * sy;
        } else z0 = (lvl(l) || 0) * LV;
        tiles.push({ i, j, c, corner, round: corner && c < '5', push, kind, grip: GRIP[kind] || GRIP['#'], gx, gy, z0, ramp: !!DIRS[l] });
      }
    }
    const zAt = (t, x, y) => t.z0 + t.gx * x + t.gy * y;
    const inside = (t, x, y) => {
      if (!t.corner) return true;
      const cx = (t.i + t.corner.c[0]) * T;
      const cy = (t.j + t.corner.c[1]) * T;
      const dx = Math.abs(x - cx);
      const dy = Math.abs(y - cy);
      return t.round ? dx * dx + dy * dy <= T * T : dx + dy <= T;
    };
    const tileAt = (x, y) => {
      const t = at(Math.floor(x / T), Math.floor(y / T));
      return t && inside(t, x, y) ? t : null;
    };

    // ---- mantinely a schody
    const segs = [];
    const has = (t, d) => !!t && !(t.corner && t.corner.miss.includes(d));
    // glass = nad vonkajším mantinelom je neviditeľné sklo, aby silný skok neskončil mimo
    const seg = (x1, y1, x2, y2, t1, t2, wall, glass) => segs.push({ x1, y1, x2, y2, t1, t2, wall: !!wall, r: wall ? R + TH : R, up: glass ? GLASS : 0 });
    const edge = (i, j, i2, j2, d, x1, y1, x2, y2) => {
      const a = at(i, j);
      const b = at(i2, j2);
      const ha = has(a, d);
      const hb = has(b, BACK[d]);
      if (ha && hb) {
        const a1 = zAt(a, x1, y1);
        const a2 = zAt(a, x2, y2);
        const b1 = zAt(b, x1, y1);
        const b2 = zAt(b, x2, y2);
        if (Math.abs(a1 - b1) > 0.03 || Math.abs(a2 - b2) > 0.03) seg(x1, y1, x2, y2, Math.max(a1, b1), Math.max(a2, b2), false);
        return;
      }
      if (!ha && !hb) return;
      const t = ha ? a : b;
      const other = ha ? [i2, j2] : [i, j];
      if (ch(...other) === '~') return;
      seg(x1, y1, x2, y2, zAt(t, x1, y1) + WALL, zAt(t, x2, y2) + WALL, true, true);
    };
    for (let j = -1; j < H; j++) for (let i = -1; i < W; i++) {
      edge(i, j, i + 1, j, 'E', (i + 1) * T, j * T, (i + 1) * T, (j + 1) * T);
      edge(i, j, i, j + 1, 'S', i * T, (j + 1) * T, (i + 1) * T, (j + 1) * T);
    }
    for (const t of tiles) {
      if (!t || !t.corner) continue;
      const cx = (t.i + t.corner.c[0]) * T;
      const cy = (t.j + t.corner.c[1]) * T;
      const n = t.round ? 8 : 1;
      // roh pri vode alebo priepasti sklo nemá, ponad ten sa skáče a strieľa z dela
      const open = [ch(t.i + (t.corner.miss.includes('W') ? -1 : 1), t.j), ch(t.i, t.j + (t.corner.miss.includes('N') ? -1 : 1))].includes('~');
      let p = null;
      for (let k = 0; k <= n; k++) {
        const a = (t.corner.a + (90 * k) / n) * rad;
        const q = [cx + Math.cos(a) * T, cy + Math.sin(a) * T];
        if (p) seg(p[0], p[1], q[0], q[1], zAt(t, p[0], p[1]) + WALL, zAt(t, q[0], q[1]) + WALL, true, !open);
        p = q;
      }
    }
    for (const [x1, y1, x2, y2] of hole.rails || []) {
      const top = (x, y) => {
        let z = 0;
        for (const [ox, oy] of [[-0.05, -0.05], [0.05, -0.05], [-0.05, 0.05], [0.05, 0.05]]) {
          const t = tileAt(x * T + ox, y * T + oy);
          if (t) z = Math.max(z, zAt(t, x * T, y * T));
        }
        return z + WALL;
      };
      seg(x1 * T, y1 * T, x2 * T, y2 * T, top(x1, y1), top(x2, y2), true);
    }

    // ---- veci na dráhe
    const floorZ = (x, y) => {
      const t = tileAt(x, y);
      return t ? zAt(t, x, y) : 0;
    };
    const things = (hole.o || []).map((o, id) => {
      const [k, X, Y] = o;
      const x = X * T;
      const y = Y * T;
      const m = { k, id, x, y, z: floorZ(x, y), h: 0.8, ang: 0 };
      if (k === 'bump' || k === 'post') Object.assign(m, { r: (o[3] || 0.27) * T, skin: o[4] || '' });
      else if (k === 'box') Object.assign(m, { hw: (o[3] * T) / 2, hh: (o[4] * T) / 2, ang: (o[5] || 0) * rad, h: 0.55 });
      else if (k === 'mov') Object.assign(m, { hw: (o[3] * T) / 2, hh: (o[4] * T) / 2, dx: o[5] * T, dy: o[6] * T, per: o[7], ph: o[8] || 0, live: true });
      else if (k === 'walk') Object.assign(m, { r: o[3] * T, dx: o[4] * T, dy: o[5] * T, per: o[6], ph: o[7] || 0, live: true });
      else if (k === 'spin') Object.assign(m, { len: o[3] * T, arms: o[4], per: o[5], th: 0.16, h: 0.6, live: true });
      else if (k === 'gate') Object.assign(m, { hw: (o[3] * T) / 2, hh: (o[4] * T) / 2, per: o[5], open: o[6], ph: o[7] || 0, live: true });
      else if (k === 'port') Object.assign(m, { r: 0.5, tx: o[3] * T, ty: o[4] * T, dir: o[5] * rad, tz: floorZ(o[3] * T, o[4] * T) });
      else if (k === 'gun') Object.assign(m, { r: 0.52, dir: o[3] * rad, v: o[4], vz: o[5] });
      else if (k === 'well') Object.assign(m, { R: o[3] * T, f: o[4], r: (o[5] || 0) * T, swirl: o[6] || 0, sink: !!o[7] });
      else if (k === 'fan') Object.assign(m, { hw: (o[3] * T) / 2, hh: (o[4] * T) / 2, dir: o[5] * rad, f: o[6] });
      return m;
    });

    // mantinely roztriedené po políčkach, aby sa nekontrolovali všetky
    const near = Array.from({ length: (W + 2) * (H + 2) }, () => []);
    const slot = (i, j) => (i < -1 || j < -1 || i > W || j > H ? null : near[(j + 1) * (W + 2) + i + 1]);
    for (const s of segs) {
      const pad = 0.5;
      for (let j = Math.floor((Math.min(s.y1, s.y2) - pad) / T); j <= Math.floor((Math.max(s.y1, s.y2) + pad) / T); j++) {
        for (let i = Math.floor((Math.min(s.x1, s.x2) - pad) / T); i <= Math.floor((Math.max(s.x1, s.x2) + pad) / T); i++) {
          const l = slot(i, j);
          if (l) l.push(s);
        }
      }
    }
    let minZ = Infinity;
    for (const t of tiles) {
      if (!t) continue;
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) minZ = Math.min(minZ, zAt(t, (t.i + a) * T, (t.j + b) * T));
    }
    const w = {
      W, H, G, tiles, at, ch, tileAt, zAt, floorZ, segs, slot, things, minZ,
      tee: { x: hole.tee[0] * T, y: hole.tee[1] * T },
      cup: { x: hole.cup[0] * T, y: hole.cup[1] * T },
      name: hole.n, par: hole.par, house: hole.house || 0,
    };
    w.tee.z = floorZ(w.tee.x, w.tee.y);
    w.cup.z = floorZ(w.cup.x, w.cup.y);
    flow(w, hole);
    return w;
  }

  // ---------------------------------------------------------------- kade vedie cesta (kamera, robot)
  function flow(w, hole) {
    const N = 2; // jemnosť: 2 body na políčko
    const nw = w.W * N;
    const nh = w.H * N;
    const pos = (n) => [((n % nw) + 0.5) * (T / N), (Math.floor(n / nw) + 0.5) * (T / N)];
    const node = (x, y) => {
      const i = Math.floor(x / (T / N));
      const j = Math.floor(y / (T / N));
      return i >= 0 && j >= 0 && i < nw && j < nh ? j * nw + i : -1;
    };
    const free = (n) => {
      const [x, y] = pos(n);
      if (!w.tileAt(x, y)) return false;
      return !w.things.some((o) => (o.k === 'box' && inBox(o, x, y, 0.1)) || ((o.k === 'post' || o.k === 'bump') && Math.hypot(o.x - x, o.y - y) < o.r));
    };
    const ok = Array.from({ length: nw * nh }, (_, n) => free(n));
    const links = new Map(); // cieľ -> odkiaľ
    const link = (a, b, c) => (links.get(b) || links.set(b, []).get(b)).push([a, c]);
    for (let n = 0; n < nw * nh; n++) {
      if (!ok[n]) continue;
      const [x, y] = pos(n);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const i = (n % nw) + di;
        const j = Math.floor(n / nw) + dj;
        if (i < 0 || j < 0 || i >= nw || j >= nh) continue;
        const m = j * nw + i;
        if (!ok[m] || (di && dj && !(ok[n + di] && ok[n + dj * nw]))) continue;
        const [x2, y2] = pos(m);
        if (blocked(w, x, y, x2, y2)) continue;
        const cost = Math.hypot(x2 - x, y2 - y) * (w.tileAt(x2, y2).kind === 's' ? 1.5 : 1);
        link(n, m, cost);
      }
    }
    for (const o of w.things) if (o.k === 'port') link(node(o.x, o.y), node(o.tx, o.ty), 0.5);
    for (const [x1, y1, x2, y2] of hole.jump || []) {
      const b = node(x2 * T, y2 * T);
      for (let n = 0; n < nw * nh; n++) if (ok[n] && Math.hypot(pos(n)[0] - x1 * T, pos(n)[1] - y1 * T) < 1.3) link(n, b, Math.hypot(x2 - x1, y2 - y1) * T);
    }
    const dist = new Float64Array(nw * nh).fill(Infinity);
    const next = new Int32Array(nw * nh).fill(-1);
    const open = new Set();
    const c = node(w.cup.x, w.cup.y);
    dist[c] = 0;
    open.add(c);
    while (open.size) {
      let b = -1;
      for (const n of open) if (b < 0 || dist[n] < dist[b]) b = n;
      open.delete(b);
      for (const [a, cost] of links.get(b) || []) {
        if (dist[b] + cost < dist[a] - 1e-9) {
          dist[a] = dist[b] + cost;
          next[a] = b;
          open.add(a);
        }
      }
    }
    const nearest = (x, y) => {
      let n = node(x, y);
      if (n >= 0 && dist[n] < Infinity) return n;
      let best = -1;
      let bd = 9;
      for (let m = 0; m < nw * nh; m++) {
        if (dist[m] === Infinity) continue;
        const p = pos(m);
        const d = Math.hypot(p[0] - x, p[1] - y);
        if (d < bd) [best, bd] = [m, d];
      }
      return best;
    };
    /** vzdialenosť do jamky po dráhe */
    w.left = (x, y) => {
      const n = nearest(x, y);
      return n < 0 ? 999 : Math.max(Math.hypot(x - w.cup.x, y - w.cup.y), dist[n]);
    };
    /** smer, ktorým sa oplatí pozerať: najďalší viditeľný bod cesty */
    w.look = (x, y) => {
      let n = nearest(x, y);
      if (n < 0) return Math.atan2(w.cup.y - y, w.cup.x - x);
      let aim = null;
      for (let k = 0; k < 60 && next[n] >= 0; k++) {
        const jump = Math.hypot(pos(next[n])[0] - pos(n)[0], pos(next[n])[1] - pos(n)[1]) > T;
        const p = pos(jump ? next[n] : next[n]);
        if (jump) {
          if (!aim) aim = w.things.some((o) => o.k === 'port' && Math.hypot(o.x - pos(n)[0], o.y - pos(n)[1]) < 0.9) ? pos(n) : p;
          break;
        }
        if (k > 2 && line(w, x, y, p[0], p[1])) break;
        aim = p;
        n = next[n];
      }
      if (next[n] < 0) aim = line(w, x, y, w.cup.x, w.cup.y) && aim ? aim : [w.cup.x, w.cup.y];
      if (!aim || Math.hypot(aim[0] - x, aim[1] - y) <= 0.3) aim = [w.cup.x, w.cup.y];
      const a = Math.atan2(aim[1] - y, aim[0] - x);
      // rovná dráha: pozeraj sa pekne pozdĺž nej
      const q = Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
      const far = Math.hypot(aim[0] - x, aim[1] - y) * 0.8;
      return Math.abs(a - q) < 0.3 && !line(w, x, y, x + Math.cos(q) * far, y + Math.sin(q) * far) ? q : a;
    };
  }
  // vedie medzi dvoma bodmi mantinel alebo schod hore?
  function cross(s, x1, y1, x2, y2) {
    const d = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    return d(x1, y1, x2, y2, s.x1, s.y1) * d(x1, y1, x2, y2, s.x2, s.y2) <= 1e-9 && d(s.x1, s.y1, s.x2, s.y2, x1, y1) * d(s.x1, s.y1, s.x2, s.y2, x2, y2) <= 1e-9;
  }
  function blocked(w, x1, y1, x2, y2) {
    const z = w.floorZ(x1, y1);
    return w.segs.some((s) => (s.wall || Math.max(s.t1, s.t2) > z + 0.1) && cross(s, x1, y1, x2, y2));
  }
  function line(w, x1, y1, x2, y2) {
    if (blocked(w, x1, y1, x2, y2)) return true;
    const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 0.4);
    for (let k = 1; k < n; k++) if (!w.tileAt(x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n)) return true;
    return false;
  }
  function inBox(o, x, y, pad) {
    const c = Math.cos(-o.ang);
    const s = Math.sin(-o.ang);
    const lx = (x - o.x) * c - (y - o.y) * s;
    const ly = (x - o.x) * s + (y - o.y) * c;
    return Math.abs(lx) <= o.hw + pad && Math.abs(ly) <= o.hh + pad;
  }

  // ---------------------------------------------------------------- pohyblivé veci v čase t (sekundy)
  function pose(o, t, out) {
    const p = out || {};
    p.x = o.x; p.y = o.y; p.ang = o.ang; p.vx = 0; p.vy = 0; p.w = 0; p.on = true; p.up = 0;
    if (o.k === 'mov' || o.k === 'walk') {
      const a = (t / o.per + o.ph) * Math.PI * 2;
      const u = 0.5 - 0.5 * Math.cos(a);
      const du = (0.5 * Math.sin(a) * Math.PI * 2) / o.per;
      p.x += o.dx * u; p.y += o.dy * u;
      p.vx = o.dx * du; p.vy = o.dy * du;
    } else if (o.k === 'spin') {
      p.w = (Math.PI * 2) / o.per;
      p.ang = t * p.w;
    } else if (o.k === 'gate') {
      const f = (((t / o.per + o.ph) % 1) + 1) % 1;
      // up: 0 = zatvorené, 1 = celkom hore
      p.up = f < o.open ? Math.min(1, f * o.per * 5, (o.open - f) * o.per * 5) : 0;
      p.on = p.up < 0.55;
    }
    return p;
  }

  // ---------------------------------------------------------------- loptička
  const newBall = (w) => ({ x: w.tee.x, y: w.tee.y, z: w.tee.z, vx: 0, vy: 0, vz: 0, air: false, rest: true, moved: 0, cool: 0 });

  function shoot(b, ang, power) {
    const v = speedOf(power);
    b.vx = Math.cos(ang) * v;
    b.vy = Math.sin(ang) * v;
    b.vz = 0;
    b.rest = false;
    b.moved = 0;
  }

  function bounce(b, nx, ny, e, svx, svy, ev, what) {
    const vn = (b.vx - svx) * nx + (b.vy - svy) * ny;
    if (vn >= 0) return;
    b.vx -= (1 + e) * vn * nx;
    b.vy -= (1 + e) * vn * ny;
    if (ev && -vn > 0.9) ev.push([what, b.n, Math.min(9, Math.round(-vn))]);
    if (b.rest) {
      b.rest = false;
      b.moved = 0;
    }
  }

  /** posunula by sa na druhú stranu mantinelu alebo schodu? */
  function pinned(w, b, x0, y0) {
    const l = w.slot(Math.floor(x0 / T), Math.floor(y0 / T));
    if (!l) return false;
    return l.some((s) => {
      if (b.z > Math.max(s.t1, s.t2) - 0.06) return false;
      // predĺžime pohyb o kúsok, aby sa stred nedostal ani tesne k stene
      const dx = b.x - x0;
      const dy = b.y - y0;
      const d = Math.hypot(dx, dy) || 1;
      return cross(s, x0, y0, b.x + (dx / d) * 0.05, b.y + (dy / d) * 0.05);
    });
  }

  const tmp = {};
  function hitThing(w, b, o, t, ev, mod) {
    if (o.k === 'fan' || o.k === 'well') {
      if (b.rest && !mod.wake) return null;
      const dx = o.x - b.x;
      const dy = o.y - b.y;
      if (o.k === 'fan') {
        if (Math.abs(dx) < o.hw && Math.abs(dy) < o.hh) {
          b.ax += Math.cos(o.dir) * o.f;
          b.ay += Math.sin(o.dir) * o.f;
        }
        return null;
      }
      const d = Math.hypot(dx, dy);
      if (d < o.R && d > 0.01) {
        if (o.sink && d < 0.45) return 'out';
        const f = o.f * (1 - d / o.R);
        b.ax += (dx / d) * f - (dy / d) * f * o.swirl;
        b.ay += (dy / d) * f + (dx / d) * f * o.swirl;
      }
      if (!o.r || d > o.r + R) return null;
      if (d > 0.001) {
        b.x = o.x - (dx / d) * (o.r + R);
        b.y = o.y - (dy / d) * (o.r + R);
        bounce(b, -dx / d, -dy / d, 0.6, 0, 0, ev, 'w');
      }
      return null;
    }
    const p = o.live ? pose(o, t, tmp) : ((tmp.x = o.x), (tmp.y = o.y), (tmp.ang = o.ang), (tmp.vx = tmp.vy = tmp.w = 0), (tmp.on = true), tmp);
    if (!p.on) return null;
    const dx = b.x - p.x;
    const dy = b.y - p.y;
    if (o.k === 'port' || o.k === 'gun') {
      if (b.cool > 0 || b.air || dx * dx + dy * dy > o.r * o.r) return null;
      const v = Math.hypot(b.vx, b.vy);
      b.cool = 0.5;
      b.rest = false;
      b.moved = 0;
      if (o.k === 'port') {
        const s = Math.max(3.5, Math.min(9, v * 0.8));
        b.x = o.tx; b.y = o.ty; b.z = o.tz;
        b.vx = Math.cos(o.dir) * s;
        b.vy = Math.sin(o.dir) * s;
        b.vz = 0;
        if (ev) ev.push(['p', b.n, o.id]);
      } else {
        b.x = p.x; b.y = p.y;
        const q = Math.sqrt(w.G / 12); // doletí rovnako ďaleko pri každej gravitácii
        b.vx = Math.cos(o.dir) * o.v * q;
        b.vy = Math.sin(o.dir) * o.v * q;
        b.vz = o.vz * q;
        b.air = true;
        b.z += 0.3;
        if (ev) ev.push(['g', b.n, o.id]);
      }
      return null;
    }
    if (b.z > o.z + o.h) return null;
    if (o.r) {
      const rr = o.r + R;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr || d2 < 1e-6) return null;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      b.x = p.x + nx * rr;
      b.y = p.y + ny * rr;
      if (o.k === 'bump') {
        bounce(b, nx, ny, 0.9, 0, 0, ev, 'u');
        const out = b.vx * nx + b.vy * ny;
        if (out > 0.2 && out < 6.5) {
          b.vx += nx * (6.5 - out);
          b.vy += ny * (6.5 - out);
        }
      } else bounce(b, nx, ny, 0.65, p.vx, p.vy, ev, 'w');
      return null;
    }
    const one = (ang, hw, hh) => {
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const lx = dx * c + dy * s;
      const ly = -dx * s + dy * c;
      if (Math.abs(lx) > hw + R || Math.abs(ly) > hh + R) return;
      const qx = Math.max(-hw, Math.min(hw, lx));
      const qy = Math.max(-hh, Math.min(hh, ly));
      let ex = lx - qx;
      let ey = ly - qy;
      let d = Math.hypot(ex, ey);
      let push;
      if (d < 1e-6) {
        // stred je vnútri: von najkratšou cestou
        const px = hw - Math.abs(lx);
        const py = hh - Math.abs(ly);
        if (px < py) [ex, ey, push] = [Math.sign(lx) || 1, 0, px + R];
        else [ex, ey, push] = [0, Math.sign(ly) || 1, py + R];
      } else {
        if (d >= R) return;
        push = R - d;
        ex /= d;
        ey /= d;
      }
      const nx = ex * c - ey * s;
      const ny = ex * s + ey * c;
      b.x += nx * push;
      b.y += ny * push;
      // rýchlosť povrchu v mieste dotyku
      const rx = b.x - p.x - nx * R;
      const ry = b.y - p.y - ny * R;
      bounce(b, nx, ny, 0.7, p.vx - p.w * ry, p.vy + p.w * rx, ev, 'w');
    };
    if (o.k === 'spin') for (let k = 0; k < o.arms; k++) one(p.ang + (Math.PI * k) / o.arms, o.len, o.th);
    else one(p.ang, o.hw, o.hh);
    return null;
  }

  /** jeden krok; vráti null, 'in' (padla do jamky) alebo 'out' (mimo dráhy) */
  function step(w, b, t, ev, mod) {
    mod = mod || {};
    if (b.cool > 0) b.cool -= DT;
    b.ax = 0;
    b.ay = 0;
    // stojacu loptičku môže pohnúť len niečo pohyblivé
    for (const o of w.things) {
      if (b.rest && !o.live) continue;
      const x0 = b.x;
      const y0 = b.y;
      if (hitThing(w, b, o, t, ev, mod) === 'out') return 'out';
      // prekážka ju pritlačila k stene: radšej prejde ponad ňu, než by ju pretlačila von
      if (o.live && (b.x !== x0 || b.y !== y0) && pinned(w, b, x0, y0)) {
        b.x = x0;
        b.y = y0;
        b.vx *= 0.9;
        b.vy *= 0.9;
      }
    }
    if (b.rest) return null;
    b.moved += DT;
    let f = w.tileAt(b.x, b.y);
    if (!b.air) {
      if (!f || w.zAt(f, b.x, b.y) < b.z - 0.08) b.air = true;
      else {
        const tired = b.moved > 9 ? 1 + (b.moved - 9) * 1.5 : 1; // nič sa nekotúľa donekonečna
        const k = 1 / (1 + f.gx * f.gx + f.gy * f.gy);
        b.ax -= w.G * f.gx * k;
        b.ay -= w.G * f.gy * k;
        if (f.push) {
          const along = b.vx * f.push[0] + b.vy * f.push[1];
          if (along < 8.5) {
            b.ax += f.push[0] * 15;
            b.ay += f.push[1] * 15;
          }
        }
        const [a0, k1] = f.grip;
        let v = Math.hypot(b.vx, b.vy);
        if (v < 0.16 && Math.hypot(b.ax, b.ay) < a0 * 0.95 * tired) {
          b.vx = b.vy = b.vz = 0;
          b.rest = true;
          b.z = w.zAt(f, b.x, b.y);
          return null;
        }
        b.vx += b.ax * DT;
        b.vy += b.ay * DT;
        v = Math.hypot(b.vx, b.vy);
        const dec = (a0 + k1 * v) * tired * DT;
        const m = v > dec ? (v - dec) / v : 0;
        b.vx *= m;
        b.vy *= m;
      }
    } else {
      b.vx += b.ax * DT;
      b.vy += b.ay * DT;
      b.vz -= w.G * DT;
    }
    const v = Math.hypot(b.vx, b.vy);
    if (v > VCAP) {
      b.vx *= VCAP / v;
      b.vy *= VCAP / v;
    }
    b.x += b.vx * DT;
    b.y += b.vy * DT;
    if (b.air) b.z += b.vz * DT;

    // mantinely
    const l = w.slot(Math.floor(b.x / T), Math.floor(b.y / T));
    if (l) {
      for (const s of l) {
        const ex = s.x2 - s.x1;
        const ey = s.y2 - s.y1;
        const u = Math.max(0, Math.min(1, ((b.x - s.x1) * ex + (b.y - s.y1) * ey) / (ex * ex + ey * ey)));
        if (b.z > s.t1 + (s.t2 - s.t1) * u - 0.06 + s.up) continue;
        const dx = b.x - (s.x1 + ex * u);
        const dy = b.y - (s.y1 + ey * u);
        const d2 = dx * dx + dy * dy;
        if (d2 >= s.r * s.r || d2 < 1e-8) continue;
        const d = Math.sqrt(d2);
        b.x += (dx / d) * (s.r - d);
        b.y += (dy / d) * (s.r - d);
        bounce(b, dx / d, dy / d, 0.76, 0, 0, ev, 'w');
      }
    }

    // zem pod loptičkou
    f = w.tileAt(b.x, b.y);
    if (f) {
      const z = w.zAt(f, b.x, b.y);
      const slope = f.gx * b.vx + f.gy * b.vy;
      const hop = HOP[f.kind];
      if (hop && Math.hypot(b.vx, b.vy) > 1.1 && b.z <= z + 0.001 && (!b.air || b.vz <= 0) && b.z > z - 0.3) {
        // na slabšej gravitácii by letela priďaleko, preto odmocnina
        b.z = z;
        b.vz = slope + hop * Math.sqrt(w.G / 12);
        b.air = true;
        if (ev) ev.push(['j', b.n, 4]);
      } else if (!b.air) {
        if (z < b.z - 0.08) b.air = true; // koniec poschodia
        else if (b.vz - slope > 1.5) b.air = true; // odlepí sa na hrane
        else {
          b.z = z;
          b.vz = slope;
        }
      } else if (b.z <= z && b.z > z - 0.3) {
        const fall = b.vz - slope;
        b.z = z;
        if (fall < -2.4) {
          b.vz = slope - fall * 0.32;
          b.vx *= 0.93;
          b.vy *= 0.93;
          if (ev) ev.push(['l', b.n, 3]);
        } else {
          b.vz = slope;
          b.air = false;
        }
      }
      // jamka
      const cx = w.cup.x - b.x;
      const cy = w.cup.y - b.y;
      const d = Math.hypot(cx, cy);
      if (d < CUP && b.z < z + 0.16) {
        const sp = Math.hypot(b.vx, b.vy);
        if ((d < CUP * 0.8 && sp < 7.2) || sp < 3.2) return 'in';
        b.vx = b.vx * 0.985 + (cx / (d || 1)) * 0.12;
        b.vy = b.vy * 0.985 + (cy / (d || 1)) * 0.12;
      }
    } else if (!b.air) b.air = true;
    if (b.air && b.z < w.minZ - 0.5) return 'out';
    if (b.moved > 22) {
      b.vx = b.vy = b.vz = 0;
      if (f && !b.air) b.rest = true;
      else return 'out';
    }
    return null;
  }

  /** zrážky medzi loptičkami; force: 1 = normálne, 1.7 = silné */
  function collide(list, force, ev) {
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (a.rest && b.rest) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 4 * R * R || Math.abs(a.z - b.z) > 2 * R) continue;
        const d = Math.sqrt(d2) || 0.001;
        const nx = d2 ? dx / d : 1;
        const ny = d2 ? dy / d : 0;
        const gap = (2 * R - d) / 2;
        a.x -= nx * gap; a.y -= ny * gap;
        b.x += nx * gap; b.y += ny * gap;
        const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (vn >= 0) continue;
        // kto do koho narazil: rýchlejší v smere nárazu
        const va = a.vx * nx + a.vy * ny;
        const vb = -(b.vx * nx + b.vy * ny);
        const p = (-(1 + 0.92) * vn) / 2;
        const pa = va >= vb ? p : p * force;
        const pb = va >= vb ? p * force : p;
        a.vx -= pa * nx; a.vy -= pa * ny;
        b.vx += pb * nx; b.vy += pb * ny;
        if (va >= vb) b.by = a.n;
        else a.by = b.n;
        for (const q of [a, b]) {
          if (q.rest) q.moved = 0;
          q.rest = false;
        }
        if (ev && -vn > 0.4) ev.push(['b', a.n, b.n, Math.min(9, Math.round(-vn))]);
      }
    }
  }

  /** gravitácia mapy; mesačná je o niečo viac než polovičná */
  const gravity = (m, moon) => (m.g || GRAV) * (moon ? 0.6 : 1);

  return { gravity, T, R, CUP, LV, WALL, TH, DT, VMAX, build, pose, newBall, shoot, step, collide, speedOf, inBox };
});
