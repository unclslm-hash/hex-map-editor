'use strict';
/* View state, pointer + keyboard handling, drawing tools and handle editing. */
const V = {
  cam: { x: 0, y: 0, z: 1 }, tool: 'select', sel: null, hover: null, hoverLm: null, draft: null, cursor: null,
  snapOpt: { corner: true, mid: true, center: true }, lmCat: 'tower', lmPlace: 'point', lmRad: 2, depthStep: 2, season: 'all',
  riverW: 6, bothBanks: false, ptMode: 'move', ghost: null, hoverFlag: null, cond: null, drag: null, space: false, mouse: { x: 0, y: 0 }, world: { x: 0, y: 0 }, target: null, hotHandle: null, pointers: new Map()
};
const TOOL_INFO = {
  select: { label: 'Select', key: 'V' }, biome: { label: 'Biome', key: 'B' }, boundary: { label: 'Bounds', key: 'M' },
  lake: { label: 'Lake', key: 'L' }, pond: { label: 'Pond', key: 'P' }, river: { label: 'River', key: 'R' },
  split: { label: 'Split', key: 'X' }, depth: { label: 'Depth', key: 'D' }, flow: { label: 'Flow', key: 'F' },
  landmark: { label: 'Landmark', key: 'K' }
};
const T = (() => {
  let cv;
  const toWorld = (sx, sy) => ({ x: V.cam.x + sx / V.cam.z, y: V.cam.y + sy / V.cam.z });
  const toScreen = p => ({ x: (p.x - V.cam.x) * V.cam.z, y: (p.y - V.cam.y) * V.cam.z });
  const snapW = (w, ev) => (ev && ev.altKey) ? { x: w.x, y: w.y, kind: 'Free', tile: G.tileAt(w.x, w.y) } : G.snap(w.x, w.y, V.snapOpt);
  const isDrawTool = t => ['biome', 'boundary', 'lake', 'pond', 'river', 'split', 'range', 'lmarea'].includes(t) || (t === 'landmark' && V.lmPlace === 'area');

  function selObj() {
    const s = V.sel; if (!s) return null;
    if (s.type === 'boundary') return S.boundary ? { pts: S.boundary } : null;
    if (s.type === 'biome') return S.biomes.find(o => o.id === s.id) || null;
    if (s.type === 'water' || s.type === 'speed') return S.water.find(o => o.id === s.id) || null;
    if (s.type === 'landmark') return S.landmarks.find(o => o.id === s.id) || null;
    if (s.type === 'depth') return S.depthPts.find(o => o.id === s.id) || null;
    return null;
  }
  function validateSel() { if (V.sel && !selObj()) V.sel = null; }
  function select(sel) { V.sel = sel; UI.refresh(); requestDraw(); }

  /* polygons the selected thing exposes as editable vertex lists */
  function editPolys() {
    const s = V.sel, o = selObj(); if (!o) return [];
    if (s.type === 'boundary') return [{ key: 'b', pts: S.boundary, min: 3 }];
    if (s.type === 'biome') return [{ key: 'p', pts: o.pts, min: 3 }];
    if (s.type === 'water' && !o.cl) return [{ key: 'p', pts: o.pts, min: 3 }];
    if (s.type === 'landmark') {
      const out = [];
      if (o.place === 'area' && o.pts) out.push({ key: 'p', pts: o.pts, min: 3 });
      if (o.cat === 'animal' && V.season !== 'all' && o.seasons[V.season].pts) out.push({ key: 's', pts: o.seasons[V.season].pts, min: 3 });
      return out;
    }
    return [];
  }
  function handles() {
    if (V.tool !== 'select') return [];
    const out = [], o = selObj(); if (!o) return out;
    for (const ep of editPolys()) {
      ep.pts.forEach((p, i) => { out.push({ key: ep.key + 'v' + i, kind: 'v', x: p.x, y: p.y, poly: ep, i }); });
      ep.pts.forEach((p, i) => { const q = ep.pts[(i + 1) % ep.pts.length]; out.push({ key: ep.key + 'a' + i, kind: 'add', x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, poly: ep, i }); });
    }
    if (V.sel.type === 'water' && o.cl) {
      const b = G.riverBanks(o);
      o.cl.forEach((p, i) => {
        out.push({ key: 'l' + i, kind: 'bank', x: b.L[i].x, y: b.L[i].y, from: p, i, side: 'l' });
        out.push({ key: 'r' + i, kind: 'bank', x: b.R[i].x, y: b.R[i].y, from: p, i, side: 'r' });
        out.push({ key: 'n' + i, kind: 'node', x: p.x, y: p.y, i });
        if (i < o.cl.length - 1) { const q = o.cl[i + 1]; out.push({ key: 'na' + i, kind: 'add', river: true, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, i }); }
      });
    }
    if (V.ptMode === 'delete') return out.filter(h => h.kind === 'v' || h.kind === 'node');
    return out;
  }
  /* add / delete points on the selected outline or river center line */
  function deletePoint(h) {
    const o = selObj(); if (!o) return;
    if (h.kind === 'v') { if (h.poly.pts.length > h.poly.min) H.commit(() => { h.poly.pts.splice(h.i, 1); }); else UI.toast('A shape needs at least ' + h.poly.min + ' points.'); }
    else if (o.cl) { if (o.cl.length > 2) H.commit(() => { o.cl.splice(h.i, 1); o.lw.splice(h.i, 1); o.rw.splice(h.i, 1); }); else UI.toast('A river needs at least 2 points.'); }
    V.hotHandle = null; requestDraw();
  }
  function insertRiverNode(o, i, p) {
    o.cl.splice(i + 1, 0, { x: p.x, y: p.y });
    o.lw.splice(i + 1, 0, Math.round((o.lw[i] + o.lw[i + 1]) * 5) / 10);
    o.rw.splice(i + 1, 0, Math.round((o.rw[i] + o.rw[i + 1]) * 5) / 10);
  }
  function nearestEdge(sx, sy) {
    const w = toWorld(sx, sy), lim = 14 / V.cam.z; let best = null;
    for (const ep of editPolys()) for (let i = 0; i < ep.pts.length; i++) {
      const r = G.distSeg(w, ep.pts[i], ep.pts[(i + 1) % ep.pts.length]); if (r.d < lim && (!best || r.d < best.d)) best = { d: r.d, poly: ep, i };
    }
    const o = selObj();
    if (o && V.sel.type === 'water' && o.cl) for (let i = 0; i < o.cl.length - 1; i++) {
      const r = G.distSeg(w, o.cl[i], o.cl[i + 1]); const wd = Math.max(o.lw[i], o.rw[i], o.lw[i + 1], o.rw[i + 1]);
      if (r.d < Math.max(lim, wd) && (!best || r.d < best.d)) best = { d: r.d, river: o, i };
    }
    return best;
  }
  function handleAt(sx, sy) {
    const hs = handles(); let best = null, bd = 10;
    for (const h of hs) { const p = toScreen(h); const d = Math.hypot(p.x - sx, p.y - sy); if (d < bd || (d <= bd + 0.01 && best && best.kind === 'add' && h.kind !== 'add')) { bd = d; best = h; } }
    return best;
  }
  function hitTest(sx, sy) {
    const w = toWorld(sx, sy), z = V.cam.z;
    const fh = Rnd.flagHits; for (let i = fh.length - 1; i >= 0; i--) if (Math.hypot(fh[i].x - sx, fh[i].y - sy) <= fh[i].r) return { type: 'flag', ids: fh[i].ids };
    const ih = Rnd.iconHits; for (let i = ih.length - 1; i >= 0; i--) if (Math.hypot(ih[i].x - sx, ih[i].y - sy) <= ih[i].r) return { type: 'landmark', id: ih[i].id };
    if (LAY.water) {
      for (const wv of S.water) if (wv.cl && wv.speeds) for (let k = 0; k < wv.speeds.length; k++) {
        if (!(V.tool === 'flow' || (V.sel && V.sel.id === wv.id))) break;
        const p = toScreen(G.pointAt(wv.cl, wv.speeds[k].s)); if (Math.hypot(p.x - sx, p.y - sy) < 9) return { type: 'speed', id: wv.id, k };
      }
      if (z >= 1.2 || V.tool === 'depth') for (let i = S.depthPts.length - 1; i >= 0; i--) { const p = toScreen(S.depthPts[i]); if (Math.hypot(p.x - sx, p.y - sy) < 9) return { type: 'depth', id: S.depthPts[i].id }; }
      for (let i = S.water.length - 1; i >= 0; i--) { const poly = Rnd.waterPoly(S.water[i]); if (poly && G.pip(w, poly)) return { type: 'water', id: S.water[i].id }; }
    }
    if (S.boundary && S.boundary.length >= 3) {
      for (let i = 0; i < S.boundary.length; i++) { const r = G.distSeg(w, S.boundary[i], S.boundary[(i + 1) % S.boundary.length]); if (r.d * z < 6) return { type: 'boundary' }; }
    }
    if (LAY.biomes) {
      let best = null, ba = Infinity;
      for (const b of S.biomes) if (b.pts && b.pts.length >= 3 && G.pip(w, b.pts)) { const a = Math.abs(G.area(b.pts)); if (a < ba) { ba = a; best = b; } }
      if (best) return { type: 'biome', id: best.id };
    }
    return null;
  }

  /* ---- drafts (polygon / polyline drawing) ---- */
  function draftColor() {
    const t = V.tool;
    if (t === 'biome') return BIOME_COLORS[S.biomes.length % BIOME_COLORS.length];
    if (t === 'boundary') return '#5EE6F0';
    if (t === 'range') return SEASON_COL[V.target.season];
    if (t === 'landmark' || t === 'lmarea') return CAT_COL[V.tool === 'landmark' ? V.lmCat : 'tower'];
    if (t === 'split') return '#F2C14E';
    return '#6FC3FF';
  }
  function startDraft() { V.draft = { kind: V.tool === 'river' ? 'river' : V.tool === 'split' ? 'split' : 'poly', pts: [] }; }
  function addDraftPoint(p) {
    if (!V.draft) startDraft();
    const d = V.draft;
    if (d.kind === 'poly' && d.pts.length >= 3) { const f = d.pts[0]; if (Math.hypot(f.x - p.x, f.y - p.y) < 0.5) return finishDraft(); }
    if (d.kind === 'river' && d.pts.length >= 2) { const l = d.pts[d.pts.length - 1]; if (Math.hypot(l.x - p.x, l.y - p.y) < 0.5) return finishDraft(); }
    d.pts.push({ x: p.x, y: p.y });
    if (d.kind === 'split' && d.pts.length === 2) return finishDraft();
    UI.refresh(); requestDraw();
  }
  function cancelDraft() { V.draft = null; UI.refresh(); requestDraw(); }
  function finishDraft() {
    const d = V.draft; if (!d) return;
    const pts = d.pts.map(p => ({ x: p.x, y: p.y }));
    const tool = V.tool;
    if (d.kind === 'poly' && pts.length < 3) return UI.toast('A shape needs at least 3 points.');
    if (d.kind === 'river' && pts.length < 2) return UI.toast('A river needs at least 2 points.');
    V.draft = null;
    if (tool === 'split') return doSplit(pts[0], pts[1]);
    H.commit(() => {
      if (tool === 'biome') { const b = { id: newId('bi'), name: 'Biome ' + (S.biomes.length + 1), color: BIOME_COLORS[S.biomes.length % BIOME_COLORS.length], pts, notes: '' }; S.biomes.push(b); V.sel = { type: 'biome', id: b.id }; }
      else if (tool === 'boundary') { S.boundary = pts; V.sel = { type: 'boundary' }; }
      else if (tool === 'lake' || tool === 'pond') { const n = S.water.filter(w => w.kind === tool).length + 1; const w = { id: newId('wb'), name: (tool === 'lake' ? 'Lake ' : 'Pond ') + n, kind: tool, body: '', pts, defStep: 1, notes: '' }; S.water.push(w); V.sel = { type: 'water', id: w.id }; }
      else if (tool === 'river') { const n = S.water.filter(w => w.kind === 'river').length + 1; const w = { id: newId('wb'), name: 'River ' + n, kind: 'river', body: '', cl: pts, lw: pts.map(() => V.riverW), rw: pts.map(() => V.riverW), speeds: [{ s: 0, v: 1 }], defStep: 1, notes: '' }; S.water.push(w); V.sel = { type: 'water', id: w.id }; }
      else if (tool === 'landmark') { const ce = G.centroid(pts); const t = G.tileAt(ce.x, ce.y); const o = newLandmark(V.lmCat, t); o.place = 'area'; o.pts = pts; S.landmarks.push(o); V.sel = { type: 'landmark', id: o.id }; }
      else if (tool === 'lmarea') { const o = S.landmarks.find(l => l.id === V.target.id); if (o) { o.place = 'area'; o.pts = pts; const ce = G.centroid(pts); o.t = G.tileAt(ce.x, ce.y); V.sel = { type: 'landmark', id: o.id }; } }
      else if (tool === 'range') { const o = S.landmarks.find(l => l.id === V.target.id); if (o) { o.seasons[V.target.season].pts = pts; V.season = V.target.season; V.sel = { type: 'landmark', id: o.id }; } }
    });
    if (['range', 'lmarea', 'boundary'].includes(tool)) setTool('select');
    UI.refresh(); requestDraw();
  }
  function doSplit(a, b) {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const cands = S.water.filter(w => !w.cl).sort((p, q) => (G.pip(mid, q.pts) ? 1 : 0) - (G.pip(mid, p.pts) ? 1 : 0));
    for (const w of cands) {
      const parts = G.split(w.pts, a, b); if (!parts) continue;
      H.commit(() => {
        const body = w.body || w.name;
        w.body = body; w.pts = parts[0];
        const nw = { id: newId('wb'), name: w.name + ' (part)', kind: w.kind, body, pts: parts[1], defStep: w.defStep, notes: '' };
        S.water.splice(S.water.indexOf(w) + 1, 0, nw);
        for (const d of S.depthPts) if (d.wid === w.id && G.pip(d, parts[1])) d.wid = nw.id;
        V.sel = { type: 'water', id: nw.id };
      });
      UI.toast('Split into 2 parts of “' + w.body + '”. Set each part’s type in the panel.');
      UI.refresh(); requestDraw(); return;
    }
    UI.toast('Draw the cut across a lake or pond, from outside its edge to outside the other edge.');
    UI.refresh(); requestDraw();
  }
  function splitRiverAt(w, p) {
    const pr = G.project(w.cl, p); if (pr.d * V.cam.z > 24) return false;
    const len = G.polyLen(w.cl); let acc = 0, k = 1;
    for (; k < w.cl.length; k++) { const d = Math.hypot(w.cl[k].x - w.cl[k - 1].x, w.cl[k].y - w.cl[k - 1].y); if ((acc + d) / len >= pr.s) break; acc += d; }
    const cut = { x: pr.x, y: pr.y };
    H.commit(() => {
      const wA = w.lw.slice(0, k).concat([w.lw[Math.min(k, w.lw.length - 1)]]), wB = [w.lw[Math.min(k, w.lw.length - 1)]].concat(w.lw.slice(k));
      const rA = w.rw.slice(0, k).concat([w.rw[Math.min(k, w.rw.length - 1)]]), rB = [w.rw[Math.min(k, w.rw.length - 1)]].concat(w.rw.slice(k));
      const clA = w.cl.slice(0, k).concat([cut]), clB = [cut].concat(w.cl.slice(k));
      if (clA.length < 2 || clB.length < 2) return;
      const body = w.body || w.name;
      const spA = [], spB = [];
      for (const sp of w.speeds || []) { if (sp.s <= pr.s) spA.push({ s: sp.s / (pr.s || 1), v: sp.v }); else spB.push({ s: (sp.s - pr.s) / ((1 - pr.s) || 1), v: sp.v }); }
      const vCut = Rnd.speedAt(w, pr.s); spA.push({ s: 1, v: vCut }); spB.unshift({ s: 0, v: vCut });
      Object.assign(w, { cl: clA, lw: wA, rw: rA, body, speeds: spA });
      const nw = { id: newId('wb'), name: w.name + ' (lower)', kind: w.kind, body, cl: clB, lw: wB, rw: rB, speeds: spB, defStep: w.defStep, notes: '' };
      S.water.splice(S.water.indexOf(w) + 1, 0, nw);
      V.sel = { type: 'water', id: nw.id };
    });
    UI.toast('River split in two. Each part can now be a river, lake or pond.');
    UI.refresh(); requestDraw(); return true;
  }

  /* put a landmark that exists only in the list onto the map */
  function placeLandmark(o) {
    if (o.place === 'area') { V.target = { id: o.id }; setTool('lmarea'); UI.toast('Outline the area for “' + o.name + '”. Close it on the first point or press Enter.'); return; }
    if (V.tool !== 'select') setTool('select');
    V.sel = { type: 'landmark', id: o.id };
    const pick = t => {
      if (!D.inGrid(t.c, t.r)) { UI.toast('That is outside the grid. Click a tile on the map.'); V.pick = pick; return; }
      H.commit(() => { o.t = { c: t.c, r: t.r }; }); V.sel = { type: 'landmark', id: o.id }; UI.toast('Placed “' + o.name + '” at ' + gxs(o.t) + '.'); UI.refresh();
    };
    V.pick = pick; UI.toast('Click a tile to place “' + o.name + '”. Esc cancels.'); UI.refresh(); requestDraw();
  }
  function setTool(t) {
    if (V.draft && t !== V.tool) V.draft = null;
    V.tool = t; if (t !== 'range' && t !== 'lmarea') V.target = null;
    UI.refresh(); UI.tools(); requestDraw();
  }

  /* ---- pointer ---- */
  function onDown(ev) {
    cv.setPointerCapture(ev.pointerId);
    V.pointers.set(ev.pointerId, { x: ev.offsetX, y: ev.offsetY });
    const sx = ev.offsetX, sy = ev.offsetY, w = toWorld(sx, sy);
    if (V.pointers.size === 2) { const [a, b] = [...V.pointers.values()]; V.drag = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), z0: V.cam.z, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, w0: toWorld((a.x + b.x) / 2, (a.y + b.y) / 2) }; return; }
    if (ev.button === 1 || ev.button === 2 || V.space) { V.drag = { kind: 'pan', sx, sy, cx: V.cam.x, cy: V.cam.y, moved: true }; return; }
    if (V.pick) { const t = G.tileAt(w.x, w.y); const f = V.pick; V.pick = null; f(t); requestDraw(); return; }
    const tool = V.tool;
    if (tool === 'select') {
      const h = handleAt(sx, sy);
      if (h && (V.ptMode === 'delete' || ev.altKey || ev.ctrlKey) && (h.kind === 'v' || h.kind === 'node')) { deletePoint(h); return; }
      if (V.ptMode === 'add' && !(h && h.kind !== 'add')) {
        const e = nearestEdge(sx, sy);
        if (e) {
          const p = snapW(w, ev); H.begin();
          if (e.river) { insertRiverNode(e.river, e.i, p); V.drag = { kind: 'handle', h: { kind: 'node', i: e.i + 1, key: 'n' + (e.i + 1) } }; }
          else { e.poly.pts.splice(e.i + 1, 0, { x: p.x, y: p.y }); V.drag = { kind: 'handle', h: { kind: 'v', poly: e.poly, i: e.i + 1, key: e.poly.key + 'v' + (e.i + 1) } }; }
          V.hotHandle = V.drag.h; V.ghost = null; return;
        }
      }
      if (h) {
        H.begin();
        if (h.kind === 'add' && h.river) { const o = selObj(); insertRiverNode(o, h.i, h); V.drag = { kind: 'handle', h: { kind: 'node', i: h.i + 1, key: 'n' + (h.i + 1) } }; }
        else if (h.kind === 'add') { h.poly.pts.splice(h.i + 1, 0, { x: h.x, y: h.y }); V.drag = { kind: 'handle', h: { kind: 'v', poly: h.poly, i: h.i + 1, key: h.poly.key + 'v' + (h.i + 1) } }; }
        else V.drag = { kind: 'handle', h };
        V.hotHandle = V.drag.h; return;
      }
      const hit = hitTest(sx, sy);
      if (hit && hit.type === 'flag') { UI.openNotes(hit.ids[0]); return; }
      if (hit) {
        V.sel = hit;
        if (hit.type === 'landmark' || hit.type === 'depth' || hit.type === 'speed') { H.begin(); V.drag = { kind: 'move', hit, sx, sy, moved: false, t0: G.tileAt(w.x, w.y) }; }
        else V.drag = { kind: 'pan', sx, sy, cx: V.cam.x, cy: V.cam.y, moved: false, keep: true };
        UI.refresh(); requestDraw(); return;
      }
      V.drag = { kind: 'pan', sx, sy, cx: V.cam.x, cy: V.cam.y, moved: false, clear: true }; return;
    }
    if (tool === 'depth') {
      const hit = hitTest(sx, sy);
      if (hit && hit.type === 'depth') { V.sel = hit; H.begin(); V.drag = { kind: 'move', hit, sx, sy, moved: false }; UI.refresh(); return; }
      const sp = snapW(w, ev);
      const wv = [...S.water].reverse().find(x => { const p = Rnd.waterPoly(x); return p && G.pip(sp, p); });
      if (!wv) { UI.toast('Depth points go inside a lake, pond or river.'); return; }
      H.commit(() => { const d = { id: newId('dp'), wid: wv.id, x: sp.x, y: sp.y, step: V.depthStep, m: '' }; S.depthPts.push(d); V.sel = { type: 'depth', id: d.id }; });
      UI.refresh(); requestDraw(); return;
    }
    if (tool === 'flow') {
      const hit = hitTest(sx, sy);
      if (hit && hit.type === 'speed') { V.sel = hit; H.begin(); V.drag = { kind: 'move', hit, sx, sy, moved: false }; UI.refresh(); return; }
      let best = null;
      for (const wv of S.water) if (wv.cl) { const pr = G.project(wv.cl, w); const wd = Math.max(...wv.lw, ...wv.rw); if (pr.d < wd + 4 && (!best || pr.d < best.pr.d)) best = { wv, pr }; }
      if (!best) { UI.toast('Click on a river to add a speed point.'); return; }
      H.commit(() => { const sp = best.wv.speeds = best.wv.speeds || []; sp.push({ s: best.pr.s, v: Math.round(Rnd.speedAt(best.wv, best.pr.s) * 10) / 10 }); sp.sort((a, b) => a.s - b.s); V.sel = { type: 'speed', id: best.wv.id, k: sp.findIndex(q => q.s === best.pr.s) }; });
      UI.refresh(); requestDraw(); return;
    }
    if (tool === 'landmark' && V.lmPlace !== 'area') {
      const t = G.tileAt(w.x, w.y); if (!D.inGrid(t.c, t.r)) return;
      H.commit(() => { const o = newLandmark(V.lmCat, t); if (V.lmPlace === 'radius') { o.place = 'radius'; o.rad = V.lmRad; } S.landmarks.push(o); V.sel = { type: 'landmark', id: o.id }; });
      UI.refresh(); requestDraw(); return;
    }
    if (tool === 'split') {
      const rv = [...S.water].reverse().find(x => x.cl && G.project(x.cl, w).d * V.cam.z < 24);
      if (rv && !V.draft) { splitRiverAt(rv, snapW(w, ev)); return; }
    }
    if (isDrawTool(tool)) { V.drag = { kind: 'click', sx, sy, ev: { altKey: ev.altKey } }; return; }
  }
  function onMove(ev) {
    const sx = ev.offsetX, sy = ev.offsetY;
    if (V.pointers.has(ev.pointerId)) V.pointers.set(ev.pointerId, { x: sx, y: sy });
    V.mouse = { x: sx, y: sy }; const w = toWorld(sx, sy); V.world = w;
    const dr = V.drag;
    if (dr && dr.kind === 'pinch' && V.pointers.size === 2) {
      const [a, b] = [...V.pointers.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      V.cam.z = clampZ(dr.z0 * d / (dr.d0 || 1)); V.cam.x = dr.w0.x - mid.x / V.cam.z; V.cam.y = dr.w0.y - mid.y / V.cam.z; requestDraw(); UI.status(); return;
    }
    if (dr && dr.kind === 'pan') {
      if (Math.hypot(sx - dr.sx, sy - dr.sy) > 3) dr.moved = true;
      if (dr.moved) { V.cam.x = dr.cx - (sx - dr.sx) / V.cam.z; V.cam.y = dr.cy - (sy - dr.sy) / V.cam.z; requestDraw(); }
      return;
    }
    if (dr && dr.kind === 'handle') { dragHandle(dr.h, snapW(w, ev)); requestDraw(); return; }
    if (dr && dr.kind === 'move') {
      if (Math.hypot(sx - dr.sx, sy - dr.sy) > 3) dr.moved = true;
      if (dr.moved) { moveThing(dr, w, ev); requestDraw(); }
      return;
    }
    const t = G.tileAt(w.x, w.y); V.hover = D.inGrid(t.c, t.r) ? t : null;
    let hl = null; const ih = Rnd.iconHits; for (let i = ih.length - 1; i >= 0; i--) if (Math.hypot(ih[i].x - sx, ih[i].y - sy) <= ih[i].r) { hl = ih[i].id; break; }
    V.hoverLm = hl;
    let hf = null; const fh = Rnd.flagHits; for (let i = fh.length - 1; i >= 0; i--) if (Math.hypot(fh[i].x - sx, fh[i].y - sy) <= fh[i].r) { hf = fh[i].ids; break; }
    V.hoverFlag = hf ? hf[0] : null; V.hoverFlagIds = hf;
    V.cursor = isDrawTool(V.tool) || V.tool === 'depth' ? snapW(w, ev) : null;
    V.hotHandle = V.tool === 'select' ? handleAt(sx, sy) : null;
    V.ghost = null;
    if (V.tool === 'select' && V.ptMode === 'add' && !(V.hotHandle && V.hotHandle.kind !== 'add')) { const e = nearestEdge(sx, sy); if (e) { const p = snapW(w, ev); V.ghost = { x: p.x, y: p.y }; } }
    cv.style.cursor = V.space ? 'grab' : V.pick ? 'crosshair' : V.ghost ? 'copy' : hf || hl || V.hotHandle ? 'pointer' : isDrawTool(V.tool) || ['depth', 'flow', 'landmark'].includes(V.tool) ? 'crosshair' : 'default';
    UI.tip(); requestDraw();
  }
  function onUp(ev) {
    V.pointers.delete(ev.pointerId);
    const dr = V.drag; V.drag = null; V.hotHandle = null;
    if (!dr) return;
    if (dr.kind === 'pinch') return;
    if (dr.kind === 'pan') { if (!dr.moved && dr.clear) { V.sel = null; UI.refresh(); } requestDraw(); UI.status(); return; }
    if (dr.kind === 'handle' || dr.kind === 'move') { H.end(); UI.refresh(); requestDraw(); return; }
    if (dr.kind === 'click') { const w = toWorld(ev.offsetX, ev.offsetY); addDraftPoint(snapW(w, dr.ev)); }
  }
  function onDbl(ev) {
    if (V.draft && V.draft.kind === 'river') { V.draft.pts.pop(); finishDraft(); }
    else if (V.draft && V.draft.kind === 'poly') { V.draft.pts.pop(); finishDraft(); }
  }
  function dragHandle(h, p) {
    const o = selObj(); if (!o) return;
    if (h.kind === 'v') { h.poly.pts[h.i].x = p.x; h.poly.pts[h.i].y = p.y; if (V.sel.type === 'landmark' && h.poly.key === 'p') { const ce = G.centroid(o.pts); o.t = G.tileAt(ce.x, ce.y); } return; }
    if (h.kind === 'node') { o.cl[h.i] = { x: p.x, y: p.y }; return; }
    if (h.kind === 'bank') {
      const N = G.normals(o.cl)[h.i], c = o.cl[h.i];
      const d = (p.x - c.x) * N.x + (p.y - c.y) * N.y;
      const v = Math.max(0.8, Math.round((h.side === 'l' ? d : -d) * 10) / 10);
      if (h.side === 'l') o.lw[h.i] = v; else o.rw[h.i] = v;
      if (V.bothBanks) { o.lw[h.i] = v; o.rw[h.i] = v; }
    }
  }
  function moveThing(dr, w, ev) {
    const h = dr.hit;
    if (h.type === 'landmark') {
      const o = S.landmarks.find(l => l.id === h.id); if (!o) return;
      const t = G.tileAt(w.x, w.y); if (!D.inGrid(t.c, t.r)) return;
      if (o.place === 'area' && o.pts && o.t) { const a = G.center(o.t.c, o.t.r), b = G.center(t.c, t.r); const dx = b.x - a.x, dy = b.y - a.y; if (dx || dy) o.pts.forEach(p => { p.x += dx; p.y += dy; }); }
      o.t = { c: t.c, r: t.r };
    } else if (h.type === 'depth') {
      const d = S.depthPts.find(x => x.id === h.id); if (!d) return; const p = snapW(w, ev); d.x = p.x; d.y = p.y;
    } else if (h.type === 'speed') {
      const wv = S.water.find(x => x.id === h.id); if (!wv) return; const pr = G.project(wv.cl, w); wv.speeds[h.k].s = Math.max(0, Math.min(1, pr.s));
    }
  }
  function clampZ(z) { return Math.max(0.08, Math.min(14, z)); }
  function zoomAt(sx, sy, f) { const w = toWorld(sx, sy); V.cam.z = clampZ(V.cam.z * f); V.cam.x = w.x - sx / V.cam.z; V.cam.y = w.y - sy / V.cam.z; requestDraw(); UI.status(); }
  function onWheel(ev) { ev.preventDefault(); const f = Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015)); zoomAt(ev.offsetX, ev.offsetY, f); }
  function fit() {
    const r = cv.getBoundingClientRect(); const mapW = G.TW * S.cols + G.HW, mapH = G.RS * S.rows + G.R / 2;
    const bb = S.boundary && S.boundary.length >= 3 ? G.bbox(S.boundary) : { x0: 0, y0: 0, x1: mapW, y1: mapH };
    const z = clampZ(Math.min((r.width - 40) / (bb.x1 - bb.x0), (r.height - 40) / (bb.y1 - bb.y0)));
    V.cam.z = z; V.cam.x = (bb.x0 + bb.x1) / 2 - r.width / 2 / z; V.cam.y = (bb.y0 + bb.y1) / 2 - r.height / 2 / z; requestDraw(); UI.status();
  }
  function panTo(p, zMin) {
    const r = cv.getBoundingClientRect(); if (zMin && V.cam.z < zMin) V.cam.z = zMin;
    const lst = document.getElementById('list'); const inset = lst && lst.classList.contains('open') && r.width > 700 ? lst.offsetWidth : 0;
    const tx = p.x - (inset + (r.width - inset) / 2) / V.cam.z, ty = p.y - r.height / 2 / V.cam.z; const fx = V.cam.x, fy = V.cam.y; const t0 = performance.now();
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { V.cam.x = tx; V.cam.y = ty; requestDraw(); UI.status(); return; }
    (function step(now) { const u = Math.min(1, (now - t0) / 350), e = 1 - Math.pow(1 - u, 3); V.cam.x = fx + (tx - fx) * e; V.cam.y = fy + (ty - fy) * e; requestDraw(); if (u < 1) requestAnimationFrame(step); else UI.status(); })(t0);
  }
  function deleteSel() {
    const s = V.sel; if (!s) return;
    H.commit(() => {
      if (s.type === 'biome') { S.biomes = S.biomes.filter(o => o.id !== s.id); for (const k of Object.keys(S.zoneNames)) if (k.split('+').includes(s.id)) delete S.zoneNames[k]; }
      else if (s.type === 'water') { S.water = S.water.filter(o => o.id !== s.id); S.depthPts = S.depthPts.filter(d => d.wid !== s.id); }
      else if (s.type === 'landmark') S.landmarks = S.landmarks.filter(o => o.id !== s.id);
      else if (s.type === 'depth') S.depthPts = S.depthPts.filter(o => o.id !== s.id);
      else if (s.type === 'boundary') S.boundary = null;
      else if (s.type === 'speed') { const w = S.water.find(o => o.id === s.id); if (w) w.speeds.splice(s.k, 1); }
    });
    V.sel = null; UI.refresh(); requestDraw();
  }
  function onKey(ev) {
    const tag = (ev.target && ev.target.tagName) || ''; if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || ev.target.isContentEditable) return;
    if (UI.modalOpen()) { if (ev.key === 'Escape') UI.closeModal(); return; }
    const mod = ev.ctrlKey || ev.metaKey;
    if (mod && ev.key.toLowerCase() === 'z') { ev.preventDefault(); if (ev.shiftKey) H.doRedo(); else H.doUndo(); return; }
    if (mod && ev.key.toLowerCase() === 'y') { ev.preventDefault(); H.doRedo(); return; }
    if (mod && ev.key.toLowerCase() === 's') { ev.preventDefault(); IO.saveProject(); return; }
    if (mod) return;
    if (ev.key === ' ') { V.space = true; ev.preventDefault(); return; }
    if (ev.key === 'Escape') { if (V.pick) { V.pick = null; UI.toast('Placing cancelled.'); UI.refresh(); return; } if (V.ptMode !== 'move') { V.ptMode = 'move'; V.ghost = null; UI.refresh(); requestDraw(); } else if (V.draft) cancelDraft(); else if (V.tool !== 'select') setTool('select'); else { V.sel = null; UI.refresh(); requestDraw(); } return; }
    if (ev.key === 'Enter') { if (V.draft) finishDraft(); return; }
    if (ev.key === 'Backspace' && V.draft) { V.draft.pts.pop(); if (!V.draft.pts.length) V.draft = null; requestDraw(); UI.refresh(); ev.preventDefault(); return; }
    if (ev.key === 'Delete' || ev.key === 'Backspace') { deleteSel(); ev.preventDefault(); return; }
    if (ev.key === '0') { fit(); return; }
    if (ev.key === '+' || ev.key === '=') { const r = cv.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1.25); return; }
    if (ev.key === '-') { const r = cv.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 0.8); return; }
    const k = ev.key.toUpperCase(); for (const [t, inf] of Object.entries(TOOL_INFO)) if (inf.key === k) { setTool(t); return; }
  }
  function init(canvas) {
    cv = canvas;
    cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove); cv.addEventListener('pointerup', onUp); cv.addEventListener('pointercancel', onUp);
    cv.addEventListener('pointerleave', () => { V.hover = null; V.hoverLm = null; V.cursor = null; UI.tip(); requestDraw(); });
    cv.addEventListener('dblclick', onDbl); cv.addEventListener('wheel', onWheel, { passive: false }); cv.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('keydown', onKey); window.addEventListener('keyup', e => { if (e.key === ' ') V.space = false; });
  }
  return { init, setTool, placeLandmark, select, selObj, validateSel, handles, fit, panTo, zoomAt, deleteSel, finishDraft, cancelDraft, draftColor, isDrawTool, toWorld, toScreen, get canvas() { return cv; } };
})();
