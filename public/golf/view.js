/*
 * Minigolf v 3D (three.js). Dráhu stavia z tých istých údajov, s ktorými počíta server,
 * takže stena je vždy presne tam, kde ju vidno. Rovnaký kód beží v telefóne, na počítači aj na televízore.
 */
import * as THREE from '/vendor/three/three.module.min.js';

const C = window.GolfCore;
const MAPS = window.GolfMaps;
const B = window.GolfBalls || GolfBalls;
const { T, R, CUP, WALL, TH } = C;
const INK = 0x17131c;
const LAG = 0.1; // kreslí sa desatinu sekundy dozadu, aby bol pohyb hladký
const BASE = -0.75;

const LOOK = {
  candy: { sky: 0xffcfe3, ground: 0x7a4527, foam: 0x9a5c38, floor: [0xfff0f6, 0xffdbe9], side: 0xf28db4, wall: [0xfffdf7, 0xe6194f], s: [0xd08c3a, 0xc88232], b: [0xffd22e, 0xffc400], box: 0xd99a52 },
  more: { sky: 0x9fe3ff, ground: 0x27a3d6, foam: 0x7fd6f2, floor: [0xf6dfae, 0xeed298], side: 0xb98a56, wall: [0x8a5a34, 0xa06a3e], s: [0xd9b36c, 0xcfa85f], b: [0x5fd3ee, 0x43c3e4], box: 0xb0713a },
  tatry: { sky: 0xcfe8fb, ground: 0xc9dcec, foam: 0xe9f3fa, floor: [0xffffff, 0xeaf2f9], side: 0x8ba3b8, wall: [0x8a5c38, 0x9d6c44], s: [0xc9c2d8, 0xbdb5ce], i: [0x9fd8f5, 0x8dcdf0], b: [0x4fb4e6, 0x3da4da], pit: 0x2f6d9e, box: 0x9d6c44 },
  vesmir: { sky: 0x1b1440, ground: null, foam: null, floor: [0x6d5ce0, 0x5d4dcf], side: 0x33287a, wall: [0x45d99a, 0x2fb9ff], s: [0x8f86b8, 0x837aad], b: [0xff7ab8, 0xf0609f], box: 0xc9c4e8 },
  salas: { sky: 0xb4e4ff, ground: 0x67b54b, foam: 0x5aa640, floor: [0xb5e37f, 0xa5d86f], side: 0x7a5232, wall: [0xc08a52, 0xa8743f], s: [0x7f5636, 0x744d2f], b: [0x5fc0f0, 0x4bb2e6], pit: 0x3a9be0, box: 0xa86a3a },
  oly: { sky: 0xbfe0ff, ground: 0xd6e6f2, foam: 0xf4f9fd, floor: [0xffffff, 0xe9f1f8], side: 0x2b4a86, wall: [0xffffff, 0x2f6bff], s: [0xc9c2d8, 0xbdb5ce], i: [0xa9def7, 0x97d3f2], b: [0x4fb4e6, 0x3da4da], pit: 0x2f6d9e, box: 0xe6194f },
  telo: { sky: 0xb53a4c, ground: 0x8f2436, foam: 0xb03546, floor: [0xffb3ab, 0xffa199], side: 0xa8323f, wall: [0xe4576a, 0xd1465a], s: [0xc3cf5a, 0xb5c24d], b: [0xff6f80, 0xf4606f], pit: 0xa6d13a, box: 0xfff0d6 },
  vianoce: { sky: 0x24386b, ground: 0xb9cfe8, foam: 0xe6eff8, floor: [0xd9545c, 0xcf4850], side: 0x7a2b33, wall: [0xffffff, 0x2f9e5f], s: [0xe2a33a, 0xd89530], i: [0xa9def7, 0x97d3f2], b: [0x35b070, 0x2da265], pit: 0x3a8fd0, box: 0x2f9bff, p: 0xffffff },
  hrad: { sky: 0xf6cfa0, ground: 0x76a854, foam: 0x67964a, floor: [0xd8c9ab, 0xcdbd9d], side: 0x6b6f7b, wall: [0xa3a9b5, 0x8e95a2], s: [0x9a7b52, 0x8e7048], b: [0xb0713a, 0xa36532], pit: 0x3a7fc0, box: 0x8e95a2, p: 0xb5472f },
  scifi: { sky: 0x0d1226, ground: 0x151c38, foam: 0x26325e, floor: [0x3a4775, 0x33406b], side: 0x1b2344, wall: [0x19d3da, 0x2f7bff], s: [0x6b5a8e, 0x625183], i: [0x9fe8ff, 0x8bddfa], b: [0xff5fb0, 0xf04c9f], pit: 0x0a0e1e, box: 0x8b95b8, p: 0x19d3da },
  klasika: { sky: 0xc4eaff, ground: 0x86c765, foam: 0xe4d8c0, floor: [0x35b070, 0x2da265], side: 0x8a3527, wall: [0xd05a41, 0xba4a33], s: [0xd9c38a, 0xcfb87c], b: [0xffd22e, 0xffc400], pit: 0x3a9be0, box: 0xe9e1d0 },
};

const rng = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
const col = (c) => new THREE.Color(c);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- stavebnica: veľa tvarov v jednej sieti
class Bag {
  constructor() {
    this.p = []; this.n = []; this.c = []; this.o = [];
    this.marks = []; // [odkiaľ v p, odkiaľ v o, x, y, z] – kulisa a jej päta
  }
  mark(x, y, z) {
    this.marks.push([this.p.length / 3, this.o.length / 3, x, y, z]);
  }
  /** každému vrcholu päta jeho kulisy */
  feet(which, count) {
    const a = new Float32Array(count * 3);
    this.marks.forEach((m, k) => {
      const end = this.marks[k + 1] ? this.marks[k + 1][which] : count;
      for (let i = m[which]; i < end; i++) a.set([m[2], m[3], m[4]], i * 3);
    });
    return new THREE.BufferAttribute(a, 3);
  }
  /** trojuholník natočený tak, aby jeho líce smerovalo k hint */
  tri(a, b, c, color, hint, ink) {
    const n = V().crossVectors(V().subVectors(b, a), V().subVectors(c, a));
    if (n.dot(hint) < 0) {
      [b, c] = [c, b];
      n.negate();
    }
    if (ink) return void this.o.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    n.normalize();
    for (const q of [a, b, c]) {
      this.p.push(q.x, q.y, q.z);
      this.n.push(n.x, n.y, n.z);
      this.c.push(color.r, color.g, color.b);
    }
  }
  poly(pts, color, hint) {
    for (let i = 1; i < pts.length - 1; i++) this.tri(pts[0], pts[i], pts[i + 1], color, hint);
  }
  /** hranol pozdĺž úsečky (mantinel); vršok môže stúpať */
  prism(x1, y1, x2, y2, b1, b2, t1, t2, hw, color, ink) {
    const l = Math.hypot(x2 - x1, y2 - y1) || 1;
    const nx = (-(y2 - y1) / l) * hw;
    const ny = ((x2 - x1) / l) * hw;
    const q = [[x1 + nx, b1, y1 + ny], [x1 - nx, b1, y1 - ny], [x2 - nx, b2, y2 - ny], [x2 + nx, b2, y2 + ny], [x1 + nx, t1, y1 + ny], [x1 - nx, t1, y1 - ny], [x2 - nx, t2, y2 - ny], [x2 + nx, t2, y2 + ny]].map((v) => V(...v));
    const mid = q.reduce((a, v) => a.add(v), V()).multiplyScalar(1 / 8);
    const faces = [[4, 5, 6, 7], [0, 1, 2, 3], [0, 3, 7, 4], [1, 2, 6, 5], [0, 1, 5, 4], [3, 2, 6, 7]];
    // obrys je bez koncov, inak by na spojoch vznikali čierne čiarky
    for (const f of ink ? faces.slice(0, 4) : faces) {
      const c = f.reduce((a, i) => a.add(q[i]), V()).multiplyScalar(0.25).sub(mid);
      this.tri(q[f[0]], q[f[1]], q[f[2]], color, c, ink);
      this.tri(q[f[0]], q[f[2]], q[f[3]], color, c, ink);
    }
  }
  /** hotový tvar z three.js; line = hrúbka obrysu */
  geo(g, color, m, line = 0.035) {
    const f = g.index ? g.toNonIndexed() : g;
    const pos = f.attributes.position;
    const nor = f.attributes.normal;
    const nm = new THREE.Matrix3().getNormalMatrix(m || new THREE.Matrix4());
    const c = col(color);
    const pts = [];
    const sum = new Map();
    for (let i = 0; i < pos.count; i++) {
      const v = V(pos.getX(i), pos.getY(i), pos.getZ(i));
      const n = V(nor.getX(i), nor.getY(i), nor.getZ(i)).applyMatrix3(nm).normalize();
      if (m) v.applyMatrix4(m);
      const k = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
      sum.set(k, (sum.get(k) || V()).add(n));
      pts.push([v, n, k]);
    }
    for (const [v, n] of pts) {
      this.p.push(v.x, v.y, v.z);
      this.n.push(n.x, n.y, n.z);
      this.c.push(c.r, c.g, c.b);
    }
    if (line) for (const [v, , k] of pts) {
      const n = sum.get(k).clone().normalize().multiplyScalar(line);
      this.o.push(v.x + n.x, v.y + n.y, v.z + n.z);
    }
    return this;
  }
  build(mat, shadow = true) {
    const g = new THREE.Group();
    const mk = (p, n, c) => {
      const b = new THREE.BufferGeometry();
      b.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      if (n) b.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
      if (c) b.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      return b;
    };
    if (this.p.length) {
      const a = new THREE.Mesh(mk(this.p, this.n, this.c), mat.toon);
      if (this.marks.length) a.geometry.setAttribute('foot', this.feet(0, this.p.length / 3));
      a.castShadow = a.receiveShadow = shadow;
      g.add(a);
    }
    if (this.o.length) {
      const e = new THREE.Mesh(mk(this.o), mat.ink);
      if (this.marks.length) e.geometry.setAttribute('foot', this.feet(1, this.o.length / 3));
      g.add(e);
    }
    return g;
  }
}
const M = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz));
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (a, b, h, s = 14) => new THREE.CylinderGeometry(a, b, h, s);
const sph = (r, s = 14) => new THREE.SphereGeometry(r, s, Math.round(s * 0.7));
const dome = (r, s = 16) => new THREE.SphereGeometry(r, s, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const cone = (r, h, s = 12) => new THREE.ConeGeometry(r, h, s);
const tor = (r, t, s = 20, a) => new THREE.TorusGeometry(r, t, 8, s, a);
const ico = (r) => new THREE.IcosahedronGeometry(r, 0);

// ---------------------------------------------------------------- veci podľa mapy
const JELLY = [0xe6194f, 0x35c46b, 0xffb400, 0x8a3fd1, 0x2f9bff];
const parts = {
  pine: (b, x, y, z, s = 1) => {
    b.geo(cyl(0.12, 0.16, 0.5, 8), 0x7a4b2a, M(x, y + 0.25 * s, z, 0, 0, 0, s));
    [[0.85, 1, 0.9], [0.66, 0.9, 1.5], [0.45, 0.8, 2.05]].forEach(([r, h, u], i) => b.geo(cone(r, h, 9), i === 2 ? 0xf4faff : i ? 0x3f8f63 : 0x2f7a52, M(x, y + u * s, z, 0, i * 0.5, 0, s)));
  },
  tree: (b, x, y, z, s = 1, c = 0x3f9a4a) => {
    b.geo(cyl(0.14, 0.2, 1, 8), 0x7a4b2a, M(x, y + 0.5 * s, z, 0, 0, 0, s));
    b.geo(ico(0.85), c, M(x, y + 1.6 * s, z, 0.4, x, 0, s)).geo(ico(0.55), c, M(x + 0.5 * s, y + 1.25 * s, z + 0.3 * s, 0.4, z, 0, s));
  },
  hay: (b, x, y, z, s = 1, a = 0) => b.geo(cyl(0.5, 0.5, 0.9, 16), 0xf0c64b, M(x, y + 0.5 * s, z, Math.PI / 2, 0, a, s)).geo(tor(0.3, 0.05, 14), 0xc79a2a, M(x, y + 0.5 * s, z + 0.46 * s, 0, 0, 0, s), 0),
  sheep: (b, s = 1) => {
    b.geo(ico(0.5), 0xffffff, M(0, 0.5 * s, 0, 0.3, 0.2, 0, s * 1.15, s * 0.95, s * 0.95));
    b.geo(sph(0.24, 10), 0x2b2530, M(0.58 * s, 0.62 * s, 0, 0, 0, 0, s * 1.15, s, s * 0.9)).geo(ico(0.2), 0xffffff, M(0.5 * s, 0.84 * s, 0, 0, 0, 0, s));
    for (const [x, z] of [[0.25, 0.22], [0.25, -0.22], [-0.28, 0.22], [-0.28, -0.22]]) b.geo(cyl(0.07, 0.07, 0.3, 6), 0x2b2530, M(x * s, 0.13 * s, z * s, 0, 0, 0, s), 0.02);
    for (const z of [0.12, -0.12]) b.geo(sph(0.055, 6), 0xffffff, M(0.79 * s, 0.7 * s, z * s, 0, 0, 0, s), 0);
  },
  crab: (b, s = 1) => {
    b.geo(sph(0.45), 0xe8452c, M(0, 0.32 * s, 0, 0, 0, 0, s, s * 0.6, s * 0.85));
    for (const k of [1, -1]) {
      b.geo(sph(0.17, 10), 0xe8452c, M(0.42 * s, 0.42 * s, 0.42 * k * s, 0, 0, 0, s)).geo(cyl(0.03, 0.03, 0.24, 6), 0xe8452c, M(0.2 * s, 0.62 * s, 0.14 * k * s, 0, 0, 0, s), 0.015).geo(sph(0.08, 8), 0xffffff, M(0.2 * s, 0.76 * s, 0.14 * k * s, 0, 0, 0, s), 0.02).geo(sph(0.04, 6), INK, M(0.27 * s, 0.77 * s, 0.14 * k * s, 0, 0, 0, s), 0);
      for (const x of [-0.25, 0, 0.22]) b.geo(cyl(0.035, 0.035, 0.4, 5), 0xc0331d, M(x * s, 0.16 * s, 0.42 * k * s, 0.9 * k, 0, 0, s), 0.012);
    }
  },
  goat: (b, s = 1) => {
    b.geo(box(0.8, 0.42, 0.34), 0x9a6a43, M(0, 0.62 * s, 0, 0, 0, 0, s)).geo(box(0.22, 0.42, 0.22), 0x9a6a43, M(0.42 * s, 0.9 * s, 0, 0, 0, -0.4, s)).geo(box(0.36, 0.22, 0.24), 0xf3e2cc, M(0.58 * s, 1.1 * s, 0, 0, 0, -0.25, s));
    for (const k of [1, -1]) b.geo(cone(0.045, 0.4, 6), INK, M(0.44 * s, 1.36 * s, 0.09 * k * s, 0, 0, 0.35, s), 0);
    for (const [x, z] of [[0.3, 0.11], [0.3, -0.11], [-0.3, 0.11], [-0.3, -0.11]]) b.geo(cyl(0.05, 0.045, 0.46, 6), 0x5b3a22, M(x * s, 0.22 * s, z * s, 0, 0, 0, s), 0.02);
  },
  cookie: (b, s = 1) => {
    // perníkový panáčik
    b.geo(cyl(0.34, 0.34, 0.2, 18), 0xb9713a, M(0, 0.95 * s, 0, 0, 0, Math.PI / 2, s)).geo(box(0.2, 0.55, 0.42), 0xb9713a, M(0, 0.45 * s, 0, 0, 0, 0, s)).geo(box(0.2, 0.18, 0.95), 0xb9713a, M(0, 0.6 * s, 0, 0, 0, 0, s));
    for (const z of [0.12, -0.12]) b.geo(sph(0.05, 8), 0xffffff, M(0.12 * s, 1.02 * s, z * s, 0, 0, 0, s), 0);
    for (const y of [0.35, 0.55]) b.geo(sph(0.05, 8), 0xe6194f, M(0.12 * s, y * s, 0, 0, 0, 0, s), 0);
    b.geo(tor(0.14, 0.025, 10, Math.PI), 0xffffff, M(0.12 * s, 0.92 * s, 0, 0, Math.PI / 2, Math.PI, s), 0);
  },
  rock: (b, s = 1) => b.geo(ico(0.52), 0x9088ad, M(0, 0.5 * s, 0, 0.4, 0.3, 0, s)).geo(ico(0.2), 0x7a7299, M(0.35 * s, 0.7 * s, 0.2 * s, 0, 0, 0, s), 0.02),
  ufo: (b, s = 1) => {
    b.geo(sph(0.5, 18), 0xc9c4e8, M(0, 0.42 * s, 0, 0, 0, 0, s * 1.15, s * 0.36, s * 1.15)).geo(dome(0.28), 0x8ff5ff, M(0, 0.52 * s, 0, 0, 0, 0, s));
    for (let i = 0; i < 6; i++) b.geo(sph(0.07, 8), 0xffd22e, M(Math.cos(i * 1.047) * 0.46 * s, 0.38 * s, Math.sin(i * 1.047) * 0.46 * s, 0, 0, 0, s), 0);
  },
  hedgehog: (b, s = 1) => {
    b.geo(dome(0.5), 0x6b4a33, M(-0.05 * s, 0.05, 0, 0, 0, 0, s, s * 0.9, s * 0.85)).geo(cone(0.22, 0.4, 10), 0xe9c9a0, M(0.5 * s, 0.2 * s, 0, 0, 0, -Math.PI / 2, s)).geo(sph(0.07, 8), INK, M(0.7 * s, 0.2 * s, 0, 0, 0, 0, s), 0);
    for (let i = 0; i < 12; i++) b.geo(cone(0.05, 0.2, 5), 0x3c281a, M((Math.cos(i * 2.4) * 0.3 - 0.1) * s, (0.42 + (i % 3) * 0.05) * s, Math.sin(i * 2.4) * 0.3 * s, Math.sin(i * 2.4) * 0.8, 0, -Math.cos(i * 2.4) * 0.8, s), 0);
  },
  penguin: (b, s = 1) => {
    b.geo(sph(0.42), 0x2b2f3d, M(0, 0.45 * s, 0, 0, 0, 0, s * 0.9, s * 1.05, s * 0.9)).geo(sph(0.34), 0xffffff, M(0.14 * s, 0.4 * s, 0, 0, 0, 0, s * 0.85, s, s * 0.8), 0).geo(sph(0.27), 0x2b2f3d, M(0, 1.02 * s, 0, 0, 0, 0, s)).geo(cone(0.09, 0.24, 8), 0xff8a1f, M(0.32 * s, 1 * s, 0, 0, 0, -Math.PI / 2, s), 0.015).geo(tor(0.25, 0.075, 14), 0xe6194f, M(0, 0.8 * s, 0, Math.PI / 2, 0, 0, s), 0.02);
    for (const k of [1, -1]) b.geo(sph(0.06, 6), 0xffffff, M(0.2 * s, 1.1 * s, 0.13 * k * s, 0, 0, 0, s), 0).geo(sph(0.13, 8), 0x2b2f3d, M(-0.02 * s, 0.5 * s, 0.4 * k * s, 0.4 * k, 0, 0, s, s * 2.2, s * 0.5), 0.02).geo(sph(0.13, 8), 0xff8a1f, M(0.14 * s, 0.06 * s, 0.17 * k * s, 0, 0, 0, s * 1.4, s * 0.4, s), 0.015);
  },
  cell: (b, s = 1) => {
    // červená krvinka s tvárou
    b.geo(tor(0.34, 0.2, 22), 0xe32636, M(0, 0.3 * s, 0, Math.PI / 2, 0, 0, s)).geo(cyl(0.34, 0.34, 0.16, 18), 0xb5182a, M(0, 0.3 * s, 0, 0, 0, 0, s), 0);
    for (const k of [1, -1]) b.geo(sph(0.08, 8), 0xffffff, M(0.46 * s, 0.42 * s, 0.13 * k * s, 0, 0, 0, s), 0.015).geo(sph(0.04, 6), INK, M(0.52 * s, 0.43 * s, 0.13 * k * s, 0, 0, 0, s), 0);
  },
  stone: (b, r, c) => {
    b.geo(cyl(r, r, r * 0.62, 22), 0x8e96a6, M(0, r * 0.36, 0)).geo(cyl(r * 1.01, r * 1.01, r * 0.16, 22), 0xd9dee8, M(0, r * 0.36, 0), 0).geo(cyl(r * 0.6, r * 0.66, r * 0.16, 18), c, M(0, r * 0.74, 0), 0.02).geo(cyl(r * 0.1, r * 0.1, r * 0.3, 8), c, M(-r * 0.3, r * 0.95, 0), 0.015).geo(box(r * 0.8, r * 0.16, r * 0.2), c, M(0, r * 1.12, 0), 0.02);
  },
  tooth: (b, r) => {
    b.geo(cyl(r * 0.95, r * 0.8, r * 1.9, 12), 0xfffdf3, M(0, r * 0.95, 0));
    for (const [x, z] of [[0.45, 0.4], [-0.45, 0.4], [0.45, -0.4], [-0.45, -0.4]]) b.geo(sph(r * 0.5, 8), 0xfffdf3, M(x * r, r * 1.85, z * r), 0.025);
  },
  virus: (b, r, c) => {
    b.geo(sph(r * 0.86, 14), c, M(0, r * 0.9, 0));
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4;
      const u = 1.35 - i * 0.17;
      const d = V(Math.cos(a) * Math.cos(u), Math.sin(u), Math.sin(a) * Math.cos(u));
      b.geo(sph(r * 0.15, 6), c, M(d.x * r * 1.05, r * 0.9 + d.y * r * 1.05, d.z * r * 1.05), 0.018);
    }
    for (const k of [1, -1]) b.geo(sph(r * 0.2, 8), 0xffffff, M(r * 0.3 * k, r * 1.1, r * 0.72), 0.012).geo(sph(r * 0.1, 6), INK, M(r * 0.32 * k, r * 1.1, r * 0.9), 0);
  },
  deer: (b, s = 1) => {
    parts.goat(b, s);
    b.geo(sph(0.075, 8), 0xe6194f, M(0.78 * s, 1.08 * s, 0, 0, 0, 0, s), 0.015).geo(box(0.3, 0.12, 0.38), 0xe6194f, M(-0.02 * s, 0.86 * s, 0, 0, 0, 0, s), 0.02);
  },
  carp: (b, s = 1) => {
    b.geo(sph(0.45), 0x8a9a5b, M(0, 0.35 * s, 0, 0, 0, 0, s * 1.25, s * 0.75, s * 0.55)).geo(cone(0.3, 0.45, 4), 0x6f7f45, M(-0.68 * s, 0.35 * s, 0, 0, 0, -Math.PI / 2, s, s, s * 0.25)).geo(cone(0.16, 0.35, 4), 0x6f7f45, M(-0.05 * s, 0.75 * s, 0, 0, 0, 0.3, s, s, s * 0.3), 0.02);
    for (const k of [1, -1]) b.geo(sph(0.08, 8), 0xffffff, M(0.36 * s, 0.44 * s, 0.19 * k * s, 0, 0, 0, s), 0.012).geo(sph(0.04, 6), INK, M(0.4 * s, 0.45 * s, 0.24 * k * s, 0, 0, 0, s), 0);
  },
  knight: (b, s = 1) => {
    b.geo(cyl(0.3, 0.36, 0.7, 12), 0xb9c0cc, M(0, 0.42 * s, 0, 0, 0, 0, s)).geo(cyl(0.26, 0.28, 0.46, 12), 0xd3d9e3, M(0, 1 * s, 0, 0, 0, 0, s)).geo(box(0.08, 0.09, 0.34), INK, M(0.24 * s, 1.03 * s, 0, 0, 0, 0, s), 0).geo(cone(0.12, 0.4, 7), 0xe6194f, M(-0.05 * s, 1.4 * s, 0, 0, 0, 0.35, s), 0.02);
    b.geo(cyl(0.28, 0.28, 0.09, 14), 0x2f7bff, M(0.28 * s, 0.55 * s, 0.3 * s, 0, 0, Math.PI / 2, s)).geo(cyl(0.035, 0.035, 1.5, 6), 0x7a4b2a, M(0.15 * s, 0.75 * s, -0.4 * s, 0, 0, 0, s), 0.015).geo(cone(0.08, 0.24, 6), 0xd3d9e3, M(0.15 * s, 1.6 * s, -0.4 * s, 0, 0, 0, s), 0.015);
  },
  robot: (b, s = 1) => {
    b.geo(box(0.62, 0.55, 0.62), 0xc9d2ea, M(0, 0.5 * s, 0, 0, 0, 0, s)).geo(box(0.5, 0.36, 0.5), 0x8b95b8, M(0, 0.98 * s, 0, 0, 0, 0, s)).geo(box(0.06, 0.16, 0.38), 0x19d3da, M(0.25 * s, 1 * s, 0, 0, 0, 0, s), 0).geo(cyl(0.02, 0.02, 0.26, 5), INK, M(0, 1.28 * s, 0, 0, 0, 0, s), 0).geo(sph(0.07, 8), 0xff2d9a, M(0, 1.44 * s, 0, 0, 0, 0, s), 0.015);
    for (const k of [1, -1]) b.geo(cyl(0.2, 0.2, 0.14, 12), INK, M(0, 0.18 * s, 0.3 * k * s, Math.PI / 2, 0, 0, s), 0);
  },
  gift: (b, w, h, d, c, rib) => b.geo(box(w, h, d), c, M(0, h / 2, 0), 0.03).geo(box(w * 1.02, h * 1.02, Math.min(0.14, d * 0.3)), rib, M(0, h / 2, 0), 0).geo(box(Math.min(0.14, w * 0.3), h * 1.02, d * 1.02), rib, M(0, h / 2, 0), 0),
  xmas: (b, x, y, z, s = 1) => {
    b.geo(cyl(0.12, 0.16, 0.5, 8), 0x7a4b2a, M(x, y + 0.25 * s, z, 0, 0, 0, s));
    [[0.85, 1, 0.9], [0.66, 0.9, 1.5], [0.45, 0.8, 2.05]].forEach(([r, h, u], i) => {
      b.geo(cone(r, h, 9), i % 2 ? 0x3f8f63 : 0x2f7a52, M(x, y + u * s, z, 0, i * 0.5, 0, s));
      for (let k = 0; k < 5; k++) b.geo(sph(0.085, 6), [0xe6194f, 0xffd22e, 0x2f9bff, 0xff8a1f][(k + i) % 4], M(x + Math.cos(k * 1.26 + i) * r * 0.8 * s, y + (u - h * 0.32) * s, z + Math.sin(k * 1.26 + i) * r * 0.8 * s, 0, 0, 0, s), 0);
    });
    b.geo(ico(0.2), 0xffd22e, M(x, y + 2.55 * s, z, 0, 0.4, 0, s), 0.03);
  },
  snowman: (b, r) => {
    b.geo(sph(r), 0xffffff, M(0, r * 0.75, 0)).geo(sph(r * 0.68), 0xffffff, M(0, r * 1.95, 0)).geo(cone(r * 0.14, r * 0.7, 7), 0xff8a1f, M(0, r * 1.95, r * 0.85, Math.PI / 2, 0, 0), 0.015);
    for (const k of [1, -1]) b.geo(sph(r * 0.09, 6), INK, M(r * 0.24 * k, r * 2.15, r * 0.58), 0);
    b.geo(cyl(r * 0.42, r * 0.42, r * 0.6, 12), INK, M(0, r * 2.8, 0), 0).geo(cyl(r * 0.68, r * 0.68, r * 0.1, 14), INK, M(0, r * 2.52, 0), 0).geo(tor(r * 0.5, r * 0.13, 14), 0xe6194f, M(0, r * 1.45, 0, Math.PI / 2, 0, 0));
  },
};

