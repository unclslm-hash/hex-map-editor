'use strict';
/* Landmark symbols: 5 per category, drawn as stroke paths in a -10..10 box.
   Index 0 is the category's default; subtypes can be assigned any of the 5. */
const GLYPHS = (() => {
  const n = v => Math.round(v * 100) / 100;
  const C = (x, y, r) => `M${n(x + r)},${n(y)} A${r},${r} 0 1 1 ${n(x - r)},${n(y)} A${r},${r} 0 1 1 ${n(x + r)},${n(y)} Z`;
  const rotRect = (x, y, w, h, deg) => {
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const pts = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([px, py]) => [n(px * c - py * s), n(px * s + py * c)]);
    return 'M' + pts.map(p => p.join(',')).join(' L') + ' Z';
  };
  const G = {
    animal: [
      ['Paw', C(0, 2.5, 2.8) + C(-4.2, -1.5, 1.2) + C(-1.5, -4.5, 1.2) + C(1.5, -4.5, 1.2) + C(4.2, -1.5, 1.2)],
      ['Horned grazer', 'M-3.5,-1 Q0,8 3.5,-1 Z M-3.5,-1 Q-6,-3.5 -6.5,-7 M3.5,-1 Q6,-3.5 6.5,-7'],
      ['Claw marks', 'M-5,-6 Q-3,0 -5,6 M0,-7 Q2,0 0,7 M5,-6 Q7,0 5,6'],
      ['Wings', 'M-7.5,1 Q-4,-5 0,1 Q4,-5 7.5,1 M0,1 L0,4.5'],
      ['Bone', 'M-3.6,-2.2 L3.6,2.2' + C(-5.4, -2.2, 1.5) + C(-3.9, -4.6, 1.5) + C(5.4, 2.2, 1.5) + C(3.9, 4.6, 1.5)]
    ],
    fish: [
      ['Fish', 'M-6,0 Q-1,-5 4,0 Q-1,5 -6,0 Z M4,0 L7,-3 L7,3 Z'],
      ['Eel', 'M-7.5,2 Q-4.5,-3 -2,1 T3,1 Q5.5,-2.5 7.5,-1' + C(6.2, -1.3, 0.6)],
      ['Shell', 'M-6.5,3.5 A6.5,6.5 0 0 1 6.5,3.5 Z M0,3.5 L-3.5,-2.2 M0,3.5 L0,-3 M0,3.5 L3.5,-2.2'],
      ['Crab', C(0, 1.5, 3) + 'M-2.6,-0.5 L-5.5,-4.5 M2.6,-0.5 L5.5,-4.5 M-2.8,3 L-6.5,4.5 M2.8,3 L6.5,4.5'],
      ['Jellyfish', 'M-5.5,0.5 A5.5,5.5 0 0 1 5.5,0.5 Z M-3,0.5 L-3,6.5 M0,0.5 L0,7.5 M3,0.5 L3,6.5']
    ],
    flower: [
      ['Five petals', C(0, 0, 1.6) + C(0, -4, 2.3) + C(3.8, -1.24, 2.3) + C(2.35, 3.24, 2.3) + C(-2.35, 3.24, 2.3) + C(-3.8, -1.24, 2.3)],
      ['Tulip', 'M-4,-6 L-4,-1.5 Q0,4 4,-1.5 L4,-6 L2,-3 L0,-6 L-2,-3 Z M0,2 L0,7.5'],
      ['Herb sprig', 'M0,7.5 L0,-6.5 M0,2.5 Q-5.5,1.5 -5.5,-2.5 Q-1,-2 0,2.5 M0,-1.5 Q5.5,-2.5 5.5,-6.5 Q1,-6 0,-1.5'],
      ['Mushroom', 'M-6.5,0.5 A6.5,6.5 0 0 1 6.5,0.5 Z M-2,0.5 L-2,6.5 L2,6.5 L2,0.5'],
      ['Rare star', 'M0,-7.5 L1.7,-1.7 L7.5,0 L1.7,1.7 L0,7.5 L-1.7,1.7 L-7.5,0 L-1.7,-1.7 Z']
    ],
    crop: [
      ['Apple', 'M0,-2.5 C-3,-5 -7,-3 -6.5,1 C-6,5 -3,7.5 0,6 C3,7.5 6,5 6.5,1 C7,-3 3,-5 0,-2.5 Z M0,-2.5 L0.6,-6.2 M0.6,-5.2 Q3.5,-7.6 5.2,-5.6 Q2.6,-4.2 0.6,-5.2 Z'],
      ['Carrot', 'M-2,-3 L3,-3 L0.5,7.5 Z M0.5,-3 L-2.5,-7.5 M0.5,-3 L0.5,-8 M0.5,-3 L3.5,-7.5'],
      ['Wheat', 'M0,7.5 L0,-7.5 M0,-4.5 L-3,-6.5 M0,-4.5 L3,-6.5 M0,-1.5 L-3,-3.5 M0,-1.5 L3,-3.5 M0,1.5 L-3,-0.5 M0,1.5 L3,-0.5'],
      ['Berries', C(-2.6, 2, 2.5) + C(2.6, 2, 2.5) + C(0, -2.4, 2.5) + 'M0,-4.9 L1.5,-7.5'],
      ['Pea pod', 'M-7.5,2 Q0,-5.5 7.5,-2 Q0,5.5 -7.5,2 Z' + C(-3, 0.7, 1.2) + C(0, -0.2, 1.2) + C(3, -0.8, 1.2)]
    ],
    tower: [
      ['Relay spire', 'M-2,6 L0,-6 L2,6 M-4,6 L4,6 M-3,-1 L3,-1'],
      ['Watchtower', 'M-3.5,7 L-2,-3 L2,-3 L3.5,7 M-5,-3 L5,-3 L5,-6.5 L-5,-6.5 Z M-1,1.5 L1,1.5'],
      ['Beacon', 'M0,7 L0,-1 M-3,7 L3,7' + C(0, -2.5, 1.3) + 'M-3.5,-5 A5,5 0 0 1 3.5,-5 M-6,-7 A8,8 0 0 1 6,-7'],
      ['Obelisk', 'M-2.8,7 L-1.6,-4 L0,-7.5 L1.6,-4 L2.8,7 Z M-2,0.5 L2,0.5'],
      ['Gate', 'M-6.5,7 L-6.5,-1 A6.5,6.5 0 0 1 6.5,-1 L6.5,7 M-2.5,7 L-2.5,1.5 A2.5,2.5 0 0 1 2.5,1.5 L2.5,7']
    ],
    sat: [
      ['Satellite', rotRect(-2.5, -2.5, 5, 5, -30) + ' ' + rotRect(-8, -1.8, 4, 3.6, -30) + ' ' + rotRect(4, -1.8, 4, 3.6, -30)],
      ['Probe', 'M-3,-4.5 L3,-4.5 L5.5,5 L-5.5,5 Z M0,-4.5 L0,-7.5' + C(0, 1, 1.5)],
      ['Impact crater', 'M-6.5,4.5 Q0,1 6.5,4.5 Q0,8 -6.5,4.5 Z M1.5,1.5 L6,-6 M-1,1.5 L0.5,-7.5 M-3,2 L-6.5,-3.5'],
      ['Dish', 'M-6.5,-3.5 Q0,6 6.5,-3.5 Z M0,1.2 L3,-5 M0,1.2 L0,7 M-3,7 L3,7'],
      ['Solar array', 'M-7.5,-4 L7.5,-4 L7.5,4 L-7.5,4 Z M-2.5,-4 L-2.5,4 M2.5,-4 L2.5,4 M-7.5,0 L7.5,0']
    ],
    civ: [
      ['Temple', 'M-4.5,5 L-4.5,0 M0,5 L0,0 M4.5,5 L4.5,0 M-6,5 L6,5 M-6,0 L6,0 L0,-5 Z'],
      ['Glyph tablet', 'M-5,7 L-5,-3.5 A5,4 0 0 1 5,-3.5 L5,7 Z M-2.5,-2 L2.5,-2 M-2.5,1.2 L1.5,1.2 M-2.5,4.2 L2.5,4.2'],
      ['Statue', C(0, -3.8, 3) + 'M-5,7 Q-5,0.8 0,0.8 Q5,0.8 5,7 Z'],
      ['Tomb', 'M-4.5,7 L-4.5,-2.5 A4.5,4.5 0 0 1 4.5,-2.5 L4.5,7 Z M0,-3 L0,4 M-2.2,-0.3 L2.2,-0.3'],
      ['Sigil eye', 'M-7.5,0 Q0,-7 7.5,0 Q0,7 -7.5,0 Z' + C(0, 0, 2.1)]
    ],
    arch: [
      ['Pickaxe', 'M-5,6 L3.2,-4.6 M-2,-6.2 Q5,-6.5 6.5,0.5'],
      ['Brush', 'M-6.5,6.5 L0.5,-0.5 M0.5,-0.5 L2.5,-6.5 L7,-2 L1,0 Z'],
      ['Artifact chest', 'M-6.5,-1 L6.5,-1 L6.5,6 L-6.5,6 Z M-6.5,-1 L-6.5,-3.5 Q0,-7.5 6.5,-3.5 L6.5,-1 M-1.2,1.2 L1.2,1.2 L1.2,3.4 L-1.2,3.4 Z'],
      ['Fossil spiral', 'M0,0 A1.5,1.5 0 0 1 3,0 A3,3 0 0 1 -3,0 A4.5,4.5 0 0 1 6,0 A6,6 0 0 1 -6.5,0'],
      ['Dig grid', 'M-6.5,-6.5 L6.5,-6.5 L6.5,6.5 L-6.5,6.5 Z M-6.5,0 L6.5,0 M0,-6.5 L0,6.5']
    ]
  };
  return G;
})();
/* default icon for the starting subtypes */
const DEFAULT_SUB_ICONS = {
  animal: { Grazer: 1, Predator: 2, Scavenger: 4, Flyer: 3 },
  fish: { 'Lake species': 0, 'River species': 1, 'Pond species': 3 },
  flower: { Wildflower: 0, 'Medicinal herb': 2, 'Rare bloom': 4 },
  crop: { Fruit: 0, Vegetable: 4, 'Root crop': 1, Berry: 3, Grain: 2 },
  tower: { 'Relay spire': 0, Watchtower: 1, Beacon: 2 },
  sat: { 'Orbital array': 4, Probe: 1, Debris: 2 },
  civ: { Ruins: 0, Glyphs: 1, Statue: 2, 'Burial site': 3 },
  arch: { 'Dig site': 0, 'Artifact cache': 2, 'Fossil bed': 3, 'Buried structure': 4 }
};
const glyphPathCache = new Map();
function glyphPath(cat, idx) {
  const set = GLYPHS[cat] || GLYPHS.tower; const g = set[idx] || set[0]; const key = cat + ':' + idx;
  let p = glyphPathCache.get(key); if (!p) { p = new Path2D(g[1]); glyphPathCache.set(key, p); }
  return p;
}
/* which of the 5 symbols a landmark uses (from its subtype) */
function iconIdx(o) { const m = (S.lists.subIcons || {})[o.cat] || {}; const v = m[o.sub]; return typeof v === 'number' ? v : 0; }
