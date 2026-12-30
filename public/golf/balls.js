/*
 * Minigolf: vzhľad loptičiek. Vzor sa nakreslí do obrázka, ten sa v 3D natiahne na guľu
 * a z toho istého obrázka je aj ikonka vo výbere.
 */
const GolfBalls = (() => {
  'use strict';
  const INK = '#17131c';
  const COLORS = ['#ffffff', '#ff3b3b', '#2f7bff', '#ffd22e', '#35c46b', '#ff8a1f', '#b04dff', '#ff7ab8', '#19d3da', '#8a5a34', '#17131c', '#a6e22e', '#d6004f', '#6ab8ff', '#7d7a85', '#ffb199', '#00897b', '#c9a0ff', '#f4e1a6', '#5b2d8e'];
  const STYLES = ['Pásik', 'Bodky', 'Futbal', 'Basketbal', 'Melón', 'Lízanka', 'Hviezdy', 'Dúha', 'Smajlík', 'Oko'];
  const W = 256;
  const H = 128;
  const light = (c) => {
    const n = parseInt(c.slice(1), 16);
    return 0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255) > 150;
  };
  const made = new Map();

  function star(g, x, y, r, sx) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const q = i % 2 ? r * 0.45 : r;
      g.lineTo(x + Math.cos(a) * q * sx, y + Math.sin(a) * q);
    }
    g.fill();
  }
  /** kruh na guli: pri póloch sa v obrázku rozširuje */
  const dot = (g, u, v, r) => {
    const k = 1 / Math.max(0.25, Math.sin(v * Math.PI));
    for (const d of [-1, 0, 1]) {
      g.beginPath();
      g.ellipse((u + d) * W, v * H, r * k, r, 0, 0, 7);
      g.fill();
    }
    return k;
  };

  function paint(c, s) {
    const key = c + '-' + s;
    if (made.has(key)) return made.get(key);
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const base = COLORS[c] || COLORS[0];
    const alt = c === 0 ? '#e6194f' : light(base) ? INK : '#ffffff';
    g.fillStyle = base;
    g.fillRect(0, 0, W, H);
    g.fillStyle = g.strokeStyle = alt;
    if (s === 0) g.fillRect(0, H * 0.41, W, H * 0.18);
    else if (s === 1) {
      for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) dot(g, (i + (j % 2) / 2) / 6, 0.26 + j * 0.24, 9);
      dot(g, 0.5, 0.03, 9);
      dot(g, 0.5, 0.97, 9);
    } else if (s === 2) {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, W, H);
      g.fillStyle = c === 0 ? INK : base;
      for (let i = 0; i < 5; i++) {
        dot(g, i / 5, 0.352, 13);
        dot(g, (i + 0.5) / 5, 0.648, 13);
      }
      g.fillRect(0, 0, W, 11);
      g.fillRect(0, H - 11, W, 11);
    } else if (s === 3) {
      g.strokeStyle = base === INK ? '#fff' : INK;
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(0, H / 2);
      g.lineTo(W, H / 2);
      for (const u of [0, 0.25, 0.5, 0.75, 1]) {
        g.moveTo(u * W, 0);
        g.lineTo(u * W, H);
      }
      g.stroke();
    } else if (s === 4) {
      for (let i = 0; i < 8; i++) {
        g.beginPath();
        for (let y = 0; y <= H; y += 4) g.lineTo((i / 8) * W + 9 + Math.sin(y / 7 + i) * 3, y);
        for (let y = H; y >= 0; y -= 4) g.lineTo((i / 8) * W + 23 + Math.sin(y / 6 + i) * 3, y);
        g.fill();
      }
    } else if (s === 5) {
      for (let i = -4; i < 9; i++) {
        g.beginPath();
        g.moveTo((i / 5) * W, 0);
        g.lineTo((i / 5) * W + W / 10, 0);
        g.lineTo((i / 5 + 0.55) * W + W / 10, H);
        g.lineTo((i / 5 + 0.55) * W, H);
        g.fill();
      }
    } else if (s === 6) {
      for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) star(g, ((i + 0.3 + (j % 2) / 2) / 5) * W, (0.25 + j * 0.25) * H, 12, 1 / Math.sin((0.25 + j * 0.25) * Math.PI));
    } else if (s === 7) {
      ['#ff3b3b', '#ff8a1f', '#ffd22e', '#35c46b', '#2f7bff', '#b04dff'].forEach((q, i) => {
        g.fillStyle = q;
        g.fillRect(0, (i * H) / 6, W, H / 6 + 1);
      });
    } else if (s === 8) {
      for (const u of [0.25, 0.75]) {
        g.fillStyle = alt;
        g.fillRect(u * W - 17, 40, 9, 17);
        g.fillRect(u * W + 8, 40, 9, 17);
        g.lineWidth = 6;
        g.lineCap = 'round';
        g.beginPath();
        g.arc(u * W, 62, 20, 0.25, Math.PI - 0.25);
        g.stroke();
      }
    } else if (s === 9) {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, W, H);
      for (const u of [0.25, 0.75]) {
        g.fillStyle = c === 0 ? '#2f7bff' : base;
        dot(g, u, 0.5, 25);
        g.fillStyle = base === INK ? '#e6194f' : INK;
        dot(g, u, 0.5, 13);
        g.fillStyle = '#ffffff';
        dot(g, u + 0.02, 0.44, 4);
      }
    }
    made.set(key, cv);
    return cv;
  }

  // ikonka: ten istý obrázok premietnutý na guľu
  const icons = new Map();
  function icon(c, s) {
    const key = c + '-' + s;
    if (icons.has(key)) return icons.get(key);
    const N = 72;
    const tex = paint(c, s).getContext('2d').getImageData(0, 0, W, H).data;
    const cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const g = cv.getContext('2d');
    const im = g.createImageData(N, N);
    const R = N / 2 - 1;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const a = (x + 0.5 - N / 2) / R;
      const b = (y + 0.5 - N / 2) / R;
      const d = a * a + b * b;
      if (d > 1) continue;
      const z = Math.sqrt(1 - d);
      // mierne naklonená guľa
      const q = 0.38;
      const by = b * Math.cos(q) - z * Math.sin(q);
      const bz = b * Math.sin(q) + z * Math.cos(q);
      const u = (0.25 + Math.atan2(a, bz) / (Math.PI * 2) + 1) % 1;
      const v = Math.acos(Math.max(-1, Math.min(1, -by))) / Math.PI;
      const i = (Math.min(H - 1, Math.floor(v * H)) * W + Math.min(W - 1, Math.floor(u * W))) * 4;
      const l = d > 0.8 ? 0 : -a * 0.4 - b * 0.7 + z * 0.55 < 0.05 ? 0.82 : 1;
      const o = (y * N + x) * 4;
      im.data[o] = l ? tex[i] * l : 23;
      im.data[o + 1] = l ? tex[i + 1] * l : 19;
      im.data[o + 2] = l ? tex[i + 2] * l : 28;
      im.data[o + 3] = Math.min(255, (1 - d) * R * 255);
    }
    g.putImageData(im, 0, 0);
    icons.set(key, cv.toDataURL());
    return icons.get(key);
  }

  const read = () => {
    try {
      const v = JSON.parse(localStorage.getItem('stolovka.ball'));
      return v && COLORS[v.c] && STYLES[v.s] ? { c: v.c, s: v.s } : null;
    } catch (e) {
      return null;
    }
  };
  const save = (v) => {
    try { localStorage.setItem('stolovka.ball', JSON.stringify(v)); } catch (e) { /* súkromné okno */ }
  };

  /** výber farby a vzoru; pri každej zmene zavolá onPick({c, s}) */
  function picker(el, now, onPick) {
    let v = { ...now };
    const draw = () => {
      el.innerHTML = `<div class="gl-pick"><img class="now" src="${icon(v.c, v.s)}" alt="Tvoja loptička"><div><b>Vzor</b><div class="row">${STYLES.map((n, i) => `<button type="button" data-s="${i}" class="${i === v.s ? 'on' : ''}" title="${n}" aria-label="${n}" aria-pressed="${i === v.s}"><img src="${icon(v.c, i)}" alt=""></button>`).join('')}</div>
        <b>Farba</b><div class="row">${COLORS.map((q, i) => `<button type="button" data-c="${i}" class="col ${i === v.c ? 'on' : ''}" style="--c:${q}" aria-label="Farba ${i + 1}" aria-pressed="${i === v.c}"></button>`).join('')}</div></div></div>`;
      el.querySelectorAll('button').forEach((b) => (b.onclick = () => {
        v = b.dataset.s ? { ...v, s: Number(b.dataset.s) } : { ...v, c: Number(b.dataset.c) };
        save(v);
        const at = b.dataset.s ? `[data-s="${b.dataset.s}"]` : `[data-c="${b.dataset.c}"]`;
        draw();
        el.querySelector(at).focus({ preventScroll: true });
        onPick(v);
      }));
    };
    draw();
  }
  return { COLORS, STYLES, paint, icon, read, save, picker };
})();