// jeden kus dráhy = skupina, ktorú vie view.js posúvať podľa core.pose()
function thingMesh(o, map, L, mat, world) {
  const b = new Bag();
  const g = new THREE.Group();
  const id = o.id;
  if (o.k === 'bump') {
    const r = o.r;
    if (o.skin === 'mandla') b.geo(sph(r), 0xe4576a, M(0, r * 0.7, 0, 0, 0, 0, 1, 1.05, 1)).geo(sph(r * 0.2, 8), 0xffd9d4, M(-r * 0.4, r * 1.35, r * 0.45), 0);
    else if (map === 'vianoce') {
      const c = [0xe6194f, 0xffd22e, 0x2f9bff, 0x35c46b][id % 4];
      b.geo(sph(r, 18), c, M(0, r * 0.92, 0)).geo(tor(r * 0.99, r * 0.1, 22), 0xffffff, M(0, r * 0.92, 0, Math.PI / 2, 0, 0), 0).geo(cyl(r * 0.2, r * 0.2, r * 0.3, 10), 0xf4d35e, M(0, r * 1.98, 0), 0.02).geo(tor(r * 0.13, r * 0.04, 10), 0xf4d35e, M(0, r * 2.2, 0), 0);
    } else if (map === 'hrad') {
      b.geo(cyl(r * 0.82, r * 0.82, 0.86, 14), 0x9a6335, M(0, 0.43, 0)).geo(cyl(r, r, 0.3, 14), 0xa86f3e, M(0, 0.43, 0));
      for (const y of [0.16, 0.7]) b.geo(tor(r * 0.86, 0.035, 18), 0x4b505c, M(0, y, 0, Math.PI / 2, 0, 0), 0);
    } else if (map === 'scifi') b.geo(cyl(r * 1.05, r * 1.15, 0.2, 18), 0x8b95b8, M(0, 0.1, 0)).geo(sph(r * 0.86, 16), [0xff2d9a, 0x19d3da, 0xb04dff][id % 3], M(0, r * 1.05, 0)).geo(tor(r * 1, 0.04, 22), 0xffffff, M(0, r * 1.05, 0, Math.PI / 2 + 0.4, 0, 0), 0);
    else if (map === 'oly') parts.stone(b, r, id % 2 ? 0xffd22e : 0xe6194f);
    else if (map === 'telo') parts.virus(b, r, [0x45c26b, 0x9a5be0, 0x2fb4c9][id % 3]);
    else if (map === 'candy') b.geo(dome(r), JELLY[id % 5], M(0, 0.02, 0, 0, 0, 0, 1, 1.35, 1)).geo(sph(r * 0.2, 8), 0xffffff, M(-r * 0.35, r * 1.05, r * 0.3), 0);
    else if (map === 'tatry') parts.snowman(b, r * 0.92);
    else if (map === 'more') {
      b.geo(sph(r), 0xffb347, M(0, r * 0.85, 0)).geo(sph(r * 0.8), 0xfff3d6, M(0, r * 0.7, 0, 0, 0, 0, 1.12), 0);
      for (let i = 0; i < 14; i++) { const a = i * 2.4, u = 0.25 + (i % 4) * 0.22; b.geo(cone(r * 0.12, r * 0.5, 5), 0xd6801c, M(Math.cos(a) * r * Math.cos(u) * 1.1, r * 0.85 + Math.sin(u) * r * 1.1, Math.sin(a) * r * Math.cos(u) * 1.1, Math.sin(a) * (1.57 - u), 0, -Math.cos(a) * (1.57 - u)), 0); }
      for (const k of [1, -1]) b.geo(sph(r * 0.2, 8), 0xffffff, M(r * 0.4 * k, r * 1.2, r * 0.75), 0.015).geo(sph(r * 0.1, 6), INK, M(r * 0.42 * k, r * 1.22, r * 0.93), 0);
    } else if (map === 'vesmir') b.geo(cyl(r, r * 1.1, 0.3, 18), 0x45d99a, M(0, 0.15, 0)).geo(dome(r * 0.85), 0xff7ab8, M(0, 0.3, 0)).geo(tor(r * 1.02, 0.05, 20), 0xffffff, M(0, 0.28, 0, Math.PI / 2, 0, 0), 0);
    else if (map === 'salas') {
      // tekvica
      for (let i = 0; i < 7; i++) b.geo(sph(r * 0.62, 10), i % 2 ? 0xff8a1f : 0xf57a10, M(Math.cos(i * 0.9) * r * 0.42, r * 0.62, Math.sin(i * 0.9) * r * 0.42, 0, 0, 0, 1, 1.05, 1));
      b.geo(cyl(0.05, 0.08, 0.26, 6), 0x4a7a2e, M(0, r * 1.35, 0, 0, 0, 0.2));
    } else {
      b.geo(cyl(r * 0.5, r * 0.62, r * 0.9, 12), 0xfff3e0, M(0, r * 0.45, 0)).geo(dome(r * 1.02), 0xe6194f, M(0, r * 0.75, 0, 0, 0, 0, 1, 0.95, 1));
      for (let i = 0; i < 6; i++) b.geo(sph(r * 0.17, 8), 0xffffff, M(Math.cos(i * 1.05) * r * 0.68, r * 1.38, Math.sin(i * 1.05) * r * 0.68), 0);
    }
  } else if (o.k === 'post') {
    const r = o.r;
    if (o.skin === 'zub') parts.tooth(b, r);
    else if (o.skin === 'stromcek') parts.xmas(b, 0, 0, 0, 0.72);
    else if (o.skin === 'stlp') b.geo(cyl(r, r * 1.15, 0.9, 10), 0x8e95a2, M(0, 0.45, 0)).geo(cyl(r * 1.5, r * 1.5, 0.16, 10), 0xa3a9b5, M(0, 0.95, 0)).geo(cone(r, 0.34, 8), 0xff8a1f, M(0, 1.2, 0), 0.02);
    else if (o.skin === 'tyc') {
      const c = id % 4 < 2 ? 0xe6194f : 0x2f6bff;
      b.geo(cyl(0.06, 0.06, 1.5, 8), c, M(0, 0.75, 0), 0.025).geo(box(0.5, 0.34, 0.04), c, M(0.28, 1.25, 0), 0.025);
    } else if (o.skin === 'kuzel') b.geo(cyl(r * 0.55, r, 0.8, 18), 0xffd22e, M(0, 0.4, 0)).geo(cyl(r * 0.72, r * 0.86, 0.22, 18), 0xffffff, M(0, 0.42, 0, 0, 0, 0, 1.02), 0);
    else if (o.skin === 'strom') parts.pine(b, 0, 0, 0, 0.75);
    else if (o.skin === 'balik') b.geo(cyl(r, r, 0.85, 16), 0xf0c64b, M(0, 0.42, 0)).geo(tor(r * 1.01, 0.035, 18), 0xc79a2a, M(0, 0.25, 0, Math.PI / 2, 0, 0), 0).geo(tor(r * 1.01, 0.035, 18), 0xc79a2a, M(0, 0.6, 0, Math.PI / 2, 0, 0), 0);
    else b.geo(cyl(r, r, 1.9, 10), 0x7a4b2a, M(0, 0.05, 0)).geo(cyl(r * 1.15, r * 1.15, 0.14, 10), 0xf4efe2, M(0, 1.02, 0)).geo(tor(r * 1.1, 0.04, 12), 0xe9d9b0, M(0, 0.72, 0, Math.PI / 2, 0, 0), 0);
  } else if (o.k === 'box') {
    if (map === 'klasika' && o.ang) b.geo(new THREE.ConeGeometry(o.hw * Math.SQRT2, 0.75, 4), id % 2 ? 0xffd22e : 0x6ab8ff, M(0, 0.375, 0, 0, Math.PI / 4, 0));
    else if (map === 'vianoce') parts.gift(b, o.hw * 2, 0.55, o.hh * 2, [0x2f9bff, 0x35c46b, 0xffd22e, 0xb04dff][id % 4], id % 4 === 2 ? 0xe6194f : 0xffffff);
    else {
      const long = o.hw > o.hh;
      const n = Math.max(1, Math.round((Math.max(o.hw, o.hh) * 2) / 0.8));
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5) / n - 0.5) * 2;
        const c = map === 'hrad' ? (i % 2 ? 0x8e95a2 : 0xa3a9b5) : map === 'scifi' ? (i % 2 ? 0x8b95b8 : 0xa9b3d4) : map === 'oly' ? (i % 2 ? 0xffffff : 0xe6194f) : map === 'telo' ? (i % 2 ? 0xfff0d6 : 0xf3dfba) : map === 'candy' ? (i % 2 ? 0xe8b068 : 0xd99a52) : map === 'vesmir' ? (i % 2 ? 0x45d99a : 0xc9c4e8) : map === 'klasika' ? (i % 2 ? 0xe9e1d0 : 0xd8cdb4) : i % 2 ? L.box : col(L.box).offsetHSL(0, 0, 0.06).getHex();
        b.geo(box(long ? (o.hw * 2) / n : o.hw * 2, 0.55, long ? o.hh * 2 : (o.hh * 2) / n), c, M(long ? u * o.hw : 0, 0.275, long ? 0 : u * o.hh), 0.03);
      }
    }
  } else if (o.k === 'mov') {
    const w = o.hw * 2;
    const d = o.hh * 2;
    if (map === 'vianoce') {
      // sane s darčekmi
      const l = w > d;
      const q = l ? M(0, 0, 0) : M(0, 0, 0, 0, Math.PI / 2, 0);
      const [a, c] = [Math.max(w, d), Math.min(w, d)];
      b.geo(box(a, 0.26, c * 0.8), 0xe6194f, q.clone().multiply(M(0, 0.32, 0)));
      for (const k of [1, -1]) b.geo(box(a * 1.05, 0.08, 0.07), 0xffd22e, q.clone().multiply(M(0, 0.08, c * 0.34 * k)), 0.02);
      b.geo(box(a * 0.3, 0.3, c * 0.5), 0x35c46b, q.clone().multiply(M(-a * 0.2, 0.6, 0))).geo(box(a * 0.26, 0.24, c * 0.46), 0x2f9bff, q.clone().multiply(M(a * 0.16, 0.57, 0))).geo(box(a * 0.31, 0.31, 0.07), 0xffffff, q.clone().multiply(M(-a * 0.2, 0.6, 0)), 0);
    } else if (map === 'hrad') {
      // obliehací voz
      const [a, c] = [w, d];
      b.geo(box(a, 0.34, c), 0x8a5a34, M(0, 0.4, 0));
      for (const k of [1, -1]) for (const e of [1, -1]) b.geo(cyl(0.2, 0.2, 0.09, 12), 0x5b3a22, M(a * 0.34 * e, 0.2, c * 0.5 * k, Math.PI / 2, 0, 0), 0.02);
      b.geo(cone(Math.min(a, c) * 0.6, 0.5, 4), 0xe6194f, M(0, 0.85, 0, 0, Math.PI / 4, 0));
    } else if (map === 'scifi') {
      b.geo(box(w, 0.36, d), 0xc9d2ea, M(0, 0.36, 0)).geo(box(w * 0.6, 0.22, d * 0.7), 0x19d3da, M(0, 0.62, 0)).geo(box(w * 1.02, 0.07, d * 1.02), 0xff2d9a, M(0, 0.3, 0), 0);
    } else if (map === 'oly') {
      // brankár v hokejovej výstroji
      b.geo(box(w * 0.9, 0.55, d * 0.9), 0x2f6bff, M(0, 0.42, 0)).geo(sph(0.24), 0xffffff, M(0, 0.95, 0)).geo(box(0.3, 0.2, 0.08), INK, M(0, 0.93, 0.2), 0);
      for (const k of [1, -1]) b.geo(box(w * 0.36, 0.42, d * 1.1), 0xffffff, M(w * 0.26 * k, 0.21, 0), 0.03);
      b.geo(box(w * 0.7, 0.07, 0.07), 0xffd22e, M(w * 0.2, 0.1, d * 0.8), 0.02);
    } else if (map === 'telo') {
      b.geo(sph(0.5), 0xffd75e, M(0, 0.32, 0, 0, 0, 0, w * 1.02, 0.95, d * 1.02)).geo(sph(0.2, 8), 0xfff0b0, M(-w * 0.2, 0.62, d * 0.15), 0);
    } else if (map === 'tatry' && o.hh > 0.4) {
      b.geo(box(w * 0.6, 0.5, d * 0.62), 0xe6194f, M(0, 0.42, 0.06)).geo(box(w * 0.34, 0.42, d * 0.36), 0x8ff5ff, M(0, 0.86, 0.12)).geo(box(w * 0.4, 0.08, d * 0.42), 0xe6194f, M(0, 1.1, 0.12));
      for (const k of [1, -1]) b.geo(box(w * 0.18, 0.32, d * 0.95), INK, M(w * 0.36 * k, 0.17, 0), 0);
      b.geo(box(w, 0.4, 0.1), 0xffd22e, M(0, 0.24, -d * 0.47, -0.2, 0, 0));
    } else if (map === 'salas') {
      b.geo(box(w * 0.9, 0.4, d * 0.9), 0x2f9e44, M(0, 0.45, 0)).geo(box(w * 0.8, 0.45, d * 0.34), 0x8ff5ff, M(0, 0.86, d * 0.2)).geo(cyl(0.05, 0.05, 0.4, 8), INK, M(0, 0.82, -d * 0.3), 0);
      for (const k of [1, -1]) b.geo(cyl(0.3, 0.3, 0.14, 14), INK, M(w * 0.45 * k, 0.3, d * 0.22, 0, 0, Math.PI / 2), 0).geo(cyl(0.18, 0.18, 0.14, 12), INK, M(w * 0.45 * k, 0.18, -d * 0.3, 0, 0, Math.PI / 2), 0).geo(cyl(0.12, 0.12, 0.17, 10), 0xffd22e, M(w * 0.45 * k, 0.3, d * 0.22, 0, 0, Math.PI / 2), 0);
    } else if (map === 'candy') {
      b.geo(box(w, 0.2, d), 0xb9713a, M(0, 0.14, 0)).geo(box(w * 0.98, 0.16, d * 0.98), 0xfff0f6, M(0, 0.32, 0), 0).geo(box(w, 0.2, d), 0xb9713a, M(0, 0.5, 0));
    } else if (map === 'vesmir') {
      b.geo(box(w, 0.5, d), 0xc9c4e8, M(0, 0.3, 0)).geo(box(w * 1.03, 0.1, d * 1.03), 0xff7ab8, M(0, 0.3, 0), 0).geo(sph(0.09, 8), 0xffd22e, M(0, 0.62, 0));
    } else b.geo(box(w, 0.55, d), L.box, M(0, 0.275, 0));
  } else if (o.k === 'walk') {
    const s = o.r / 0.5;
    const kind = { candy: 'cookie', more: 'crab', tatry: 'goat', vesmir: id % 2 ? 'ufo' : 'rock', salas: 'sheep', klasika: 'hedgehog', oly: 'penguin', telo: 'cell', vianoce: 'deer', hrad: 'knight', scifi: 'robot' }[world.name === 'Kapor vo vani' ? 'x' : map] || 'carp';
    parts[kind](b, s);
    g.userData.walk = kind;
  } else if (o.k === 'spin') {
    const hub = map === 'candy' ? 0xfffdf7 : map === 'vesmir' ? 0xffd22e : 0xffd22e;
    b.geo(cyl(0.26, 0.3, 0.72, 16), hub, M(0, 0.36, 0));
    for (let k = 0; k < o.arms; k++) {
      const a = -(Math.PI * k) / o.arms;
      const n = Math.round((o.len * 2) / 0.45);
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5) / n - 0.5) * 2 * o.len;
        const c = map === 'scifi' ? (i % 2 ? 0xff2d9a : 0xff8ac6) : map === 'hrad' ? (i % 2 ? 0x4b505c : 0x6b6f7b) : map === 'vianoce' ? (i % 2 ? 0x2f9e5f : 0xffffff) : map === 'oly' ? (i % 2 ? 0x2f6bff : 0xffffff) : map === 'candy' ? (i % 2 ? 0xe6194f : 0xffffff) : map === 'vesmir' ? (i % 2 ? 0x2f7bff : 0x6aa8ff) : map === 'salas' ? (i % 2 ? 0xa86a3a : 0xc08a52) : i % 2 ? 0xe6194f : 0xfffdf7;
        b.geo(box((o.len * 2) / n, 0.36, o.th * 2), c, M(Math.cos(a) * u, 0.32, -Math.sin(a) * u, 0, a, 0), 0.03);
      }
      if (map === 'candy') for (const e of [1, -1]) b.geo(cyl(0.36, 0.36, 0.16, 20), 0xff7ab8, M(Math.cos(a) * e * (o.len - 0.2), 0.68, -Math.sin(a) * e * (o.len - 0.2), Math.PI / 2, 0, 0)).geo(tor(0.2, 0.045, 16), 0xffffff, M(Math.cos(a) * e * (o.len - 0.2), 0.68, -Math.sin(a) * e * (o.len - 0.2) + 0.09, 0, 0, 0), 0);
    }
  } else if (o.k === 'gate') {
    const w = o.hw * 2;
    const d = o.hh * 2;
    const long = w > d;
    const len = Math.max(w, d);
    const door = new Bag();
    if (map === 'more') {
      // chápadlá krakena
      const n = Math.max(2, Math.round(len / 0.55));
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5) / n - 0.5) * len;
        for (let j = 0; j < 4; j++) door.geo(sph(0.26 - j * 0.045, 10), j % 2 ? 0x8a3fd1 : 0x7a33bd, M(long ? u : Math.sin(j) * 0.08, 0.15 + j * 0.3, long ? Math.sin(j) * 0.08 : u), 0.03);
      }
    } else {
      const n = Math.max(2, Math.round(len / 0.35));
      const [d1, d2] = map === 'scifi' ? [0xff2d55, 0xff8aa0] : map === 'hrad' ? [0x4b505c, 0x8e95a2] : map === 'vianoce' ? [0xe6194f, 0x2f9e5f] : map === 'telo' ? [0xe32636, 0xc41c30] : map === 'oly' ? [0xe6194f, 0xffffff] : [0xffd22e, INK];
      for (let i = 0; i < n; i++) door.geo(box(long ? len / n : d < w ? d : w, 0.62, long ? d : len / n), i % 2 ? d1 : d2, M(long ? ((i + 0.5) / n - 0.5) * len : 0, 0.32, long ? 0 : ((i + 0.5) / n - 0.5) * len), 0.02);
      const post = map === 'scifi' ? 0x8b95b8 : map === 'hrad' ? 0x8a5a34 : map === 'vianoce' ? 0xffffff : map === 'oly' ? 0x2f6bff : map === 'telo' ? 0xe4576a : map === 'salas' ? 0xa83232 : map === 'klasika' ? 0xe9e1d0 : L.box;
      for (const k of [1, -1]) b.geo(box(0.16, 1.45, 0.16), post, M(long ? (k * (len + 0.1)) / 2 : 0, 0.72, long ? 0 : (k * (len + 0.1)) / 2));
      b.geo(box(long ? len + 0.42 : 0.24, 0.2, long ? 0.24 : len + 0.42), post, M(0, 1.5, 0));
      if (map === 'klasika') {
        // veterný mlyn: bránka je jeho vchod, lopatky pozerajú na odpalisko
        const house = new THREE.Group();
        const hb = new Bag();
        hb.geo(cyl(0.72, 1, 1.9, 10), 0xfff3e0, M(-0.25, 2.5, 0)).geo(cone(0.92, 0.95, 10), 0xb5472f, M(-0.25, 3.9, 0)).geo(box(0.12, 0.5, 0.42), 0x6ab8ff, M(0.62, 2.2, 0), 0.03);
        house.add(hb.build(mat));
        const mill = new Bag();
        for (let k = 0; k < 4; k++) {
          const q = M(0, 0, 0, (k * Math.PI) / 2, 0, 0);
          mill.geo(box(0.08, 1.7, 0.1), 0x8a5a34, q.clone().multiply(M(0, 0.85, 0)), 0.02).geo(box(0.05, 1.25, 0.42), k % 2 ? 0xe6194f : 0xfffdf7, q.clone().multiply(M(0, 1.05, 0.24)), 0.03);
        }
        mill.geo(sph(0.17, 10), 0xffd22e, M(0.06, 0, 0));
        const mm = mill.build(mat);
        mm.name = 'blades';
        mm.position.set(0.72, 3.05, 0);
        mm.userData.slow = true;
        house.add(mm);
        house.rotation.y = long ? (world.tee.y > o.y ? -Math.PI / 2 : Math.PI / 2) : world.tee.x > o.x ? 0 : Math.PI;
        g.add(house);
      }
    }
    const dm = door.build(mat);
    dm.name = 'door';
    g.add(dm);
    g.userData.sink = map === 'more';
  } else if (o.k === 'port') {
    const c = [0x2f7bff, 0xff8a1f, 0x35c46b, 0xb04dff][id % 4];
    const ring = (x, y, z, open) => {
      if (map === 'candy') b.geo(tor(0.52, 0.17, 24), 0xd99a52, M(x, y + 0.08, z, Math.PI / 2, 0, 0)).geo(tor(0.52, 0.13, 24), open ? c : 0xffffff, M(x, y + 0.15, z, Math.PI / 2, 0, 0), 0);
      else if (map === 'vianoce') {
        // komín
        for (const [a, q, w1, d1] of [[0, 0.56, 1.3, 0.2], [0, -0.56, 1.3, 0.2], [0.56, 0, 0.2, 0.95], [-0.56, 0, 0.2, 0.95]]) b.geo(box(w1, 0.16, d1), 0xb5472f, M(x + a, y + 0.06, z + q), 0.03);
        b.geo(tor(0.5, 0.05, 24), 0xffffff, M(x, y + 0.13, z, Math.PI / 2, 0, 0), 0);
      } else b.geo(tor(0.54, 0.1, 24), c, M(x, y + 0.06, z, Math.PI / 2, 0, 0));
      b.geo(new THREE.CircleGeometry(0.48, 24), open ? INK : c, M(x, y + 0.03, z, -Math.PI / 2, 0, 0), 0);
    };
    ring(0, 0, 0, true);
    ring(o.tx - o.x, o.tz - o.z, o.ty - o.y, false);
    // šípka, kam loptička vyletí
    for (const u of [0.75, 1.05]) b.geo(cone(0.16, 0.3, 3), c, M(o.tx - o.x + Math.cos(o.dir) * u, o.tz - o.z + 0.03, o.ty - o.y + Math.sin(o.dir) * u, 0, -o.dir - Math.PI / 2 - Math.PI / 2, 0, 1).multiply(M(0, 0, 0, 0, 0, Math.PI / 2, 0.8, 1, 0.12)), 0);
  } else if (o.k === 'gun') {
    b.geo(cyl(0.62, 0.68, 0.16, 20), 0x8a5a34, M(0, 0.02, 0)).geo(new THREE.CircleGeometry(0.46, 20), INK, M(0, 0.115, 0, -Math.PI / 2, 0, 0), 0);
    const q = M(0, 0, 0, 0, -o.dir, 0).multiply(M(0.3, 0.62, 0, 0, 0, -Math.PI / 2 + 0.55));
    b.geo(cyl(0.3, 0.36, 1.3, 16), 0x3c3646, q).geo(tor(0.31, 0.07, 16), 0xffd22e, q.clone().multiply(M(0, 0.62, 0, Math.PI / 2, 0, 0))).geo(new THREE.CircleGeometry(0.24, 16), INK, q.clone().multiply(M(0, 0.662, 0, -Math.PI / 2, 0, 0)), 0);
    for (const k of [1, -1]) b.geo(cyl(0.34, 0.34, 0.12, 14), 0x8a5a34, M(0, 0, 0, 0, -o.dir, 0).multiply(M(-0.1, 0.4, 0.48 * k, Math.PI / 2, 0, 0)));
  } else if (o.k === 'well') {
    if (o.r) {
      const c = o.f < 0 ? 0xff2d55 : [0xff8a1f, 0x2fb9ff, 0xff7ab8][id % 3];
      b.geo(sph(o.r * 1.05, 20), c, M(0, o.r * 0.75, 0)).geo(tor(o.r * 1.55, 0.07, 28), 0xfff3d6, M(0, o.r * 0.75, 0, Math.PI / 2 - 0.25, 0.2, 0)).geo(sph(o.r * 0.32, 10), col(c).offsetHSL(0, 0, -0.12).getHex(), M(-o.r * 0.55, o.r * 1.25, o.r * 0.5), 0);
    }
    // dosah príťažlivosti
    const disc = new THREE.Mesh(new THREE.RingGeometry(o.R * 0.94, o.R, 48), new THREE.MeshBasicMaterial({ color: map === 'more' ? 0x0f6fa8 : o.f < 0 ? 0xff2d55 : 0xffffff, transparent: true, opacity: o.f < 0 ? 0.7 : 0.35, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.03;
    g.add(disc);
    const swirl = new THREE.Group();
    for (let k = 0; k < 3; k++) for (let i = 0; i < 9; i++) {
      const a = (k * Math.PI * 2) / 3 + i * 0.34;
      const rr = o.R * (0.88 - i * 0.075);
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.05 + i * 0.012, 8), new THREE.MeshBasicMaterial({ color: map === 'more' ? 0xe6f8ff : 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(Math.cos(a) * rr, 0.035, Math.sin(a) * rr);
      swirl.add(m);
    }
    swirl.name = 'swirl';
    g.add(swirl);
    if (o.sink) {
      const hole = new THREE.Mesh(new THREE.CircleGeometry(map === 'more' || map === 'telo' ? 1.1 : 0.62, 32), new THREE.MeshBasicMaterial({ color: map === 'more' ? 0x0b4f7d : map === 'telo' ? 0x6f9421 : 0x05030d }));
      hole.rotation.x = -Math.PI / 2;
      hole.position.y = map === 'more' || map === 'telo' ? BASE + 0.08 : 0.025;
      g.add(hole);
      if (map !== 'more' && map !== 'telo') b.geo(tor(0.66, 0.07, 30), 0xff8a1f, M(0, 0.05, 0, Math.PI / 2, 0, 0), 0);
    }
  } else if (o.k === 'fan') {
    const st = new THREE.Group();
    st.name = 'wind';
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.05), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }));
      m.rotation.set(-Math.PI / 2, 0, -o.dir);
      m.userData.u = i / 16;
      m.userData.v = ((i * 0.618) % 1) * 2 - 1;
      m.position.y = 0.12 + (i % 4) * 0.16;
      st.add(m);
    }
    g.add(st);
    if (map === 'telo') return finish();
    // vrtuľa pri okraji, odkiaľ fúka
    // stojí vždy mimo dráhy, aby nevyzerala ako prekážka, cez ktorú sa dá prejsť
    let far = (Math.abs(Math.cos(o.dir)) > 0.5 ? o.hw : o.hh) + 0.6;
    while (world.tileAt(o.x - Math.cos(o.dir) * far, o.y - Math.sin(o.dir) * far)) far += 0.4;
    const mill = new THREE.Group();
    mill.position.set(-Math.cos(o.dir) * far, 0, -Math.sin(o.dir) * far);
    mill.rotation.y = -o.dir;
    if (map === 'hrad') {
      // drak, ktorý fúka na dráhu
      const d = new Bag();
      d.geo(cyl(0.34, 0.5, 2.2, 10), 0x3f9a4a, M(-0.5, 0.6, 0, 0, 0, -0.35)).geo(box(1.1, 0.55, 0.75), 0x4bb058, M(0.1, 1.75, 0)).geo(box(0.7, 0.2, 0.66), 0x3f9a4a, M(0.35, 1.38, 0, 0, 0, -0.25)).geo(cone(0.24, 0.8, 8), 0xff8a1f, M(0.95, 1.5, 0, 0, 0, -Math.PI / 2 - 0.15), 0.03);
      for (const k of [1, -1]) d.geo(sph(0.15, 10), 0xffffff, M(0.12, 2.1, 0.24 * k), 0.02).geo(sph(0.07, 8), INK, M(0.24, 2.12, 0.26 * k), 0).geo(cone(0.1, 0.45, 7), 0xf4e1a6, M(-0.35, 2.2, 0.24 * k, 0, 0, 0.6), 0.02);
      mill.add(d.build(mat));
    } else {
      const rot = new Bag();
      for (let k = 0; k < 3; k++) rot.geo(box(0.08, 0.75, 0.26), 0xffd22e, M(0, 0, 0, (k * Math.PI * 2) / 3, 0, 0).multiply(M(0, 0.42, 0, 0, 0.5, 0)));
      rot.geo(sph(0.13, 10), 0xe6194f, M(0.08, 0, 0));
      const rm = rot.build(mat);
      rm.name = 'blades';
      rm.position.set(0, 0.95, 0);
      const pole = new Bag();
      pole.geo(box(0.14, 1.9, 0.14), 0x8a5c38, M(-0.14, 0, 0));
      mill.add(rm, pole.build(mat));
    }
    g.add(mill);
  }
  return finish();
  function finish() {
    if (b.p.length) g.add(b.build(mat));
    g.position.set(o.x, o.z, o.y);
    return g;
  }
}

