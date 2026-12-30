/* Generátor avatarov – každý avatar je kód "farba-oči-ústa-doplnok". */
(function () {
  const RANGES = [12, 6, 6, 8];
  const COLORS = ['#ff6b57', '#ff9f1c', '#ffd23f', '#a5d936', '#3ddc97', '#19c3c9', '#4aa8ff', '#6c63ff', '#b06bff', '#ff6bb5', '#b07a55', '#8a9bb0'];
  const LABELS = {
    color: ['Paradajka', 'Mandarínka', 'Slnko', 'Limetka', 'Mäta', 'Tyrkys', 'Obloha', 'Indigo', 'Fialka', 'Ruža', 'Kakao', 'Bridlica'],
    eyes: ['Bodky', 'Vypúlené', 'Ospalé', 'Kyklop', 'Nahnevané', 'Okuliare'],
    mouth: ['Úsmev', 'Škľab', 'Údiv', 'Jazyk', 'Úškrn', 'Tesáky'],
    acc: ['Nič', 'Párty klobúk', 'Rožky', 'Mašľa', 'Tykadlo', 'Čiapka', 'Kvet', 'Cylinder'],
  };

  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const f = (c) => Math.max(0, Math.min(255, Math.round(c + amt)));
    const r = f(n >> 16), g = f((n >> 8) & 255), b = f(n & 255);
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }

  function parse(code) {
    const p = String(code || '').split('-').map((x) => parseInt(x, 10));
    if (p.length !== 4 || p.some((x, i) => !(x >= 0 && x < RANGES[i]))) return [6, 0, 0, 0];
    return p;
  }

  const EYES = [
    '<circle cx="38" cy="50" r="5.5" fill="#1b1220"/><circle cx="62" cy="50" r="5.5" fill="#1b1220"/><circle cx="40" cy="48" r="1.8" fill="#fff"/><circle cx="64" cy="48" r="1.8" fill="#fff"/>',
    '<circle cx="37" cy="48" r="11" fill="#fff" stroke="#1b1220" stroke-width="2"/><circle cx="63" cy="48" r="11" fill="#fff" stroke="#1b1220" stroke-width="2"/><circle cx="40" cy="51" r="5" fill="#1b1220"/><circle cx="60" cy="45" r="5" fill="#1b1220"/>',
    '<path d="M29 51 Q37 57 45 51" stroke="#1b1220" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M55 51 Q63 57 71 51" stroke="#1b1220" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
    '<circle cx="50" cy="47" r="14" fill="#fff" stroke="#1b1220" stroke-width="2.5"/><circle cx="52" cy="49" r="7" fill="#1b1220"/><circle cx="55" cy="46" r="2.4" fill="#fff"/>',
    '<path d="M28 40 L45 46" stroke="#1b1220" stroke-width="4" stroke-linecap="round"/><path d="M72 40 L55 46" stroke="#1b1220" stroke-width="4" stroke-linecap="round"/><circle cx="38" cy="53" r="4.5" fill="#1b1220"/><circle cx="62" cy="53" r="4.5" fill="#1b1220"/>',
    '<path d="M24 44 H76" stroke="#1b1220" stroke-width="3"/><rect x="26" y="43" width="21" height="13" rx="5" fill="#1b1220"/><rect x="53" y="43" width="21" height="13" rx="5" fill="#1b1220"/><path d="M30 47 L36 47" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".6"/>',
  ];

  const MOUTHS = [
    '<path d="M40 66 Q50 75 60 66" stroke="#1b1220" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
    '<path d="M36 64 Q50 80 64 64 Z" fill="#1b1220"/><path d="M40 65 H60 L58 69 H42 Z" fill="#fff"/>',
    '<ellipse cx="50" cy="69" rx="5.5" ry="7" fill="#1b1220"/>',
    '<path d="M39 65 Q50 73 61 65" stroke="#1b1220" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M47 69 Q48 79 53 78 Q57 77 55 68" fill="#ff5d8f" stroke="#1b1220" stroke-width="2"/>',
    '<path d="M40 69 Q52 70 61 62" stroke="#1b1220" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
    '<path d="M37 65 Q50 72 63 65" stroke="#1b1220" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M42 67 L44.5 74 L47 68 Z M53 68 L55.5 74 L58 67 Z" fill="#fff" stroke="#1b1220" stroke-width="1.2" stroke-linejoin="round"/>',
  ];

  function acc(i, c) {
    switch (i) {
      case 1:
        return '<path d="M38 22 L52 -2 L64 22 Z" fill="#ffd23f" stroke="#1b1220" stroke-width="2.5" stroke-linejoin="round"/><path d="M43 13 L60 15 M47 5 L57 7" stroke="#ff5d8f" stroke-width="3"/><circle cx="52" cy="-2" r="4" fill="#ff5d8f"/>';
      case 2:
        return '<path d="M26 26 Q16 8 24 -2 Q30 12 36 20 Z" fill="#fff4e0" stroke="#1b1220" stroke-width="2.5" stroke-linejoin="round"/><path d="M74 26 Q84 8 76 -2 Q70 12 64 20 Z" fill="#fff4e0" stroke="#1b1220" stroke-width="2.5" stroke-linejoin="round"/>';
      case 3:
        return '<path d="M50 20 L33 10 Q29 20 33 29 Z M50 20 L67 10 Q71 20 67 29 Z" fill="#ff5d8f" stroke="#1b1220" stroke-width="2.5" stroke-linejoin="round"/><circle cx="50" cy="20" r="5" fill="#ff5d8f" stroke="#1b1220" stroke-width="2.5"/>';
      case 4:
        return '<path d="M50 18 Q46 6 54 -1" stroke="#1b1220" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="54" cy="-1" r="5" fill="#ffd23f" stroke="#1b1220" stroke-width="2.5"/>';
      case 5:
        return '<path d="M20 30 Q22 8 50 7 Q78 8 80 30 Z" fill="' + shade(c, -60) + '" stroke="#1b1220" stroke-width="2.5"/><rect x="18" y="26" width="64" height="9" rx="4.5" fill="' + shade(c, -90) + '" stroke="#1b1220" stroke-width="2.5"/><circle cx="50" cy="5" r="5.5" fill="#fff4e0" stroke="#1b1220" stroke-width="2.5"/>';
      case 6:
        return '<g transform="translate(70 22)"><circle r="5" cx="0" cy="-7" fill="#fff"/><circle r="5" cx="7" cy="-1" fill="#fff"/><circle r="5" cx="4" cy="7" fill="#fff"/><circle r="5" cx="-4" cy="7" fill="#fff"/><circle r="5" cx="-7" cy="-1" fill="#fff"/><circle r="4" fill="#ffd23f" stroke="#1b1220" stroke-width="1.5"/></g>';
      case 7:
        return '<rect x="34" y="-4" width="32" height="26" rx="2" fill="#1b1220"/><rect x="34" y="12" width="32" height="5" fill="#c8102e"/><rect x="24" y="20" width="52" height="6" rx="3" fill="#1b1220"/>';
      default:
        return '';
    }
  }

  function svg(code, extraClass) {
    const [ci, ei, mi, ai] = parse(code);
    const c = COLORS[ci];
    return (
      '<svg class="av ' + (extraClass || '') + '" viewBox="0 -8 100 112" aria-hidden="true">' +
      '<path d="M50 14 C80 14 90 34 90 58 C90 84 74 96 50 96 C26 96 10 84 10 58 C10 34 20 14 50 14 Z" fill="' + c + '" stroke="#1b1220" stroke-width="3"/>' +
      '<path d="M20 74 C28 90 72 90 80 74 C74 92 26 92 20 74 Z" fill="' + shade(c, -40) + '" opacity=".55"/>' +
      '<ellipse cx="30" cy="34" rx="9" ry="5" fill="#fff" opacity=".35" transform="rotate(-25 30 34)"/>' +
      '<circle cx="27" cy="64" r="5" fill="#ff5d8f" opacity=".35"/><circle cx="73" cy="64" r="5" fill="#ff5d8f" opacity=".35"/>' +
      EYES[ei] +
      MOUTHS[mi] +
      acc(ai, c) +
      '</svg>'
    );
  }

  function random() {
    return RANGES.map((n) => Math.floor(Math.random() * n)).join('-');
  }

  window.Avatars = { RANGES, COLORS, LABELS, svg, parse, random };
})();
