'use strict';
/* Per-tile facts computed from the shapes: boundary, biomes, transition zones, water, depth steps. */
const D = {
  dirty: true, ver: 0, cols: 0, rows: 0,
  inB: null, bio: null, wat: null, wsteps: {}, zones: [], zoneOf: null, mapped: null, bioTiles: {}, watTiles: {},
  idx(c, r) { return r * S.cols + c; },
  inGrid(c, r) { return c >= 0 && r >= 0 && c < S.cols && r < S.rows; },
  ensure() { if (this.dirty) this.compute(); },
  compute() {
    const cols = S.cols, rows = S.rows, n = cols * rows; this.cols = cols; this.rows = rows;
    const inB = new Uint8Array(n), bio = new Array(n), wat = new Array(n), zoneOf = new Array(n);
    const prep = pts => ({ pts, bb: G.bbox(pts) });
    const B = S.boundary && S.boundary.length >= 3 ? prep(S.boundary) : null;
    const bios = S.biomes.filter(b => b.pts && b.pts.length >= 3).map(b => Object.assign(prep(b.pts), { id: b.id }));
    const wats = S.water.map(w => { const pts = w.cl ? (w.cl.length >= 2 ? G.riverBanks(w).poly : null) : w.pts; return pts && pts.length >= 3 ? Object.assign(prep(pts), { id: w.id, w }) : null; }).filter(Boolean);
    const off = [{ x: 0, y: 0 }]; for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i - Math.PI / 2; off.push({ x: Math.cos(a) * G.R * 0.62, y: Math.sin(a) * G.R * 0.62 }); }
    const out = (o, p) => p.x + G.R < o.bb.x0 || p.x - G.R > o.bb.x1 || p.y + G.R < o.bb.y0 || p.y - G.R > o.bb.y1;
    const hits = (o, p) => { if (out(o, p)) return false; for (const d of off) if (G.pip({ x: p.x + d.x, y: p.y + d.y }, o.pts)) return true; return false; };
    const count = (o, p) => { if (out(o, p)) return 0; let n = 0; for (const d of off) if (G.pip({ x: p.x + d.x, y: p.y + d.y }, o.pts)) n++; return n; };
    const zmap = new Map(); this.bioTiles = {}; this.watTiles = {};
    const dps = {}; for (const d of S.depthPts) (dps[d.wid] = dps[d.wid] || []).push(d);
    this.wsteps = {};
    for (const w of wats) this.wsteps[w.id] = new Map();
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c, p = G.center(c, r);
      inB[i] = B ? (hits(B, p) ? 1 : 0) : 1;
      let bl = null, deep = null;
      for (const b of bios) { const n = count(b, p); if (n) { (bl = bl || []).push(b.id); (this.bioTiles[b.id] = this.bioTiles[b.id] || []).push(i); if (n >= 3) (deep = deep || []).push(b.id); } }
      bio[i] = bl;
      /* a transition zone is where biome shapes really overlap, not a shared border */
      if (deep && deep.length > 1) {
        const ids = deep.slice().sort().slice(0, 3); const key = ids.join('+'); let z = zmap.get(key);
        if (!z) { z = { key, ids, tiles: [] }; zmap.set(key, z); }
        z.tiles.push(i); zoneOf[i] = key;
      }
      let wl = null;
      for (const w of wats) if (hits(w, p)) {
        (wl = wl || []).push(w.id); (this.watTiles[w.id] = this.watTiles[w.id] || []).push(i);
        const pts = dps[w.id]; let st = w.w.defStep || 1;
        if (pts && pts.length) {
          let sw = 0, s = 0, exact = 0;
          for (const d of pts) { const dd = (d.x - p.x) ** 2 + (d.y - p.y) ** 2; if (dd < 1) { exact = d.step; break; } sw += 1 / dd; s += d.step / dd; }
          st = exact || Math.round(s / sw);
        }
        st = Math.max(1, Math.min(S.depthSteps.length || 1, st));
        this.wsteps[w.id].set(i, st);
      }
      wat[i] = wl;
    }
    this.inB = inB; this.bio = bio; this.wat = wat; this.zoneOf = zoneOf;
    this.zones = [...zmap.values()].map(z => {
      let x = 0, y = 0; for (const i of z.tiles) { const p = G.center(i % cols, Math.floor(i / cols)); x += p.x; y += p.y; }
      return Object.assign(z, { cx: x / z.tiles.length, cy: y / z.tiles.length });
    }).sort((a, b) => b.tiles.length - a.tiles.length);
    /* mapped area for the Tiles sheet: inside the boundary (or any content), plus 2 rings */
    let m = new Uint8Array(n);
    if (B) { for (let i = 0; i < n; i++) m[i] = inB[i]; }
    else {
      for (let i = 0; i < n; i++) if (bio[i] || wat[i]) m[i] = 1;
      for (const o of S.landmarks) for (const t of lmTiles(o)) if (this.inGrid(t.c, t.r)) m[this.idx(t.c, t.r)] = 1;
    }
    for (let ring = 0; ring < 2; ring++) {
      const m2 = m.slice();
      for (let i = 0; i < n; i++) if (m[i]) { const c = i % cols, r = Math.floor(i / cols); for (const q of G.neighbors(c, r)) if (this.inGrid(q.c, q.r)) m2[this.idx(q.c, q.r)] = 1; }
      m = m2;
    }
    this.mapped = m;
    this.ver++;
    this.dirty = false;
  },
  biomesAt(t) { this.ensure(); if (!t || !this.inGrid(t.c, t.r)) return []; return this.bio[this.idx(t.c, t.r)] || []; },
  waterAt(t) { this.ensure(); if (!t || !this.inGrid(t.c, t.r)) return []; return this.wat[this.idx(t.c, t.r)] || []; },
  biomeNames(t) { if (!t) return '—'; const ids = this.biomesAt(t); if (!ids.length) return 'Unknown'; return ids.map(id => (S.biomes.find(b => b.id === id) || {}).name || id).join(' + '); },
  zoneName(key) { if (S.zoneNames[key]) return S.zoneNames[key]; return key.split('+').map(id => (S.biomes.find(b => b.id === id) || {}).name || id).join(' / '); }
};
/* Tiles a landmark covers (whole tiles only). */
function lmTiles(o) {
  if (!o.t) return [];
  if (o.place === 'radius') return G.radius(o.t, Math.max(0, o.rad | 0)).filter(t => t.c >= 0 && t.r >= 0 && t.c < S.cols && t.r < S.rows);
  if (o.place === 'area' && o.pts && o.pts.length >= 3) return polyTiles(o.pts);
  return [{ c: o.t.c, r: o.t.r }];
}
function polyTiles(pts) {
  const bb = G.bbox(pts), out = [];
  const r0 = Math.max(0, Math.floor(bb.y0 / G.RS) - 1), r1 = Math.min(S.rows - 1, Math.ceil(bb.y1 / G.RS) + 1);
  const c0 = Math.max(0, Math.floor(bb.x0 / G.TW) - 1), c1 = Math.min(S.cols - 1, Math.ceil(bb.x1 / G.TW) + 1);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (G.pip(G.center(c, r), pts)) out.push({ c, r });
  return out;
}
const gx = t => t ? { x: t.c - S.origin.c, y: t.r - S.origin.r } : { x: '', y: '' };
const gxs = t => { if (!t) return '—'; const g = gx(t); return g.x + ',' + g.y; };