// ---------------------------------------------------------------- okolie dráhy
function scenery(w, map, L, mat) {
  const b = new Bag();
  const rnd = rng(w.W * 131 + w.H * 17 + w.name.length * 7 + 3);
  const X = w.W * T;
  const Y = w.H * T;
  const taken = [];
  const free = (x, y, r, pad) => {
    for (let a = 0; a < 12; a++) for (const q of [0, 0.5, 1]) {
      const px = x + Math.cos(a * 0.5236) * (r + pad) * q;
      const py = y + Math.sin(a * 0.5236) * (r + pad) * q;
      const i = Math.floor(px / T);
      const j = Math.floor(py / T);
      if (w.at(i, j) || w.ch(i, j) === '~') return false;
    }
    return taken.every((t) => Math.hypot(t[0] - x, t[1] - y) > t[2] + r + 0.3);
  };
  const put = (n, r, pad, reach, fn) => {
    for (let k = 0, tries = 0; k < n && tries < n * 14; tries++) {
      const x = -reach + rnd() * (X + reach * 2);
      const y = -reach + rnd() * (Y + reach * 2);
      if (!free(x, y, r, pad)) continue;
      taken.push([x, y, r]);
      b.mark(x, BASE, y);
      fn(x, y, 0.8 + rnd() * 0.5, rnd);
      k++;
    }
  };
  const z = BASE;
  if (map === 'candy') {
    put(9, 0.7, 1.4, 8, (x, y, s) => {
      const c = JELLY[Math.floor(rnd() * 5)];
      b.geo(cyl(0.09, 0.09, 2, 8), 0xffffff, M(x, z + 1, y, 0, 0, 0, s)).geo(cyl(0.75, 0.75, 0.22, 24), c, M(x, z + 2.4 * s, y, Math.PI / 2, 0, 0, s)).geo(tor(0.48, 0.07, 22), 0xffffff, M(x, z + 2.4 * s, y + 0.12 * s, 0, 0, 0, s), 0).geo(tor(0.2, 0.06, 16), 0xffffff, M(x, z + 2.4 * s, y + 0.12 * s, 0, 0, 0, s), 0);
    });
    put(8, 0.9, 0.7, 9, (x, y, s) => b.geo(cyl(0.75, 0.5, 0.8, 14), 0x6ab8ff, M(x, z + 0.4 * s, y, 0, 0, 0, s)).geo(sph(0.78), 0xffc3dc, M(x, z + 0.95 * s, y, 0, 0, 0, s, s * 0.7, s)).geo(sph(0.5), 0xffe3ef, M(x, z + 1.35 * s, y, 0, 0, 0, s, s * 0.75, s)).geo(sph(0.17), 0xe6194f, M(x, z + 1.8 * s, y, 0, 0, 0, s)));
    // penové cukríky: bledé, aby sa neplietli so želé na dráhe
    put(9, 0.6, 0.5, 9, (x, y, s) => b.geo(cyl(0.42, 0.42, 0.6, 14), rnd() < 0.5 ? 0xfff6fa : 0xffd3e4, M(x, z + 0.3, y, 0.2, 0, rnd() * 0.5, s)));
    put(6, 0.8, 0.5, 9, (x, y, s) => b.geo(tor(0.6, 0.28, 22), 0xd99a52, M(x, z + 0.2, y, Math.PI / 2, 0, 0, s)).geo(tor(0.6, 0.23, 22), JELLY[Math.floor(rnd() * 5)], M(x, z + 0.32, y, Math.PI / 2, 0, 0, s), 0));
  } else if (map === 'more') {
    put(6, 1.7, 1.2, 10, (x, y, s) => {
      b.geo(dome(1.6), 0xf4dca0, M(x, z - 0.1, y, 0, 0, 0, s, s * 0.35, s));
      for (let i = 0; i < 5; i++) b.geo(cyl(0.13, 0.16, 0.55, 8), 0x9a6a3e, M(x + i * i * 0.04 * s, z + (0.6 + i * 0.5) * s, y, 0, 0, -i * 0.08, s), 0.03);
      for (let i = 0; i < 7; i++) b.geo(cone(0.28, 1.5, 4), 0x3aa655, M(x + (0.64 + Math.cos(i * 0.9) * 0.6) * s, z + 3.02 * s, y + Math.sin(i * 0.9) * 0.6 * s, Math.sin(i * 0.9) * 1.85, 0, -Math.cos(i * 0.9) * 1.85, s, s, s * 0.35));
    });
    put(2, 1.9, 1.8, 11, (x, y, s) => {
      b.geo(sph(1.1), 0xe6194f, M(x, z + 0.15, y, 0, 0, 0, s * 1.5, s * 0.55, s * 0.7)).geo(cyl(0.06, 0.06, 2.6, 8), 0x7a4b2a, M(x, z + 1.9 * s, y, 0, 0, 0, s)).geo(cone(0.9, 2, 3), 0xfffdf7, M(x + 0.35 * s, z + 2 * s, y, 0, 0, 0, s, s, s * 0.12));
    });
    put(1, 1.4, 2.5, 11, (x, y) => {
      for (let i = 0; i < 5; i++) b.geo(cyl(0.72 - i * 0.07, 0.79 - i * 0.07, 0.8, 16), i % 2 ? 0xffffff : 0xe6194f, M(x, z + 0.5 + i * 0.8, y));
      b.geo(cyl(0.34, 0.34, 0.5, 12), 0xffd22e, M(x, z + 4.75, y)).geo(cone(0.52, 0.55, 14), 0x17131c, M(x, z + 5.25, y), 0);
    });
    put(12, 0.6, 0.4, 9, (x, y, s) => b.geo(ico(0.55), 0x8d93a5, M(x, z, y, x, y, 0, s)));
  } else if (map === 'tatry') {
    for (let i = 0; i < 9; i++) {
      const a = i * 0.698 + 0.3;
      const d = Math.max(X, Y) * 0.5 + 24;
      const h = 9 + rnd() * 9;
      const [px, py] = [X / 2 + Math.cos(a) * d, Y / 2 + Math.sin(a) * d];
      if (Math.sin(a) > 0.55) continue; // zo strany kamery nech nič nezacláňa
      b.mark(px, z, py);
      b.geo(cone(h * 0.75, h, 6), 0x8297ad, M(px, z + h / 2, py, 0, i, 0), 0.08).geo(cone(h * 0.33, h * 0.42, 6), 0xffffff, M(px, z + h * 0.805, py, 0, i, 0, 1.06), 0.06);
    }
    put(20, 0.8, 1.3, 10, (x, y, s) => parts.pine(b, x, z, y, s * 1.15));
    put(1, 1.8, 2.2, 9, (x, y) => {
      b.geo(box(2.4, 1.3, 1.9), 0x8a5c38, M(x, z + 0.65, y)).geo(cyl(0.02, 1.75, 1.3, 4), 0xf4faff, M(x, z + 1.95, y, 0, Math.PI / 4, 0, 1.12, 1, 0.95)).geo(box(0.5, 0.8, 0.1), 0x5b3a22, M(x, z + 0.4, y + 0.96), 0.02);
      for (const k of [1, -1]) b.geo(box(0.42, 0.42, 0.08), 0xffd22e, M(x + 0.78 * k, z + 0.72, y + 0.96), 0.03);
    });
    put(8, 0.5, 0.3, 8, (x, y, s) => b.geo(dome(0.7), 0xffffff, M(x, z, y, 0, 0, 0, s, s * 0.5, s)));
  } else if (map === 'vianoce') {
    put(12, 0.9, 1.4, 10, (x, y, s) => parts.xmas(b, x, z, y, s * 1.25));
    put(3, 1.8, 2.2, 10, (x, y) => {
      const c = [0xe07a5f, 0xf2cc8f, 0x81b29a][Math.floor(rnd() * 3)];
      b.geo(box(2.4, 1.5, 1.9), c, M(x, z + 0.75, y)).geo(cyl(0.02, 1.8, 1.4, 4), 0xffffff, M(x, z + 2.2, y, 0, Math.PI / 4, 0, 1.12, 1, 0.95)).geo(box(0.36, 1, 0.36), 0xb5472f, M(x + 0.7, z + 2.4, y)).geo(box(0.5, 0.85, 0.1), 0x7a2b33, M(x, z + 0.42, y + 0.96), 0.02);
      for (const k of [1, -1]) b.geo(box(0.44, 0.44, 0.08), 0xffe15e, M(x + 0.78 * k, z + 0.85, y + 0.96), 0.03);
    });
    put(9, 0.6, 0.6, 8, (x, y, s) => {
      const h = 0.5 + rnd() * 0.5;
      const c = [0xe6194f, 0x2f9bff, 0x35c46b, 0xb04dff][Math.floor(rnd() * 4)];
      b.geo(box(0.8, h, 0.8), c, M(x, z + h / 2, y, 0, x, 0, s)).geo(box(0.82, h * 1.02, 0.16), 0xffffff, M(x, z + h / 2, y, 0, x, 0, s), 0).geo(box(0.16, h * 1.02, 0.82), 0xffffff, M(x, z + h / 2, y, 0, x, 0, s), 0);
    });
    put(4, 0.7, 0.8, 8, (x, y) => {
      b.geo(sph(0.55), 0xffffff, M(x, z + 0.4, y)).geo(sph(0.38), 0xffffff, M(x, z + 1.1, y)).geo(cone(0.08, 0.36, 7), 0xff8a1f, M(x, z + 1.12, y + 0.46, Math.PI / 2, 0, 0), 0.015).geo(cone(0.34, 0.55, 12), 0xe6194f, M(x, z + 1.62, y)).geo(sph(0.1, 8), 0xffffff, M(x, z + 1.92, y), 0.02).geo(tor(0.32, 0.08, 14), 0x35c46b, M(x, z + 0.8, y, Math.PI / 2, 0, 0), 0.02);
      for (const k of [1, -1]) b.geo(sph(0.05, 6), INK, M(x + 0.13 * k, z + 1.2, y + 0.34), 0);
    });
    put(4, 0.3, 0.8, 6, (x, y) => b.geo(cyl(0.07, 0.1, 2.4, 8), INK, M(x, z + 1.2, y), 0).geo(box(0.42, 0.55, 0.42), 0xffe15e, M(x, z + 2.6, y)).geo(cone(0.38, 0.3, 4), INK, M(x, z + 3, y, 0, Math.PI / 4, 0), 0));
  } else if (map === 'hrad') {
    // hrad na obzore
    const [hx, hy] = [X / 2, -15];
    b.mark(hx, z, hy);
    b.geo(box(15, 4.4, 2), 0x8e95a2, M(hx, z + 2.2, hy), 0.07);
    for (let i = 0; i < 10; i++) b.geo(box(0.8, 0.7, 2.1), 0xa3a9b5, M(hx - 6.75 + i * 1.5, z + 4.7, hy), 0.05);
    for (const [k, h] of [[-7.5, 8], [7.5, 8], [-2.6, 10.5], [2.6, 10.5]]) b.geo(cyl(1.5, 1.65, h, 14), 0xa3a9b5, M(hx + k, z + h / 2, hy), 0.07).geo(cone(2, 2.8, 14), 0xb5472f, M(hx + k, z + h + 1.4, hy), 0.07).geo(cyl(0.05, 0.05, 1.6, 6), INK, M(hx + k, z + h + 3.4, hy), 0).geo(box(1, 0.5, 0.05), k < 0 ? 0xe6194f : 0x2f7bff, M(hx + k + 0.5, z + h + 3.9, hy), 0.03).geo(box(0.4, 0.8, 0.1), INK, M(hx + k, z + h * 0.7, hy + 1.52), 0);
    b.geo(cyl(1.2, 1.2, 0.2, 20), INK, M(hx, z + 1.6, hy + 1.02, Math.PI / 2, 0, 0), 0).geo(box(2.4, 1.7, 0.2), INK, M(hx, z + 0.8, hy + 1.02), 0);
    put(9, 1, 1.5, 9, (x, y, s) => parts.tree(b, x, z, y, s * 1.2, rnd() < 0.5 ? 0x4c8f45 : 0x6aa04a));
    put(4, 1.1, 1.2, 8, (x, y) => {
      const c = [0xe6194f, 0x2f7bff, 0xffd22e, 0x8a3fd1][Math.floor(rnd() * 4)];
      b.geo(cyl(0.95, 0.95, 1.1, 12), 0xfff3e0, M(x, z + 0.55, y)).geo(cone(1.25, 1.2, 12), c, M(x, z + 1.7, y)).geo(cyl(0.04, 0.04, 0.8, 6), INK, M(x, z + 2.5, y), 0).geo(box(0.5, 0.26, 0.04), c, M(x + 0.26, z + 2.8, y), 0.02);
    });
    put(5, 0.4, 0.8, 7, (x, y) => b.geo(cyl(0.05, 0.07, 1.5, 7), 0x7a4b2a, M(x, z + 0.75, y), 0.02).geo(cone(0.18, 0.5, 8), 0xff8a1f, M(x, z + 1.7, y), 0.03).geo(cone(0.1, 0.3, 7), 0xffe15e, M(x, z + 1.65, y + 0.12), 0));
    put(6, 0.6, 0.5, 8, (x, y, s) => parts.hay(b, x, z, y, s * 0.9));
  } else if (map === 'scifi') {
    // mesto v diaľke, svietiace veže a pulty
    for (let i = 0; i < 16; i++) {
      const a = i * 0.39 + 0.2;
      const d = Math.max(X, Y) * 0.5 + 18 + (i % 3) * 4;
      const [px, py] = [X / 2 + Math.cos(a) * d, Y / 2 + Math.sin(a) * d];
      if (Math.sin(a) > 0.6) continue;
      const h = 5 + rnd() * 10;
      b.mark(px, z, py);
      b.geo(box(3, h, 3), 0x232c52, M(px, z + h / 2, py, 0, a, 0), 0.07);
      for (let k = 1; k < h - 1; k += 1.3) b.geo(box(3.06, 0.18, 3.06), [0x19d3da, 0xff2d9a, 0xffd22e][(i + Math.floor(k)) % 3], M(px, z + k, py, 0, a, 0), 0);
    }
    put(9, 0.6, 1, 8, (x, y) => {
      const c = [0x19d3da, 0xff2d9a, 0xb04dff][Math.floor(rnd() * 3)];
      b.geo(cyl(0.5, 0.62, 0.3, 14), 0x8b95b8, M(x, z + 0.15, y)).geo(cyl(0.3, 0.3, 1.5, 14), c, M(x, z + 1, y)).geo(cyl(0.44, 0.4, 0.26, 14), 0x8b95b8, M(x, z + 1.85, y));
    });
    put(6, 0.8, 0.8, 8, (x, y) => b.geo(box(1.2, 0.9, 0.7), 0x3a4775, M(x, z + 0.45, y)).geo(box(1.05, 0.55, 0.08), 0x19d3da, M(x, z + 1.15, y - 0.1, -0.35, 0, 0)).geo(box(0.7, 0.07, 0.07), 0xff2d9a, M(x, z + 0.6, y + 0.36), 0));
    put(9, 0.5, 0.5, 8, (x, y, s) => b.geo(box(0.7, 0.7, 0.7), 0x8b95b8, M(x, z + 0.35, y, 0, x, 0, s)).geo(box(0.72, 0.12, 0.72), 0xffd22e, M(x, z + 0.35, y, 0, x, 0, s), 0));
  } else if (map === 'oly') {
    // tribúny s divákmi za ďalekou stranou, oheň, vlajky a reflektory
    for (const [ox, oy, rot, len] of [[X / 2, -8.5, 0, Math.max(12, X)], [-9, Y / 2, Math.PI / 2, Math.max(12, Y)], [X + 9, Y / 2, -Math.PI / 2, Math.max(12, Y)]]) {
      const base = M(ox, z, oy, 0, rot, 0);
      b.mark(ox, z, oy);
      for (let k = 0; k < 4; k++) {
        b.geo(box(len, 0.8, 1.1), k % 2 ? 0x2f6bff : 0xffffff, base.clone().multiply(M(0, 0.4 + k * 0.8, -k * 1.1)), 0.04);
        for (let i = 0; i < len / 0.95; i++) if (rnd() < 0.8) {
          const px = -len / 2 + 0.5 + i * 0.95;
          b.geo(sph(0.24, 6), [0xffd3b0, 0xe9b184, 0xc98a5a][Math.floor(rnd() * 3)], base.clone().multiply(M(px, 1.62 + k * 0.8, -k * 1.1)), 0).geo(cyl(0.2, 0.3, 0.55, 6), [0xe6194f, 0xffd22e, 0x35c46b, 0xff8a1f, 0x8a3fd1, 0xffffff][Math.floor(rnd() * 6)], base.clone().multiply(M(px, 1.12 + k * 0.8, -k * 1.1)), 0);
        }
      }
    }
    put(1, 1.4, 2, 7, (x, y) => {
      b.geo(cyl(0.35, 0.6, 2.6, 12), 0xffffff, M(x, z + 1.3, y)).geo(cyl(1, 0.4, 0.7, 16), 0xffd22e, M(x, z + 2.9, y)).geo(cone(0.7, 1.5, 9), 0xff8a1f, M(x, z + 3.9, y), 0.04).geo(cone(0.4, 1, 8), 0xffe15e, M(x + 0.15, z + 3.7, y + 0.35), 0);
    });
    put(7, 0.4, 1.3, 6, (x, y) => {
      const c = [0xe6194f, 0x2f6bff, 0x35c46b, 0xffd22e, 0x8a3fd1][Math.floor(rnd() * 5)];
      b.geo(cyl(0.05, 0.05, 3, 8), 0xffffff, M(x, z + 1.5, y), 0.02).geo(box(1.1, 0.24, 0.04), 0xffffff, M(x + 0.56, z + 2.82, y), 0.02).geo(box(1.1, 0.24, 0.04), c, M(x + 0.56, z + 2.58, y), 0.02);
    });
    put(9, 0.8, 1.3, 9, (x, y, s) => parts.pine(b, x, z, y, s));
    put(6, 0.5, 0.4, 8, (x, y, s) => b.geo(dome(0.7), 0xffffff, M(x, z, y, 0, 0, 0, s, s * 0.5, s)));
  } else if (map === 'telo') {
    // rebrá v diaľke, krvinky, klky a zatúlané pilulky
    for (let i = 0; i < 6; i++) {
      const px = X / 2 + (i - 2.5) * 7;
      b.mark(px, z, -13);
      b.geo(tor(8, 0.55, 26, Math.PI), 0xfff0d6, M(px, z - 1, -13, 0, 0.35, 0, 0.8, 1.15, 1), 0.08);
    }
    put(16, 0.7, 0.7, 9, (x, y, s) => b.geo(tor(0.42, 0.24, 18), 0xe32636, M(x, z + 0.35 + rnd() * 1.6, y, 1.2 + rnd(), rnd() * 3, 0, s)).geo(cyl(0.42, 0.42, 0.18, 14), 0xb5182a, M(x, z + 0.35, y, 0, 0, 0, 0.01), 0));
put(20, 0.5, 0.3, 9, (x, y, s) => {
      for (let k = 0; k < 3; k++) b.geo(cone(0.24, 0.9 + k * 0.35, 8), k % 2 ? 0xd1465a : 0xe4576a, M(x + Math.cos(k * 2.1) * 0.24, z + 0.4 + k * 0.16, y + Math.sin(k * 2.1) * 0.24, Math.sin(k * 2.1) * 0.25, 0, -Math.cos(k * 2.1) * 0.25, s), 0.03);
    });
    put(5, 0.8, 0.8, 9, (x, y, s) => b.geo(ico(0.6), 0xffffff, M(x, z + 0.7, y, x, y, 0, s)).geo(ico(0.45), 0xe6e0ff, M(x, z + 0.7, y, y, x, 0, s * 1.36), 0));
    put(3, 0.8, 0.8, 8, (x, y) => {
      const q = M(x, z + 0.4, y, 0, rnd() * 3, 1.57);
      const c = [0x2f9bff, 0xffb400, 0x35c46b][Math.floor(rnd() * 3)];
      b.geo(cyl(0.36, 0.36, 0.7, 14), 0xffffff, q.clone().multiply(M(0, 0.35, 0))).geo(cyl(0.36, 0.36, 0.7, 14), c, q.clone().multiply(M(0, -0.35, 0))).geo(sph(0.36), 0xffffff, q.clone().multiply(M(0, 0.7, 0))).geo(sph(0.36), c, q.clone().multiply(M(0, -0.7, 0)));
    });
  } else if (map === 'vesmir') {
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + 0.5;
      const d = Math.max(X, Y) * 0.5 + 12 + rnd() * 9;
      const r = 1.4 + rnd() * 2.6;
      const c = [0xff8a1f, 0x45d99a, 0xff7ab8, 0x2fb9ff, 0xffd22e, 0xb04dff][i];
      const [px, py, pz] = [X / 2 + Math.cos(a) * d, Y / 2 + Math.sin(a) * d, -7 - rnd() * 8];
      b.mark(px, pz, py);
      b.geo(sph(r, 20), c, M(px, pz, py), 0.09);
      if (i % 2) b.geo(tor(r * 1.6, 0.16, 36), 0xfff3d6, M(px, pz, py, 1.2, 0.3, 0), 0.05);
    }
    put(16, 0.5, 0.8, 9, (x, y, s) => b.geo(ico(0.42), 0x9088ad, M(x, -1.6 - rnd() * 3, y, x, y, 0, s)));
    put(1, 1.2, 1.6, 7, (x, y) => {
      b.geo(cyl(0.45, 0.55, 1.9, 16), 0xffffff, M(x, 0, y)).geo(cone(0.45, 0.9, 16), 0xe6194f, M(x, 1.4, y)).geo(sph(0.2, 12), 0x2fb9ff, M(x, 0.35, y + 0.42), 0.03).geo(cone(0.32, 0.9, 10), 0xffb400, M(x, -1.4, y, Math.PI, 0, 0), 0);
      for (let i = 0; i < 3; i++) b.geo(box(0.7, 0.6, 0.1), 0xe6194f, M(x + Math.cos(i * 2.09) * 0.6, -0.75, y + Math.sin(i * 2.09) * 0.6, 0, -i * 2.09, 0));
    });
  } else if (map === 'salas') {
    put(9, 1, 1.5, 10, (x, y, s) => parts.tree(b, x, z, y, s * 1.2, rnd() < 0.5 ? 0x3f9a4a : 0x57ad3f));
    put(6, 0.7, 0.8, 8, (x, y, s) => parts.hay(b, x, z, y, s * 1.1, 0));
    put(6, 0.7, 0.6, 8, (x, y, s) => {
      const q = new Bag();
      parts.sheep(q, s * 0.95);
      const m = M(x, z, y, 0, rnd() * 6, 0);
      const v = V();
      const nm = new THREE.Matrix3().getNormalMatrix(m);
      for (let i = 0; i < q.p.length; i += 3) {
        v.set(q.p[i], q.p[i + 1], q.p[i + 2]).applyMatrix4(m); b.p.push(v.x, v.y, v.z);
        v.set(q.n[i], q.n[i + 1], q.n[i + 2]).applyMatrix3(nm); b.n.push(v.x, v.y, v.z);
        b.c.push(q.c[i], q.c[i + 1], q.c[i + 2]);
      }
      for (let i = 0; i < q.o.length; i += 3) { v.set(q.o[i], q.o[i + 1], q.o[i + 2]).applyMatrix4(m); b.o.push(v.x, v.y, v.z); }
    });
    put(1, 2, 2.4, 10, (x, y) => {
      b.geo(box(3, 1.4, 2.2), 0xfff3e0, M(x, z + 0.7, y)).geo(box(3.02, 0.3, 2.22), 0x8a5c38, M(x, z + 0.15, y), 0).geo(cyl(0.02, 2.05, 1.5, 4), 0xb5472f, M(x, z + 2.15, y, 0, Math.PI / 4, 0, 1.22, 1, 0.95)).geo(box(0.6, 1, 0.1), 0x5b3a22, M(x, z + 0.5, y + 1.12), 0.02);
      for (const k of [1, -1]) b.geo(box(0.45, 0.45, 0.08), 0x6ab8ff, M(x + 0.95 * k, z + 0.85, y + 1.12), 0.03);
    });
    put(14, 0.2, 0.3, 7, (x, y, s) => b.geo(cyl(0.03, 0.03, 0.4, 5), 0x2f7a2f, M(x, z + 0.2, y, 0, 0, 0, s), 0).geo(sph(0.13, 7), [0xffd22e, 0xffffff, 0xff7ab8][Math.floor(rnd() * 3)], M(x, z + 0.45 * s, y, 0, 0, 0, s), 0.02));
  } else {
    put(9, 1, 1.5, 10, (x, y, s) => parts.tree(b, x, z, y, s * 1.2, 0x4aa04e));
    put(3, 0.9, 0.8, 7, (x, y) => {
      b.geo(box(1.8, 0.1, 0.5), 0xc08a52, M(x, z + 0.5, y)).geo(box(1.8, 0.4, 0.08), 0xc08a52, M(x, z + 0.85, y - 0.25, -0.15, 0, 0));
      for (const k of [1, -1]) b.geo(box(0.1, 0.5, 0.45), INK, M(x + 0.7 * k, z + 0.25, y), 0);
    });
    put(4, 0.3, 0.7, 7, (x, y) => b.geo(cyl(0.07, 0.1, 2.6, 8), INK, M(x, z + 1.3, y), 0).geo(sph(0.28, 12), 0xffefb0, M(x, z + 2.75, y)));
    put(20, 0.3, 0.3, 7, (x, y, s) => b.geo(ico(0.3), 0x3f8f45, M(x, z + 0.12, y, 0, x, 0, s)).geo(sph(0.12, 7), [0xffd22e, 0xe6194f, 0xff7ab8, 0xffffff][Math.floor(rnd() * 4)], M(x, z + 0.4 * s, y, 0, 0, 0, s), 0.02));
  }
  return b.p.length ? b.build({ toon: mat.toonFar, ink: mat.inkFar }) : new THREE.Group();
}

