'use strict';
/* Hex geometry. Pointy-top hexes, odd grid rows shifted right by half a tile
   (matches Godot TileSet: Hexagon / Stacked / Horizontal when 0,0 is on an even row). */
const G = (() => {
  const R = 10, S3 = Math.sqrt(3), TW = S3 * R, HW = TW / 2, RS = 1.5 * R;
  const CORNER_OFF = [[0, -R], [HW, -R / 2], [HW, R / 2], [0, R], [-HW, R / 2], [-HW, -R / 2]];

  const center = (c, r) => ({ x: HW + TW * c + ((r & 1) ? HW : 0), y: R + RS * r });
  const corners = (c, r) => { const p = center(c, r); return CORNER_OFF.map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy })); };
  const mids = (c, r) => { const k = corners(c, r); return k.map((a, i) => { const b = k[(i + 1) % 6]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }); };

  function cubeRound(q, r) {
    const s = -q - r; let rq = Math.round(q), rr = Math.round(r); const rs = Math.round(s);
    const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
    if (dq > dr && dq > ds) rq = -rr - rs; else if (dr > ds) rr = -rq - rs;
    return { q: rq, r: rr };
  }
  const offToAx = (c, r) => ({ q: c - ((r - (r & 1)) / 2), r });
  const axToOff = (q, r) => ({ c: q + ((r - (r & 1)) / 2), r });
  function tileAt(x, y) {
    const xp = x - HW, yp = y - R;
    const q = (S3 / 3 * xp - yp / 3) / R, r = (2 / 3 * yp) / R;
    const k = cubeRound(q, r); return axToOff(k.q, k.r);
  }
  function dist(a, b) {
    const A = offToAx(a.c, a.r), B = offToAx(b.c, b.r); const dq = A.q - B.q, dr = A.r - B.r;
    return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
  }
  const AX_DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  function neighbors(c, r) { const a = offToAx(c, r); return AX_DIRS.map(([dq, dr]) => axToOff(a.q + dq, a.r + dr)); }
  function radius(t, n) {
    const out = [];
    for (let r = t.r - n; r <= t.r + n; r++) for (let c = t.c - n - 1; c <= t.c + n + 1; c++) if (dist(t, { c, r }) <= n) out.push({ c, r });
    return out;
  }

  function pip(p, poly) {
    let ins = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if (((a.y > p.y) !== (b.y > p.y)) && (p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x)) ins = !ins;
    }
    return ins;
  }
  function area(poly) { let s = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += (poly[j].x * poly[i].y - poly[i].x * poly[j].y); return s / 2; }
  function centroid(poly) {
    const A = area(poly);
    if (Math.abs(A) < 1e-6) { let x = 0, y = 0; poly.forEach(p => { x += p.x; y += p.y; }); return { x: x / poly.length, y: y / poly.length }; }
    let cx = 0, cy = 0;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const f = poly[j].x * poly[i].y - poly[i].x * poly[j].y; cx += (poly[j].x + poly[i].x) * f; cy += (poly[j].y + poly[i].y) * f; }
    return { x: cx / (6 * A), y: cy / (6 * A) };
  }
  function bbox(pts) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.y < y0) y0 = p.y; if (p.x > x1) x1 = p.x; if (p.y > y1) y1 = p.y; }
    return { x0, y0, x1, y1 };
  }
  function segInt(p1, p2, p3, p4) {
    const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
    if (Math.abs(d) < 1e-9) return null;
    const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
    const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
    if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
    return { x: p1.x + t * (p2.x - p1.x), y: p1.y + t * (p2.y - p1.y), t, u };
  }
  function distSeg(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    let t = L ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
    const x = a.x + t * dx, y = a.y + t * dy; return { d: Math.hypot(p.x - x, p.y - y), t, x, y };
  }
  function dedupe(poly) { return poly.filter((p, i) => { const q = poly[(i + poly.length - 1) % poly.length]; return Math.hypot(p.x - q.x, p.y - q.y) > 1e-6; }); }
  /* Split a polygon with a straight cut from a to b. Returns two polygons or null. */
  function split(poly, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
    const A2 = { x: a.x - dx / L * 2, y: a.y - dy / L * 2 }, B2 = { x: b.x + dx / L * 2, y: b.y + dy / L * 2 };
    let hits = [];
    for (let i = 0; i < poly.length; i++) { const h = segInt(A2, B2, poly[i], poly[(i + 1) % poly.length]); if (h) hits.push({ i, x: h.x, y: h.y, t: h.t }); }
    hits = hits.filter((h, k) => !hits.slice(0, k).some(o => Math.hypot(o.x - h.x, o.y - h.y) < 1e-4));
    if (hits.length !== 2) return null;
    hits.sort((p, q) => p.i - q.i || p.t - q.t);
    const [h1, h2] = hits;
    const P1 = [{ x: h1.x, y: h1.y }]; for (let k = h1.i + 1; k <= h2.i; k++) P1.push({ ...poly[k] }); P1.push({ x: h2.x, y: h2.y });
    const P2 = [{ x: h2.x, y: h2.y }]; for (let k = h2.i + 1; k < poly.length; k++) P2.push({ ...poly[k] }); for (let k = 0; k <= h1.i; k++) P2.push({ ...poly[k] }); P2.push({ x: h1.x, y: h1.y });
    const a1 = dedupe(P1), a2 = dedupe(P2);
    if (a1.length < 3 || a2.length < 3) return null;
    return [a1, a2];
  }
  /* Nearest snap point (corner / edge midpoint / center) of the tile under (x,y). */
  function snap(x, y, opt) {
    const t = tileAt(x, y); const c = [];
    if (opt.corner) corners(t.c, t.r).forEach(p => c.push({ ...p, kind: 'Corner' }));
    if (opt.mid) mids(t.c, t.r).forEach(p => c.push({ ...p, kind: 'Edge midpoint' }));
    if (opt.center) c.push({ ...center(t.c, t.r), kind: 'Center' });
    if (!c.length) return { x, y, kind: 'Free', tile: t };
    let best = c[0], bd = Infinity;
    for (const p of c) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = p; } }
    return { x: best.x, y: best.y, kind: best.kind, tile: t };
  }
  /* River banks from centerline + per-node half widths. */
  function normals(cl) {
    return cl.map((p, i) => {
      const a = cl[Math.max(i - 1, 0)], b = cl[Math.min(i + 1, cl.length - 1)];
      const dx = b.x - a.x, dy = b.y - a.y, n = Math.hypot(dx, dy) || 1; return { x: -dy / n, y: dx / n };
    });
  }
  function riverBanks(rv) {
    const N = normals(rv.cl);
    const L = rv.cl.map((p, i) => ({ x: p.x + N[i].x * rv.lw[i], y: p.y + N[i].y * rv.lw[i] }));
    const Rb = rv.cl.map((p, i) => ({ x: p.x - N[i].x * rv.rw[i], y: p.y - N[i].y * rv.rw[i] }));
    return { L, R: Rb, N, poly: L.concat(Rb.slice().reverse()) };
  }
  function polyLen(cl) { let s = 0; for (let i = 1; i < cl.length; i++) s += Math.hypot(cl[i].x - cl[i - 1].x, cl[i].y - cl[i - 1].y); return s; }
  function pointAt(cl, s) {
    const T = polyLen(cl) * s; let acc = 0;
    for (let i = 1; i < cl.length; i++) {
      const d = Math.hypot(cl[i].x - cl[i - 1].x, cl[i].y - cl[i - 1].y);
      if (acc + d >= T || i === cl.length - 1) { const u = d ? Math.min(1, (T - acc) / d) : 0; return { x: cl[i - 1].x + (cl[i].x - cl[i - 1].x) * u, y: cl[i - 1].y + (cl[i].y - cl[i - 1].y) * u, ang: Math.atan2(cl[i].y - cl[i - 1].y, cl[i].x - cl[i - 1].x) }; }
      acc += d;
    }
    return { x: cl[0].x, y: cl[0].y, ang: 0 };
  }
  function project(cl, p) {
    const T = polyLen(cl) || 1; let acc = 0, best = { d: Infinity, s: 0 };
    for (let i = 1; i < cl.length; i++) {
      const r = distSeg(p, cl[i - 1], cl[i]); const d = Math.hypot(cl[i].x - cl[i - 1].x, cl[i].y - cl[i - 1].y);
      if (r.d < best.d) best = { d: r.d, s: (acc + r.t * d) / T, x: r.x, y: r.y };
      acc += d;
    }
    return best;
  }
  return { R, S3, TW, HW, RS, center, corners, mids, tileAt, dist, neighbors, radius, pip, area, centroid, bbox, segInt, distSeg, split, snap, normals, riverBanks, polyLen, pointAt, project };
})();