// ---------------------------------------------------------------- celá dráha
function course(w, map, mat) {
  const L = LOOK[map];
  const g = new THREE.Group();
  const b = new Bag();
  const foam = new Bag();
  const pit = new Bag();
  const up = V(0, 1, 0);
  const P = (x, y, z) => V(x, z, y);
  const side = col(L.side);
  for (const t of w.tiles) {
    if (!t) continue;
    const x0 = t.i * T;
    const y0 = t.j * T;
    const kind = t.kind === '#' ? 'floor' : t.kind;
    const pad = kind === 'p' || kind === 'P';
    const c = col((pad ? L.floor : L[kind] || L.floor)[(t.i + t.j) % 2]);
    let pts;
    if (t.corner) {
      const cx = (t.i + t.corner.c[0]) * T;
      const cy = (t.j + t.corner.c[1]) * T;
      pts = [[cx, cy]];
      const n = t.round ? 8 : 1;
      for (let k = 0; k <= n; k++) {
        const a = ((t.corner.a + (90 * k) / n) * Math.PI) / 180;
        pts.push([cx + Math.cos(a) * T, cy + Math.sin(a) * T]);
      }
    } else pts = [[x0, y0], [x0 + T, y0], [x0 + T, y0 + T], [x0, y0 + T]];
    const v = pts.map(([x, y]) => P(x, y, w.zAt(t, x, y)));
    b.poly(v, c, up);
    const mid = pts.reduce((a, q) => [a[0] + q[0] / pts.length, a[1] + q[1] / pts.length], [0, 0]);
    pts.forEach((p, k) => {
      const q = pts[(k + 1) % pts.length];
      // bok len tam, kde vedľa nie je rovnako vysoká zem
      const mx = (p[0] + q[0]) / 2;
      const my = (p[1] + q[1]) / 2;
      const nb = w.tileAt(mx + (mx - mid[0]) * 0.05, my + (my - mid[1]) * 0.05);
      const deep = nb && nb !== t ? Math.min(w.zAt(nb, p[0], p[1]), w.zAt(nb, q[0], q[1])) : BASE;
      if (nb && nb !== t && deep >= Math.max(w.zAt(t, p[0], p[1]), w.zAt(t, q[0], q[1])) - 0.02) return;
      const a1 = P(p[0], p[1], w.zAt(t, p[0], p[1]));
      const a2 = P(q[0], q[1], w.zAt(t, q[0], q[1]));
      const b1 = P(p[0], p[1], BASE);
      const b2 = P(q[0], q[1], BASE);
      const hint = V(mx - mid[0], 0, my - mid[1]);
      b.tri(a1, a2, b2, side, hint);
      b.tri(a1, b2, b1, side, hint);
      if (!nb && L.foam) {
        // svetlý lem popri dráhe, na rohoch zaoblený
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        let [ox, oy] = [((q[1] - p[1]) / l) * 0.42, (-(q[0] - p[0]) / l) * 0.42];
        if (ox * (mx - mid[0]) + oy * (my - mid[1]) < 0) [ox, oy] = [-ox, -oy];
        const z = BASE + 0.012;
        foam.poly([P(p[0], p[1], z), P(q[0], q[1], z), P(q[0] + ox, q[1] + oy, z), P(p[0] + ox, p[1] + oy, z)], col(L.foam), up);
        for (const e of [p, q]) foam.poly(Array.from({ length: 14 }, (_, k) => P(e[0] + Math.cos(k * 0.4488) * 0.42, e[1] + Math.sin(k * 0.4488) * 0.42, z)), col(L.foam), up);
      }
      if (!nb) b.prism(p[0], p[1], q[0], q[1], BASE, BASE, w.zAt(t, p[0], p[1]) - 0.02, w.zAt(t, q[0], q[1]) - 0.02, 0.05, side, true);
    });
    if (t.ramp) {
      // pruhy naprieč svahom, aby bolo kopec vidieť aj zhora
      const z = (x, y) => w.zAt(t, x, y);
      const gx = z(x0 + T, y0 + T / 2) - z(x0, y0 + T / 2);
      const gy = z(x0 + T / 2, y0 + T) - z(x0 + T / 2, y0);
      const g2 = Math.hypot(gx, gy) || 1;
      const [ux, uy] = [gx / g2, gy / g2];
      const inside = (x, y) => !t.corner && x > x0 - 0.01 && y > y0 - 0.01 && x < x0 + T + 0.01 && y < y0 + T + 0.01;
      const sc = c.clone().offsetHSL(0, 0, c.getHSL({}).l < 0.4 ? 0.08 : -0.17);
      if (Math.abs(ux * uy) < 0.01) for (const u of [-0.75, -0.25, 0.25, 0.75]) {
        const f = (a, d) => { const [cx, cy] = [x0 + T / 2 + ux * (u + a) - uy * d, y0 + T / 2 + uy * (u + a) + ux * d]; return inside(cx, cy) ? P(cx, cy, z(cx, cy) + 0.01) : null; };
        const q = [f(-0.07, -0.99), f(0.07, -0.99), f(0.07, 0.99), f(-0.07, 0.99)];
        if (q.every(Boolean)) b.poly(q, sc, up);
      }
    }
    if (t.push) {
      // šípky prúdu
      const a = Math.atan2(t.push[1], t.push[0]);
      const ac = col(L[kind][0]).offsetHSL(0, 0, -0.17);
      for (const u of [-0.55, 0.2]) {
        const f = (x, y) => { const [cx, cy] = [x0 + T / 2 + Math.cos(a) * (x + u) - Math.sin(a) * y, y0 + T / 2 + Math.sin(a) * (x + u) + Math.cos(a) * y]; return P(cx, cy, w.zAt(t, cx, cy) + 0.012); };
        b.poly([f(0.45, 0), f(0, 0.5), f(-0.22, 0.5), f(0.22, 0)], ac, up);
        b.poly([f(0.45, 0), f(0, -0.5), f(-0.22, -0.5), f(0.22, 0)], ac, up);
      }
    }
  }
  // voda medzi časťami dráhy (na mapách, kde nie je všade naokolo)
  if (L.pit) for (let j = 0; j < w.H; j++) for (let i = 0; i < w.W; i++) {
    if (w.ch(i, j) !== '~') continue;
    for (const [e, z, c] of [[0.85, 0.02, L.foam], [0.5, 0.032, L.pit]]) {
      const [a, d, k, l] = [i * T, j * T, i * T + T, j * T + T];
      for (const q of [[[a - e, d], [k + e, d], [k + e, l], [a - e, l]], [[a, d - e], [k, d - e], [k, l + e], [a, l + e]]]) pit.poly(q.map(([x, y]) => P(x, y, BASE + z)), col(c), up);
      for (const [x, y] of [[a, d], [k, d], [k, l], [a, l]]) pit.poly(Array.from({ length: 14 }, (_, n) => P(x + Math.cos(n * 0.4488) * e, y + Math.sin(n * 0.4488) * e, BASE + z)), col(c), up);
    }
  }
  // mantinely
  const seen = new Set();
  for (const s of w.segs) {
    if (!s.wall) continue;
    const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    const n = Math.max(1, Math.round(len / 0.5));
    const lerp = (a, z, u) => a + (z - a) * u;
    const odd = Math.round((s.x1 + s.y1) / 0.5) % 2;
    for (let k = 0; k < n; k++) {
      const [u1, u2] = [k / n, (k + 1) / n];
      const [t1, t2] = [lerp(s.t1, s.t2, u1), lerp(s.t1, s.t2, u2)];
      b.prism(lerp(s.x1, s.x2, u1), lerp(s.y1, s.y2, u1), lerp(s.x1, s.x2, u2), lerp(s.y1, s.y2, u2), t1 - WALL - 0.25, t2 - WALL - 0.25, t1, t2, TH, col(L.wall[(k + Math.abs(odd)) % 2]));
    }
    b.prism(s.x1, s.y1, s.x2, s.y2, s.t1 - WALL - 0.25, s.t2 - WALL - 0.25, s.t1 + 0.035, s.t2 + 0.035, TH + 0.04, side, true);
    for (const [x, y, z] of [[s.x1, s.y1, s.t1], [s.x2, s.y2, s.t2]]) {
      const key = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      b.geo(cyl(TH * 1.02, TH * 1.02, WALL + 0.25, 10), L.wall[0], M(x, z - (WALL + 0.25) / 2 + 0.004, y), 0.038);
    }
  }
  if (L.foam) g.add(foam.build(mat, false));
  if (pit.p.length) g.add(pit.build(mat, false));
  g.add(b.build(mat));
  // skákacie políčka: každé je zvlášť, aby sa pri odraze prehlo
  g.userData.pads = [];
  for (const t of w.tiles) {
    if (!t || (t.kind !== 'p' && t.kind !== 'P')) continue;
    const big = t.kind === 'P';
    const q = new Bag();
    const c = map === 'candy' ? 0xf7c948 : L.p || (big ? 0x19d3da : 0xff7ab8);
    q.geo(cyl(0.84, 0.9, 0.09, 28), c, M(0, 0.02, 0)).geo(tor(0.6, 0.045, 28), big ? 0xffffff : col(c).offsetHSL(0, 0, c === 0xffffff ? -0.25 : 0.14).getHex(), M(0, 0.07, 0, Math.PI / 2, 0, 0), 0).geo(cyl(0.22, 0.26, 0.05, 18), big ? 0xffd22e : 0xffffff, M(0, 0.08, 0), 0);
    const m = q.build(mat);
    const [cx, cy] = [(t.i + 0.5) * T, (t.j + 0.5) * T];
    m.position.set(cx, w.zAt(t, cx, cy), cy);
    m.userData.sq = 0;
    g.userData.pads.push(m);
    g.add(m);
  }
  // odpalisko
  const tee = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 32), new THREE.MeshBasicMaterial({ color: map === 'vesmir' || map === 'scifi' ? 0xffffff : INK, transparent: true, opacity: 0.45, depthWrite: false }));
  tee.rotation.x = -Math.PI / 2;
  tee.position.set(w.tee.x, w.tee.z + 0.015, w.tee.y);
  g.add(tee);
  // kruhy okolo jamky: terč na curling alebo dúhovka oka
  if (w.house) {
    const rings = w.house === 1 ? [[2.5, 0x2f6bff], [1.75, 0xffffff], [1.05, 0xe6194f], [0.6, 0xffffff]] : [[2.7, 0xffffff], [1.9, 0x2f9bff], [1.45, 0x6ab8ff], [0.85, INK]];
    rings.forEach(([rr, c], i) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(rr, 48), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: w.house === 1 ? 0.55 : 0.95 }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(w.cup.x, w.cup.z + 0.006 + i * 0.002, w.cup.y);
      m.renderOrder = i;
      g.add(m);
    });
  }
  // jamka s vlajkou
  const hole = new THREE.Mesh(new THREE.CircleGeometry(CUP, 28), new THREE.MeshBasicMaterial({ color: 0x0b0810 }));
  hole.rotation.x = -Math.PI / 2;
  hole.position.set(w.cup.x, w.cup.z + 0.02, w.cup.y);
  const rim = new THREE.Mesh(new THREE.RingGeometry(CUP, CUP + 0.07, 28), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  rim.rotation.x = -Math.PI / 2;
  rim.position.set(w.cup.x, w.cup.z + 0.022, w.cup.y);
  g.add(hole, rim);
  if (L.ground !== null) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(120, 48), new THREE.MeshToonMaterial({ color: L.ground, gradientMap: mat.toon.gradientMap }));
    m.rotation.x = -Math.PI / 2;
    m.position.set((w.W * T) / 2, BASE, (w.H * T) / 2);
    m.receiveShadow = true;
    g.add(m);
  } else {
    const n = 700;
    const p = new Float32Array(n * 3);
    const r = rng(77);
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283;
      const u = r() * 2 - 1;
      const q = Math.sqrt(1 - u * u);
      p.set([(w.W * T) / 2 + Math.cos(a) * q * 90, u * 90, (w.H * T) / 2 + Math.sin(a) * q * 90], i * 3);
    }
    const s = new THREE.BufferGeometry();
    s.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.add(new THREE.Points(s, new THREE.PointsMaterial({ color: 0xffffff, size: 2.4, sizeAttenuation: false })));
  }
  if (map === 'vianoce') {
    const n = 420;
    const r = rng(5);
    const p = new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? r() * 14 : (r() * 1.6 - 0.3) * (i % 3 ? w.H : w.W) * T));
    const s = new THREE.BufferGeometry();
    s.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.Points(s, new THREE.PointsMaterial({ color: 0xffffff, size: 0.13 }));
    m.frustumCulled = false;
    g.userData.snow = m;
    g.add(m);
  }
  g.add(scenery(w, map, L, mat));
  return g;
}

function flagMesh(mat) {
  const g = new THREE.Group();
  const b = new Bag();
  b.geo(cyl(0.035, 0.035, 2.1, 8), 0xffffff, M(0, 1.05, 0), 0.02);
  g.add(b.build(mat));
  const tri = new THREE.Shape([new THREE.Vector2(0, 0.34), new THREE.Vector2(0, -0.34), new THREE.Vector2(0.95, 0)]);
  const f = new Bag();
  f.geo(new THREE.ExtrudeGeometry(tri, { depth: 0.05, bevelEnabled: false }), 0xe6194f, M(0, 0, -0.025), 0.045);
  const fm = f.build(mat, false);
  fm.position.y = 1.75;
  fm.name = 'cloth';
  g.add(fm);
  return g;
}

// ---------------------------------------------------------------- scéna
export class GolfView {
  /** opts: screen 'player' | 'tv', tags: element na menovky, onEvent(ev), svg(avatar) */
  constructor(canvas, opts) {
    this.canvas = canvas;
    this.o = opts;
    this.tv = opts.screen === 'tv';
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(48, 1, 0.1, 260);
    const ramp = new THREE.DataTexture(new Uint8Array([150, 215, 255]), 3, 1, THREE.RedFormat);
    ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
    ramp.needsUpdate = true;
    this.mat = { toon: new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp }), ink: new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }) };
    // kulisy, ktoré by zacláňali medzi kamerou a loptičkou, sa stiahnu do zeme
    const shy = (m) => {
      m.onBeforeCompile = (sh) => {
        sh.vertexShader = 'attribute vec3 foot;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = mix(foot, transformed, smoothstep(6.5, 9.0, distance(foot, cameraPosition)));');
      };
      return m;
    };
    this.mat.toonFar = shy(this.mat.toon.clone());
    this.mat.inkFar = shy(this.mat.ink.clone());
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xd9cfe8, 1.62));
    this.sun = new THREE.DirectionalLight(0xffffff, 1.55);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(this.tv ? 2048 : 1024, this.tv ? 2048 : 1024);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
    this.balls = new Map();
    this.things = [];
    this.yaw = -Math.PI / 2;
    this.pitch = 0.62;
    this.dist = 9;
    this.wantYaw = null;
    this.target = V();
    this.mode = this.tv ? 'map' : 'ball';
    this.clock = null; // server - miestny čas dráhy
    this.t = 0;
    this.me = null;
    this.follow = null;
    this.slow = 0;
    this.frames = 0;
    this.last = performance.now();
    this.dots();
    this.sparks();
    // krúžok okolo loptičky: si na rade s úderom
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.46, 32), new THREE.MeshBasicMaterial({ color: 0xffd22e, transparent: true, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    this.scene.add(this.ring);
    this.resize = () => this.fit();
    this.ro = new ResizeObserver(this.resize);
    this.ro.observe(canvas.parentElement);
    this.fit();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.dead = true;
    this.ro.disconnect();
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    this.r.dispose();
    this.r.forceContextLoss();
  }

  fit() {
    const el = this.canvas.parentElement;
    const w = Math.max(1, el.clientWidth);
    const h = Math.max(1, el.clientHeight);
    this.r.setPixelRatio(this.ratio);
    this.r.setSize(w, h, false);
    this.w = w;
    this.h = h;
    this.cam.aspect = w / h;
    this.cam.fov = w < h ? 58 : 46;
    this.cam.updateProjectionMatrix();
  }

  dots() {
    const n = 60;
    this.dot = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
    this.dot.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dot.count = 0;
    this.dot.frustumCulled = false;
    this.dotInk = new THREE.InstancedMesh(new THREE.SphereGeometry(0.115, 8, 6), this.mat.ink, n);
    this.dotInk.count = 0;
    this.dotInk.frustumCulled = false;
    this.scene.add(this.dot, this.dotInk);
  }

  sparks() {
    const n = 160;
    this.sp = { list: [], mesh: new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.14, 0.04), new THREE.MeshBasicMaterial({ color: 0xffffff }), n), n };
    this.sp.mesh.frustumCulled = false;
    this.sp.mesh.count = 0;
    this.scene.add(this.sp.mesh);
  }
  burst(x, z, y, colors, n, up) {
    for (let i = 0; i < n && this.sp.list.length < this.sp.n; i++) {
      const a = Math.random() * 6.283;
      const v = 0.6 + Math.random() * 2.4;
      this.sp.list.push({ p: V(x, z, y), v: V(Math.cos(a) * v, up * (0.5 + Math.random() * 0.7), Math.sin(a) * v), a: Math.random() * 6, c: col(colors[i % colors.length]), l: 0.7 + Math.random() * 0.8 });
    }
  }

  // ------------------------------------------------------------ dáta zo servera
  setHole(map, i, moon) {
    const key = `${map}-${i}-${moon}`;
    if (key === this.key) return false;
    this.key = key;
    if (this.root) {
      this.scene.remove(this.root);
      const shared = new Set(Object.values(this.mat));
      this.root.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material && !shared.has(o.material)) o.material.dispose();
      });
    }
    const m = MAPS.find((x) => x.id === map);
    const w = C.build(m.holes[i], { g: C.gravity(m, moon) });
    this.map = map;
    this.world = w;
    this.root = course(w, map, this.mat);
    this.things = w.things.map((o) => {
      const g = thingMesh(o, map, LOOK[map], this.mat, w);
      this.root.add(g);
      return { o, g, sq: 0, door: g.getObjectByName('door'), swirl: g.getObjectByName('swirl'), wind: g.getObjectByName('wind'), blades: g.getObjectByName('blades'), pose: {} };
    });
    this.flag = flagMesh(this.mat);
    this.flag.position.set(w.cup.x, w.cup.z, w.cup.y);
    this.root.add(this.flag);
    this.scene.add(this.root);
    const sky = col(LOOK[map].sky);
    this.scene.background = sky;
    this.scene.fog = map === 'vesmir' ? null : new THREE.Fog(sky, map === 'scifi' ? 30 : 45, 110);
    // svetlo nad celou dráhou
    const cx = (w.W * T) / 2;
    const cy = (w.H * T) / 2;
    const r = Math.hypot(w.W, w.H) * T * 0.5 + 4;
    this.sun.position.set(cx - 9, 22, cy + 7);
    this.sun.target.position.set(cx, 0, cy);
    const s = this.sun.shadow.camera;
    s.left = s.bottom = -r;
    s.right = s.top = r;
    s.near = 1;
    s.far = 60;
    s.updateProjectionMatrix();
    for (const b of this.balls.values()) {
      this.scene.remove(b.g);
      for (const i of [0, 2]) b.g.children[i].material.dispose();
    }
    this.balls.clear();
    if (this.o.tags) this.o.tags.innerHTML = '';
    this.clock = null;
    this.follow = null;
    this.yaw = w.look(w.tee.x, w.tee.y);
    this.wantYaw = null;
    this.target.set(w.tee.x, w.tee.z, w.tee.y);
    this.intro = this.tv ? 0 : Math.min(3, 1.4 + w.left(w.tee.x, w.tee.y) * 0.035); // najprv sa ukáže celá jamka
    this.goal = null;
    this.lean2 = undefined;
    this.pitch = Math.max(0.45, Math.min(1, this.pitch));
    return true;
  }

  /** hodiny dráhy: najmenej oneskorená správa je najpresnejšia */
  sync(t) {
    const d = t - performance.now() / 1000;
    if (this.clock === null || d > this.clock || this.clock - d > 1) this.clock = d;
    else this.clock -= Math.min(0.0015, (this.clock - d) * 0.02);
  }
  now() { return (this.clock || 0) + performance.now() / 1000; }

  ballMesh() {
    const g = new THREE.Group();
    const a = new THREE.Mesh(this.ballGeo || (this.ballGeo = sph(R, 24)), new THREE.MeshToonMaterial({ gradientMap: this.mat.toon.gradientMap }));
    a.castShadow = true;
    // cez mantinel alebo schod loptička presvitá, takže kamera nemusí uhýbať
    const ghost = new THREE.Mesh(this.ballGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthFunc: THREE.GreaterDepth, depthWrite: false }));
    ghost.renderOrder = 9;
    g.add(a, new THREE.Mesh(this.ballInk || (this.ballInk = sph(R + 0.032, 18)), this.mat.ink), ghost);
    return g;
  }
  dress(b, c, s) {
    const key = `${c}-${s}`;
    if (b.look === key) return;
    b.look = key;
    if (!this.skins) this.skins = new Map();
    if (!this.skins.has(key)) {
      const t = new THREE.CanvasTexture(B.paint(c, s));
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      this.skins.set(key, t);
    }
    b.g.children[0].material.map = this.skins.get(key);
    b.g.children[0].material.needsUpdate = true;
    b.g.children[2].material.color.set(B.COLORS[c] === '#17131c' ? '#7d7a85' : B.COLORS[c]);
  }

  /** players: [{id, n, name, avatar, ball:[x,y,z]|null, strokes, state, online}] */
  setPlayers(players, meId) {
    const ids = new Set();
    for (const p of players) {
      if (!p.ball) continue;
      ids.add(p.n);
      let b = this.balls.get(p.n);
      if (!b) {
        b = { n: p.n, g: this.ballMesh(), q: [], pos: V(p.ball[0], p.ball[2], p.ball[1]), roll: new THREE.Quaternion(), tag: null };
        b.q.push([-1e9, ...p.ball]);
        this.scene.add(b.g);
        this.balls.set(p.n, b);
        if (this.o.tags) {
          b.tag = document.createElement('div');
          b.tag.className = 'gl-tag';
          this.o.tags.appendChild(b.tag);
        }
      } else if (p.rest) {
        // istota po výpadku: stojaca loptička je tam, kde ju má server
        const l = b.q[b.q.length - 1];
        if (Math.hypot(l[1] - p.ball[0], l[2] - p.ball[1]) > 0.03) b.q.push([this.now(), ...p.ball]);
      }
      this.dress(b, p.c || 0, p.s || 0);
      b.id = p.id;
      b.rest = p.rest;
      b.strokes = p.strokes;
      const html = `<i></i>${this.o.esc(p.name)}`;
      if (b.tag && b.html !== html) b.tag.innerHTML = b.html = html;
      if (b.tag) b.tag.style.setProperty('--c', B.COLORS[p.c] || '#fff');
    }
    for (const [n, b] of this.balls) if (!ids.has(n) && !b.sinking) b.gone = b.gone || performance.now();
    const me = players.find((p) => p.id === meId);
    this.me = me ? me.n : null;
  }

  push(m) {
    this.sync(m.t);
    for (const [n, x, y, z] of m.b) {
      const b = this.balls.get(n);
      if (!b) continue;
      if (b.sim && b.sim.ts === null) b.sim.ts = m.t - 0.034; // server práve odpálil
      const l = b.q[b.q.length - 1];
      if (m.t - l[0] > 0.12) b.q.push([m.t - 0.034, l[1], l[2], l[3]]); // doteraz stála
      b.q.push([m.t, x, y, z]);
      if (b.q.length > 60) b.q.splice(0, 20);
    }
    for (const e of m.e) if (!this.heard(e)) (this.later || (this.later = [])).push([m.t, e]);
  }

  /** vlastný úder sa hneď počíta aj tu, nech loptička nečaká na cestu na server a späť */
  predict(ang, power) {
    const b = this.me !== null && this.balls.get(this.me);
    if (!b) return;
    const l = b.q[b.q.length - 1];
    const q = { ...C.newBall(this.world), x: l[1], y: l[2], z: l[3], n: this.me };
    C.shoot(q, ang, power);
    b.sim = { q, tc: this.now(), ts: null, age: 0, path: [[0, l[1], l[2], l[3]]], ev: [], back: 0, w: 0, end: null };
  }
  unpredict() {
    const b = this.balls.get(this.me);
    if (b) b.sim = null;
  }
  /** nárazy, ktoré už zahrala predpoveď, sa zo servera druhýkrát neprehrajú */
  heard(e) {
    const b = this.balls.get(e[1]);
    return !!(b && b.sim && 'wulj'.includes(e[0]));
  }
  /** kde je predpovedaná loptička; pomaly sa zosúladí s tým, čo hlási server */
  foresee(b, real, dt) {
    const s = b.sim;
    const age = this.now() - s.tc;
    while (s.age < age && s.end === null) {
      const ev = [];
      const r = C.step(this.world, s.q, s.tc + (this.rtt || 0) + s.age, ev);
      s.age += C.DT;
      for (const e of ev) s.ev.push([s.age, e]);
      s.path.push([s.age, s.q.x, s.q.y, s.q.z]);
      if (r || s.q.rest) s.end = s.age;
    }
    const goal = s.ts === null ? 0 : Math.max(0, s.ts - s.tc) + LAG;
    s.back = Math.min(goal, s.back + dt * 0.4);
    const at = age - s.back;
    while (s.ev.length && s.ev[0][0] <= at) this.play(s.ev.shift()[1]);
    let i = s.path.length - 1;
    while (i > 0 && s.path[i][0] > at) i--;
    const p = s.path[i];
    const off = Math.hypot(p[1] - real[1], p[2] - real[2]);
    if (s.ts !== null && (s.back >= goal || (s.end !== null && at >= s.end) || (age > 1.2 && off > 2))) s.w = Math.min(1, s.w + dt * 4);
    if (s.w >= 1 || (s.ts === null && age > 2.5)) {
      b.sim = null;
      return real;
    }
    // po teleporte alebo návrate na miesto sa nekĺže cez pol dráhy
    if (s.w > 0 && off > 3) {
      b.sim = null;
      return real;
    }
    return [0, p[1] + (real[1] - p[1]) * s.w, p[2] + (real[2] - p[2]) * s.w, p[3] + (real[3] - p[3]) * s.w];
  }

  // udalosti sa ukážu vtedy, keď ich vidno na obrazovke
  play(e) {
    const [k, n] = e;
    const b = this.balls.get(n);
    const p = b && b.pos;
    if (k === 'j' && p) {
      const m = (this.root.userData.pads || []).reduce((a, q) => (!a || Math.hypot(q.position.x - p.x, q.position.z - p.z) < Math.hypot(a.position.x - p.x, a.position.z - p.z) ? q : a), null);
      if (m) m.userData.sq = 1;
    }
    if (k === 'u' && p) {
      const t = this.things.filter((q) => q.o.k === 'bump').sort((a, c) => Math.hypot(a.o.x - p.x, a.o.y - p.z) - Math.hypot(c.o.x - p.x, c.o.y - p.z))[0];
      if (t) t.sq = 1;
    } else if (k === 'i' && b) {
      b.sinking = performance.now();
      b.sim = null;
      this.burst(this.world.cup.x, this.world.cup.z + 0.3, this.world.cup.y, ['#ffd22e', '#e6194f', '#45d99a', '#6ab8ff', '#ffffff'], e[2] === 1 ? 90 : 34, 6.5);
    } else if (k === 'o') {
      const c = { candy: ['#9a5c38', '#c98a5a'], more: ['#ffffff', '#7fd6f2'], tatry: ['#ffffff', '#9fd8f5'], vesmir: ['#ffffff', '#ff7ab8'], salas: ['#ffffff', '#6ab8ff'], klasika: ['#86c765', '#ffffff'], oly: ['#ffffff', '#97d3f2'], telo: ['#a6d13a', '#e32636'], vianoce: ['#ffffff', '#b9cfe8'], hrad: ['#ffffff', '#3a7fc0'], scifi: ['#19d3da', '#ff2d9a'] }[this.map];
      this.burst(e[3], BASE + 0.2, e[4], c, 26, 5.5);
    } else if (k === 'g' && p) this.burst(p.x, 0.8, p.z, ['#7d7a85', '#ffffff', '#ffb400'], 24, 3);
    else if (k === 'b' && p) this.burst(p.x, p.y + 0.2, p.z, ['#ffffff', '#ffd22e'], 4 + e[3], 2.4);
    if (this.o.onEvent) this.o.onEvent(e);
  }

  /** zameriavač; power 0 = schovať */
  aim(ang, power, kind) {
    const b = this.me !== null && this.balls.get(this.me);
    this.aiming = !!(b && power > 0);
    if (!this.aiming) {
      this.dot.count = this.dotInk.count = 0;
      return;
    }
    const w = this.world;
    const pts = [];
    const l = b.q[b.q.length - 1];
    if (kind === 'off') for (let i = 1; i <= 2 + power * 7; i++) pts.push([l[1] + Math.cos(ang) * i * 0.32, l[2] + Math.sin(ang) * i * 0.32, l[3]]);
    else {
      const q = { ...C.newBall(w), x: l[1], y: l[2], z: l[3] };
      C.shoot(q, ang, power);
      let run = 0;
      let lastD = 0;
      let left = kind === 'long' ? 16 : 7;
      let hit = false;
      const ev = [];
      for (let t = this.now() + (this.rtt || 0), k = 0; k < 240 * 3 && run < left; k++, t += C.DT) {
        const [x, y] = [q.x, q.y];
        if (C.step(w, q, t, ev) || q.rest) break;
        const d = Math.hypot(q.x - x, q.y - y);
        if (d > 0.6) break;
        run += d;
        if (run - lastD > 0.42) {
          pts.push([q.x, q.y, q.z]);
          lastD = run;
        }
        if (ev.length && !hit) {
          hit = true;
          if (kind !== 'long') break;
          left = Math.min(left, run + 3.5);
        }
      }
    }
    const m = new THREE.Matrix4();
    const c = col('#ffffff').lerp(col(power > 0.66 ? '#ff2d55' : power > 0.33 ? '#ff8a1f' : '#ffd22e'), 0.9);
    this.dot.material.color.copy(c);
    const n = Math.min(pts.length, 60);
    for (let i = 0; i < n; i++) {
      const s = 1.15 - (i / Math.max(8, n)) * 0.55;
      m.makeScale(s, s, s).setPosition(pts[i][0], pts[i][2] + 0.12, pts[i][1]);
      this.dot.setMatrixAt(i, m);
      this.dotInk.setMatrixAt(i, m);
    }
    this.dot.count = this.dotInk.count = n;
    this.dot.instanceMatrix.needsUpdate = this.dotInk.instanceMatrix.needsUpdate = true;
  }

  /** kde na obrazovke je moja loptička */
  myBall() {
    const b = this.me !== null && this.balls.get(this.me);
    return b ? this.screen(b.pos) : null;
  }

  /** voľná kamera: dopredu, doprava, hore (v metroch dráhy); fly = dopredu v smere pohľadu */
  roam(f, r, u, fly) {
    const p = this.freePos;
    if (!p) return;
    const [cy, sy] = [Math.cos(this.yaw), Math.sin(this.yaw)];
    const c = fly ? Math.cos(this.freePitch) : 1;
    p.x += cy * f * c - sy * r;
    p.z += sy * f * c + cy * r;
    p.y += u - (fly ? Math.sin(this.freePitch) * f : 0);
    const w = this.world;
    p.x = Math.max(-16, Math.min(w.W * T + 16, p.x));
    p.z = Math.max(-16, Math.min(w.H * T + 16, p.z));
    p.y = Math.max(0.5, Math.min(38, p.y));
  }

  turn(d) {
    this.goal = (this.goal === null || this.goal === undefined ? this.yaw : this.goal) + d;
    this.wantYaw = null;
    this.touched = performance.now();
  }
  tilt(d) {
    if (this.mode === 'free') this.freePitch = Math.max(-0.5, Math.min(1.5, this.freePitch + d));
    else this.lean(d);
  }
  lean(d) {
    this.lean2 = Math.max(0.3, Math.min(1.35, (this.lean2 === undefined ? this.pitch : this.lean2) + d));
    this.touched = performance.now();
  }
  zoom(k) {
    if (this.mode === 'free') this.roam((1 - k) * 9, 0, 0, true);
    else if (this.mode === 'map') this.mapZoom = Math.max(0.45, Math.min(1.5, (this.mapZoom || 1) * k));
    else this.farGoal = Math.max(4.5, Math.min(20, (this.farGoal || this.dist) * k));
  }
  setMode(m) {
    if (m === 'free' && this.mode !== 'free') {
      // začne sa presne tam, kde je kamera teraz
      this.freePos = (this.camPos || this.cam.position).clone();
      const d = V().subVectors(this.camLook, this.camPos);
      this.freePitch = Math.max(-0.5, Math.min(1.5, Math.atan2(-d.y, Math.hypot(d.x, d.z))));
      if (Math.hypot(d.x, d.z) > 0.1) this.yaw = Math.atan2(d.z, d.x);
      this.wantYaw = this.goal = null;
    }
    if (m === 'ball' && this.mode === 'free' && this.backYaw !== undefined) {
      this.yaw = this.backYaw;
      this.goal = null;
    }
    if (m === 'free' && this.mode === 'ball') this.backYaw = this.camYaw;
    this.mode = m;
    this.mapZoom = 1;
    this.intro = 0;
  }
  /** sledovať loptičku iného hráča */
  watch(n) {
    if (this.follow === n) return;
    this.follow = n;
    this.blend = 0.9;
    this.face(true);
  }

  /** otočí kameru k ceste do jamky */
  face(force) {
    const b = this.balls.get(this.me) || this.balls.get(this.follow);
    if (!b) return;
    const l = b.q[b.q.length - 1];
    if (!force && performance.now() - (this.touched || 0) < 900) return; // hráč sa práve obzerá sám
    let d = this.world.look(l[1], l[2]) - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) < 0.35 && !force) return; // skoro dobre, netreba hýbať
    this.goal = null;
    this.wantYaw = this.yaw + d;
  }

  // ------------------------------------------------------------ kreslenie
  loop(ms) {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, Math.max(0.001, (ms - this.last) / 1000));
    this.last = ms;
    if (!this.world || document.hidden) return;
    // pomalý telefón: najprv menej bodov, potom bez tieňov
    this.frames++;
    this.slow = this.slow * 0.96 + dt * 0.04;
    if (this.frames > 90 && this.slow > 0.03 && !window.GOLF_FIXED) {
      this.frames = 0;
      if (this.ratio > 1) {
        this.ratio = Math.max(1, this.ratio - 0.5);
        this.fit();
      } else if (this.sun.castShadow) this.sun.castShadow = false;
    }
    const t = this.now() - LAG;
    this.t = t;
    while (this.later && this.later.length && this.later[0][0] <= t) this.play(this.later.shift()[1]);
    this.moveThings(t, dt);
    this.moveBalls(t, dt);
    this.moveSparks(dt);
    this.camera(dt);
    const mine = this.me !== null && this.balls.get(this.me);
    this.ring.visible = !!(this.ready && mine && !mine.moving && !mine.sinking);
    if (this.ring.visible) {
      const k = (ms / 1100) % 1;
      this.ring.position.set(mine.pos.x, mine.pos.y - R + 0.03, mine.pos.z);
      this.ring.scale.setScalar(1 + k * 0.8);
      this.ring.material.opacity = 0.95 * (1 - k);
    }
    const cloth = this.flag.getObjectByName('cloth');
    cloth.rotation.y = -0.5 + Math.sin(ms / 420) * 0.22;
    this.r.render(this.scene, this.cam);
    this.labels();
  }

  moveThings(t, dt) {
    if (this.root.userData.snow) {
      const a = this.root.userData.snow.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) {
        let y = a.getY(i) - dt * (0.7 + (i % 5) * 0.14);
        if (y < BASE) y += 14;
        a.setY(i, y);
        a.setX(i, a.getX(i) + Math.sin(t + i) * dt * 0.12);
      }
      a.needsUpdate = true;
    }
    for (const m of this.root.userData.pads || []) {
      if (!m.userData.sq) continue;
      m.userData.sq = Math.max(0, m.userData.sq - dt * 2.4);
      const s = Math.sin(m.userData.sq * 16) * m.userData.sq;
      m.scale.set(1 + s * 0.12, 1 - s * 0.9, 1 + s * 0.12);
    }
    for (const q of this.things) {
      const { o, g } = q;
      if (o.live) {
        const p = C.pose(o, t, q.pose);
        g.position.x = p.x;
        g.position.z = p.y;
        if (o.k === 'spin') g.rotation.y = -p.ang;
        else if (o.k === 'gate') q.door.position.y = g.userData.sink ? -p.up * 1.45 : p.up * 0.98;
        else if (o.k === 'walk') {
          const v = Math.hypot(p.vx, p.vy);
          const kind = g.userData.walk;
          g.position.y = this.world.floorZ(p.x, p.y) || o.z;
          if (kind === 'rock' || kind === 'ufo') {
            g.children[g.children.length - 1].rotation.y += dt * 1.5;
          } else if (v > 0.12) {
            const want = Math.atan2(-p.vy, p.vx) + (kind === 'crab' || kind === 'cookie' ? Math.PI / 2 : 0);
            const d = Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y));
            g.rotation.y += d * Math.min(1, dt * 9);
            g.position.y += Math.abs(Math.sin(t * 9)) * 0.07 * Math.min(1, v);
          }
        }
      }
      if (q.sq > 0) {
        q.sq = Math.max(0, q.sq - dt * 2.6);
        const s = Math.sin(q.sq * 14) * q.sq * 0.28;
        g.scale.set(1 + s, 1 - s, 1 + s);
      }
      if (q.swirl) q.swirl.rotation.y -= dt * (o.swirl ? 1.6 : 0.5);
      if (q.blades) q.blades.rotation.x += dt * (q.blades.userData.slow ? 1.4 : 9);
      if (q.wind) for (const m of q.wind.children) {
        const u = ((m.userData.u + t * 0.45) % 1) * 2 - 1;
        m.position.x = Math.cos(o.dir) * u * o.hw;
        m.position.z = m.userData.v * o.hh;
        m.material.opacity = 0.75 * (1 - u * u);
      }
    }
  }

  moveBalls(t, dt) {
    const nowMs = performance.now();
    for (const [n, b] of this.balls) {
      const q = b.q;
      while (q.length > 2 && q[1][0] <= t) q.shift();
      let p = q[0];
      let pos;
      if (q.length > 1 && t > p[0]) {
        const z = q[1];
        const u = Math.max(0, Math.min(1, (t - p[0]) / (z[0] - p[0] || 1)));
        const jump = Math.hypot(z[1] - p[1], z[2] - p[2]) > 1.6; // teleport alebo návrat na miesto
        pos = jump ? (u < 1 ? p : z) : [0, p[1] + (z[1] - p[1]) * u, p[2] + (z[2] - p[2]) * u, p[3] + (z[3] - p[3]) * u];
      } else pos = p;
      if (b.sim) pos = b.sinking ? pos : this.foresee(b, pos, dt);
      const nx = pos[1];
      const nz = pos[2];
      const ny = pos[3] + R;
      const dx = nx - b.pos.x;
      const dz = nz - b.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-4 && d < 1.5) b.g.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(V(dz / d, 0, -dx / d), d / R));
      b.moving = d / dt > 0.15;
      b.pos.set(nx, ny, nz);
      // v pohľade na celú jamku sú loptičky väčšie, aby ich bolo vidieť
      const big = this.mode === 'map' ? 1.6 : 1;
      b.g.scale.setScalar(big);
      b.g.position.copy(b.pos);
      b.g.position.y += R * (big - 1);
      if (b.sinking) {
        const k = (nowMs - b.sinking) / 420;
        const c = this.world.cup;
        b.g.position.set(b.pos.x + (c.x - b.pos.x) * Math.min(1, k * 2), c.z + R - k * 0.9, b.pos.z + (c.y - b.pos.z) * Math.min(1, k * 2));
        if (k > 1) this.drop(n, b);
      } else if (b.gone && nowMs - b.gone > 900 && !(this.later && this.later.length)) this.drop(n, b);
      // kto ešte neodpálil, neprekáža: len priesvitný tieň na odpalisku
      const ghost = b.strokes === 0 && n !== this.me && n !== this.follow;
      b.g.visible = !ghost || (this.tv && [...this.balls.values()].find((x) => x.strokes === 0) === b);
    }
    // vlajka uhne, keď je loptička pri jamke
    const c = this.world.cup;
    let near = 9;
    for (const b of this.balls.values()) if (b.strokes || n0(b)) near = Math.min(near, Math.hypot(b.pos.x - c.x, b.pos.z - c.y));
    const up = near < 1.5 ? 0.9 : 0;
    this.flag.position.y += (c.z + up - this.flag.position.y) * Math.min(1, dt * 7);
  }
  drop(n, b) {
    this.scene.remove(b.g);
    for (const i of [0, 2]) b.g.children[i].material.dispose();
    if (b.tag) b.tag.remove();
    this.balls.delete(n);
  }

  moveSparks(dt) {
    const { list, mesh } = this.sp;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = list.length - 1; i >= 0; i--) {
      const s = list[i];
      s.l -= dt;
      if (s.l <= 0) {
        list.splice(i, 1);
        continue;
      }
      s.v.y -= 11 * dt;
      s.p.addScaledVector(s.v, dt);
      s.a += dt * 9;
    }
    list.forEach((s, i) => {
      q.setFromEuler(new THREE.Euler(s.a, s.a * 0.7, 0));
      const k = Math.min(1, s.l * 3);
      m.compose(s.p, q, V(k, k, k));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, s.c);
    });
    mesh.count = list.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  camera(dt) {
    const w = this.world;
    const soft = 1 - Math.exp(-dt * 20);
    if (this.goal !== null && this.goal !== undefined) {
      const d = this.goal - this.yaw;
      this.yaw += d * soft;
      if (Math.abs(d) < 0.0005) this.goal = null;
    } else if (this.wantYaw !== null) {
      const d = this.wantYaw - this.yaw;
      this.yaw += d * Math.min(1, dt * 3.2);
      if (Math.abs(d) < 0.01) this.wantYaw = null;
    }
    if (this.lean2 !== undefined) this.pitch += (this.lean2 - this.pitch) * soft;
    if (this.farGoal) this.dist += (this.farGoal - this.dist) * soft;
    if (this.intro > 0) this.intro -= dt;
    const map = this.mode === 'map' || this.intro > 0;
    const ease = Math.min(1, dt * (this.snap ? 1000 : 5));
    this.snap = false;
    let pos;
    let look;
    if (this.mode !== 'free') this.camYaw = this.yaw;
    if (this.mode === 'free') {
      pos = this.freePos;
      look = pos.clone().add(V(Math.cos(this.yaw) * Math.cos(this.freePitch), -Math.sin(this.freePitch), Math.sin(this.yaw) * Math.cos(this.freePitch)).multiplyScalar(6));
    } else if (map) {
      // celá jamka: dlhšia strana dráhy ide pozdĺž dlhšej strany obrazovky
      const X = w.W * T;
      const Y = w.H * T;
      const wide = this.w > this.h;
      const turn = wide ? Y > X * 1.15 : X > Y * 1.6;
      const yaw = this.mode === 'map' && this.mapYaw !== undefined && !this.tv ? this.mapYaw : turn ? 0 : -Math.PI / 2;
      const pitch = this.tv ? 0.98 : 1.05;
      const c = V(X / 2, 0.2, Y / 2);
      const dir = V(-Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.sin(yaw) * Math.cos(pitch));
      const probe = this.cam.clone();
      if (!this.tv && this.w < 700 && this.h > this.w) c.z += Y * 0.06;
      let lo = 6;
      let hi = 90;
      const fits = (d) => {
        probe.position.copy(c).addScaledVector(dir, d);
        probe.lookAt(c);
        probe.updateMatrixWorld();
        probe.matrixWorldInverse.copy(probe.matrixWorld).invert();
        const top = this.tv ? 0.93 : 1 - (2 * (this.h > 500 ? 112 : 50)) / this.h;
        const low = this.tv ? -0.93 : this.w < 700 && this.h > this.w ? -1 + 250 / this.h : -0.88; // dole je na mobile panel
        for (const [x, y] of [[0, 0], [X, 0], [0, Y], [X, Y]]) for (const z of [0, w.cup.z + 1.2]) {
          const v = V(x, z, y).project(probe);
          if (Math.abs(v.x) > 0.95 || v.y > top || v.y < low) return false;
        }
        return true;
      };
      if (this.fitKey !== `${this.key}|${this.w}|${this.h}|${yaw}`) {
        for (let i = 0; i < 16; i++) {
          const mid = (lo + hi) / 2;
          if (fits(mid)) hi = mid;
          else lo = mid;
        }
        this.fitDist = hi;
        this.fitKey = `${this.key}|${this.w}|${this.h}|${yaw}`;
      }
      pos = c.clone().addScaledVector(dir, this.fitDist * (this.mapZoom || 1));
      if (this.scene.fog) this.scene.fog.near = Math.max(45, this.fitDist * 1.4);
      look = c;
    } else {
      const b = this.balls.get(this.me) || this.balls.get(this.follow) || [...this.balls.values()].find((x) => x.moving) || [...this.balls.values()].find((x) => x.strokes);
      if (b) {
        this.target.lerp(b.pos, Math.min(1, dt * 9));
      } else this.target.lerp(V(w.cup.x, w.cup.z, w.cup.y), Math.min(1, dt * 3));
      const tilt = this.pitch;
      const tall = this.w < this.h;
      const d = this.dist * (tall ? 1.12 : 1);
      const f = V(Math.cos(this.yaw), 0, Math.sin(this.yaw));
      // loptička je pod stredom, aby bolo vidieť pred ňu
      look = this.target.clone().addScaledVector(f, d * (tall ? 0.2 : 0.16));
      look.y += 0.2;
      pos = this.target.clone().addScaledVector(f, -d * Math.cos(tilt));
      pos.y += d * Math.sin(tilt) + 0.3;
    }
    if (!this.camPos) {
      this.camPos = pos.clone();
      this.camLook = look.clone();
    }
    // pri mierení a sledovaní loptičky ide kamera hneď, medzi pohľadmi plynule
    // medzi pohľadmi sa prelína, inak kamera sleduje cieľ presne (dvojité zjemnenie ju rozhojdalo)
    const kind = map ? 'map' : this.mode;
    if (this.wasKind !== undefined && kind !== this.wasKind) this.blend = 0.9;
    this.wasKind = kind;
    this.blend = Math.max(0, (this.blend || 0) - dt);
    const done = 1 - this.blend / 0.9;
    const k = this.blend > 0 ? Math.max(ease, done * done) : map ? Math.min(1, dt * 9) : 1;
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    this.cam.position.copy(this.camPos);
    this.cam.lookAt(this.camLook);
    this.cam.updateMatrixWorld();
  }

  /** kde na obrazovke je bod sveta */
  screen(v) {
    const p = v.clone().project(this.cam);
    return p.z > 1 ? null : [((p.x + 1) / 2) * this.w, ((1 - p.y) / 2) * this.h];
  }
  /** šípka na kraji obrazovky, keď vlajku nevidno */
  compass() {
    const el = this.o.arrow;
    if (!el) return;
    const c = this.world.cup;
    const v = V(c.x, c.z + 0.8, c.y);
    const p = this.screen(v);
    const seen = p && p[0] > 20 && p[0] < this.w - 20 && p[1] > 60 && p[1] < this.h - 20;
    const show = !seen && this.mode === 'ball' && this.intro <= 0 && !this.aiming;
    if (el.hidden === show) el.hidden = !show;
    if (!show) return;
    // smer od loptičky k jamke otočený podľa kamery
    const a = Math.atan2(c.y - this.target.z, c.x - this.target.x) - this.yaw - Math.PI / 2;
    const [mx, my] = [this.w / 2, this.h * 0.5];
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    const k = Math.min((mx - 34) / Math.max(0.01, Math.abs(dx)), (dy < 0 ? my - 128 : this.h * 0.5 - 90) / Math.max(0.01, Math.abs(dy)));
    el.style.transform = `translate(${(mx + dx * k).toFixed(0)}px, ${(my + dy * k).toFixed(0)}px) translate(-50%, -50%)`;
    el.style.setProperty('--a', `${(a * 57.3 + 90).toFixed(0)}deg`);
  }
  labels() {
    this.compass();
    if (!this.o.tags) return;
    for (const [n, b] of this.balls) {
      if (!b.tag) continue;
      const hide = (n === this.me && !this.tv && this.mode === 'ball') || (b.strokes === 0 && n !== this.me && n !== this.follow) || b.sinking;
      const p = hide ? null : this.screen(b.pos.clone().add(V(0, 0.45, 0)));
      if (!p || p[0] < -40 || p[1] < 0 || p[0] > this.w + 40 || p[1] > this.h + 30) {
        b.tag.style.display = 'none';
        continue;
      }
      b.tag.style.display = '';
      // ďaleko od kamery je meno menšie a slabšie, pri mierení takmer zmizne
      const far = this.mode === 'map' ? 0 : Math.min(1, Math.max(0, (this.cam.position.distanceTo(b.pos) - 9) / 16));
      b.tag.style.opacity = this.aiming ? 0.25 : (this.tv ? 1 : 0.9 - far * 0.45).toFixed(2);
      b.tag.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) translate(-50%, -100%)`;
    }
  }
}
const n0 = (b) => b.moving;
