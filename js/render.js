'use strict';
/* Canvas renderer. draw() is shared by the live view and the PNG export. */
const LAY = { grid: true, coords: true, water: true, biomes: true, landmarks: true, unknown: true, tasks: true };
const Rnd = (() => {
  const P = { bg: '#050C14', map: '#0A1622', cy: '#5EE6F0', tx: '#D6EEF5', mu: '#7FA3B5', water: '#6FC3FF', unk: '#121B24', unkQ: '#3B4B59', panel: '#0A1826', gold: '#F2C14E' };
  const hatchCache = new Map();
  let iconHits = [], flagHits = [];

  function polyPath(ctx, pts) { ctx.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y); ctx.closePath(); }
  function hexPath(ctx, c, r) { fastHex(ctx, c, r); }
  function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; }
  function hatch(ctx, cols, z) {
    const key = cols.join('|');
    let cv = hatchCache.get(key);
    if (!cv) {
      cv = document.createElement('canvas'); const w = 7; cv.width = w * cols.length; cv.height = 2;
      const g = cv.getContext('2d'); cols.forEach((c, i) => { g.fillStyle = hexA(c, 0.62); g.fillRect(i * w, 0, w, 2); });
      hatchCache.set(key, cv);
    }
    const pat = ctx.createPattern(cv, 'repeat');
    pat.setTransform(new DOMMatrix().rotateSelf(45).scaleSelf(1 / z, 1 / z));
    return pat;
  }
  /* hex outline without allocating corner objects (used in hot loops) */
  function fastHex(ctx, c, r) {
    const x = G.HW + G.TW * c + ((r & 1) ? G.HW : 0), y = G.R + G.RS * r, R = G.R, HW = G.HW;
    ctx.moveTo(x, y - R); ctx.lineTo(x + HW, y - R / 2); ctx.lineTo(x + HW, y + R / 2); ctx.lineTo(x, y + R); ctx.lineTo(x - HW, y + R / 2); ctx.lineTo(x - HW, y - R / 2); ctx.closePath();
  }
  let qCache = { k: 0, cv: null };
  /* a repeating pattern with a "?" in the middle of every hex (2 rows per tile, like the grid) */
  function qPattern(ctx, s) {
    const key = Math.round(s * 100);
    if (qCache.k !== key) {
      const cw = Math.max(2, Math.round(G.TW * s)), ch = Math.max(2, Math.round(3 * G.R * s));
      const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const g = cv.getContext('2d');
      g.scale(cw / G.TW, ch / (3 * G.R)); g.fillStyle = P.unkQ; g.font = `600 ${G.R * 0.95}px Rajdhani, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('?', G.HW, G.R + 0.5); g.fillText('?', 0, 2.5 * G.R + 0.5); g.fillText('?', G.TW, 2.5 * G.R + 0.5);
      qCache = { k: key, cv };
    }
    const pat = ctx.createPattern(qCache.cv, 'repeat');
    pat.setTransform(new DOMMatrix().scaleSelf(G.TW / qCache.cv.width, 3 * G.R / qCache.cv.height));
    return pat;
  }
  const unkCache = { plain: { ver: -1, cv: null }, marked: { ver: -1, cv: null } };
  function unknownBitmap(mapW, mapH, marked) {
    const slot = unkCache[marked ? 'marked' : 'plain'];
    if (slot.ver === D.ver && slot.cv) return slot.cv;
    const k = marked ? 1.5 : 1;
    const cv = slot.cv || document.createElement('canvas');
    const w = Math.ceil(mapW * k), h = Math.ceil(mapH * k);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.scale(k, k);
    /* stamp one pre-drawn hex per unknown tile: far faster than filling one huge path */
    const sw = Math.ceil(G.TW * k) + 2, sh = Math.ceil(2 * G.R * k) + 2;
    const sp = document.createElement('canvas'); sp.width = sw; sp.height = sh; const sg = sp.getContext('2d');
    sg.translate(sw / 2 - G.HW * k, sh / 2 - G.R * k); sg.scale(k, k); sg.beginPath(); fastHex(sg, 0, 0);
    sg.fillStyle = P.unk; sg.fill(); sg.lineWidth = 0.6; sg.strokeStyle = P.unk; sg.stroke();
    if (marked) { sg.fillStyle = P.unkQ; sg.font = `600 ${G.R * 0.95}px Rajdhani, sans-serif`; sg.textAlign = 'center'; sg.textBaseline = 'middle'; sg.fillText('?', G.HW, G.R + 0.5); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    for (let r = 0; r < S.rows; r++) for (let c = 0; c < S.cols; c++) {
      const i = r * S.cols + c; if (!(D.inB[i] && !D.bio[i] && !D.wat[i])) continue;
      const x = (G.HW + G.TW * c + ((r & 1) ? G.HW : 0)) * k, y = (G.R + G.RS * r) * k;
      g.drawImage(sp, Math.round(x - sw / 2), Math.round(y - sh / 2));
    }
    slot.ver = D.ver; slot.cv = cv;
    return cv;
  }
  const gridCache = new Map();
  /* the honeycomb as a repeating pattern: one 2-row tile, drawn at the current scale */
  function gridPattern(ctx, s, alpha, px) {
    const key = s.toFixed(3) + '|' + alpha + '|' + px;
    let cv = gridCache.get(key);
    if (!cv) {
      if (gridCache.size > 24) gridCache.clear();
      const cw = Math.max(2, Math.round(G.TW * s)), ch = Math.max(2, Math.round(3 * G.R * s));
      cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
      const g = cv.getContext('2d'); g.scale(cw / G.TW, ch / (3 * G.R));
      const R = G.R, HW = G.HW, TW = G.TW;
      g.beginPath(); g.moveTo(0, R / 2); g.lineTo(HW, 0); g.lineTo(TW, R / 2); g.lineTo(TW, 1.5 * R); g.lineTo(HW, 2 * R); g.lineTo(0, 1.5 * R); g.closePath(); g.moveTo(HW, 2 * R); g.lineTo(HW, 3 * R);
      g.strokeStyle = `rgba(94,230,240,${alpha})`; g.lineWidth = px / s; g.stroke();
      gridCache.set(key, cv);
    }
    const pat = ctx.createPattern(cv, 'repeat');
    pat.setTransform(new DOMMatrix().scaleSelf(G.TW / cv.width, 3 * G.R / cv.height));
    return pat;
  }
  function glyph(ctx, cat, k) {
    ctx.save(); ctx.scale(k, k); ctx.beginPath(); ctx.lineWidth = 1.35; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    switch (cat) {
      case 'tower': ctx.moveTo(-2, 6); ctx.lineTo(0, -6); ctx.lineTo(2, 6); ctx.moveTo(-4, 6); ctx.lineTo(4, 6); ctx.moveTo(-3, -1); ctx.lineTo(3, -1); break;
      case 'sat': ctx.rotate(-Math.PI / 6); ctx.rect(-2.5, -2.5, 5, 5); ctx.rect(-8, -1.8, 4, 3.6); ctx.rect(4, -1.8, 4, 3.6); break;
      case 'civ': ctx.moveTo(-4.5, 5); ctx.lineTo(-4.5, 0); ctx.moveTo(0, 5); ctx.lineTo(0, 0); ctx.moveTo(4.5, 5); ctx.lineTo(4.5, 0); ctx.moveTo(-6, 5); ctx.lineTo(6, 5); ctx.moveTo(-6, 0); ctx.lineTo(6, 0); ctx.lineTo(0, -5); ctx.closePath(); break;
      case 'animal': ctx.moveTo(2.8, 2.5); ctx.arc(0, 2.5, 2.8, 0, Math.PI * 2); for (const [x, y] of [[-4.2, -1.5], [-1.5, -4.5], [1.5, -4.5], [4.2, -1.5]]) { ctx.moveTo(x + 1.2, y); ctx.arc(x, y, 1.2, 0, Math.PI * 2); } break;
      case 'flower': ctx.moveTo(1.6, 0); ctx.arc(0, 0, 1.6, 0, Math.PI * 2); for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + k * Math.PI * 2 / 5, x = Math.cos(a) * 4, y = Math.sin(a) * 4; ctx.moveTo(x + 2.3, y); ctx.arc(x, y, 2.3, 0, Math.PI * 2); } break;
      case 'crop': ctx.moveTo(0, -2.5); ctx.bezierCurveTo(-3, -5, -7, -3, -6.5, 1); ctx.bezierCurveTo(-6, 5, -3, 7.5, 0, 6); ctx.bezierCurveTo(3, 7.5, 6, 5, 6.5, 1); ctx.bezierCurveTo(7, -3, 3, -5, 0, -2.5); ctx.closePath(); ctx.moveTo(0, -2.5); ctx.lineTo(0.6, -6.2); ctx.moveTo(0.6, -5.2); ctx.quadraticCurveTo(3.5, -7.6, 5.2, -5.6); ctx.quadraticCurveTo(2.6, -4.2, 0.6, -5.2); break;
      case 'arch': ctx.moveTo(-5, 6); ctx.lineTo(3.2, -4.6); ctx.moveTo(-2, -6.2); ctx.quadraticCurveTo(5, -6.5, 6.5, 0.5); break;
      case 'fish': ctx.moveTo(-6, 0); ctx.quadraticCurveTo(-1, -5, 4, 0); ctx.quadraticCurveTo(-1, 5, -6, 0); ctx.closePath(); ctx.moveTo(4, 0); ctx.lineTo(7, -3); ctx.lineTo(7, 3); ctx.closePath(); break;
    }
    ctx.stroke(); ctx.restore();
  }
  function shapePath(ctx, shape, rad) {
    ctx.beginPath();
    if (shape === 'hex') { for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i - Math.PI / 2; const x = Math.cos(a) * rad * 1.08, y = Math.sin(a) * rad * 1.08; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.closePath(); }
    else ctx.arc(0, 0, rad, 0, Math.PI * 2);
  }
  /* A landmark badge in screen pixels. state: '' | 'hover' | 'sel' */
  function badge(ctx, cat, x, y, rad, shape, state) {
    const col = CAT_COL[cat];
    ctx.save(); ctx.translate(x, y);
    if (state === 'hover') {
      shapePath(ctx, shape, rad * 2.0); ctx.fillStyle = hexA(col, 0.25); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = col; shapePath(ctx, shape, rad * 2.0); ctx.stroke();
    }
    if (state === 'sel') { ctx.setLineDash([4, 3]); ctx.lineWidth = 1.6; ctx.strokeStyle = col; shapePath(ctx, shape, rad * 1.55); ctx.stroke(); ctx.setLineDash([]); }
    shapePath(ctx, shape, rad); ctx.fillStyle = P.bg; ctx.fill(); ctx.lineWidth = state ? 2 : 1.4; ctx.strokeStyle = col; ctx.stroke();
    ctx.strokeStyle = col; glyph(ctx, cat, rad / 9 * 0.85);
    ctx.restore();
  }
  function speedAt(w, s) {
    const sp = (w.speeds || []).slice().sort((a, b) => a.s - b.s);
    if (!sp.length) return 1;
    if (s <= sp[0].s) return sp[0].v;
    for (let i = 1; i < sp.length; i++) if (s <= sp[i].s) { const a = sp[i - 1], b = sp[i]; const u = (s - a.s) / ((b.s - a.s) || 1); return a.v + (b.v - a.v) * u; }
    return sp[sp.length - 1].v;
  }
  function waterPoly(w) { return w.cl ? (w.cl.length >= 2 ? G.riverBanks(w).poly : null) : (w.pts && w.pts.length >= 3 ? w.pts : null); }

  /* o: { dpr, cam:{x,y,z}, W, H, exportMode, sel, hover, hoverLm, handles, preview, snapShow } */
  function draw(ctx, o) {
    D.ensure();
    const { dpr, cam, W, H } = o, z = cam.z, ex = !!o.exportMode;
    const tw = G.TW * z;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = P.bg; ctx.fillRect(0, 0, W, H);
    ctx.setTransform(dpr * z, 0, 0, dpr * z, -cam.x * z * dpr, -cam.y * z * dpr);
    const mapW = G.TW * S.cols + G.HW, mapH = G.RS * S.rows + G.R / 2;
    ctx.fillStyle = P.map; ctx.fillRect(0, 0, mapW, mapH);
    const x0 = cam.x, y0 = cam.y, x1 = cam.x + W / z, y1 = cam.y + H / z;
    const r0 = Math.max(0, Math.floor((y0 - 2 * G.R) / G.RS)), r1 = Math.min(S.rows - 1, Math.ceil((y1 + G.R) / G.RS));
    const c0 = Math.max(0, Math.floor((x0 - G.TW) / G.TW)), c1 = Math.min(S.cols - 1, Math.ceil(x1 / G.TW));
    const L = ex ? Object.assign({}, LAY, o.layers || {}) : LAY;
    const lw = px => px / z;

    /* unknown tiles: inside the boundary, no biome, no water */
    if (L.unknown && L.biomes) {
      if (tw < 26) {
        /* zoomed out: a cached picture of every unknown tile, rebuilt only when the map changes */
        const cv = unknownBitmap(mapW, mapH, tw >= 18);
        if (cv) { ctx.imageSmoothingEnabled = true; ctx.drawImage(cv, 0, 0, mapW, mapH); }
      } else {
        ctx.beginPath();
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const i = r * S.cols + c; if (D.inB[i] && !D.bio[i] && !D.wat[i]) fastHex(ctx, c, r); }
        ctx.fillStyle = P.unk; ctx.fill();
        ctx.fillStyle = qPattern(ctx, z * dpr); ctx.fill();
      }
    }
    /* biomes */
    if (L.biomes) {
      const bs = S.biomes.filter(b => b.pts && b.pts.length >= 3);
      for (const b of bs) { ctx.beginPath(); polyPath(ctx, b.pts); ctx.fillStyle = hexA(b.color, 0.24); ctx.fill(); }
      const bbs = bs.map(b => G.bbox(b.pts));
      const ov = (a, b) => !(a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0);
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
        if (!ov(bbs[i], bbs[j])) continue;
        ctx.save(); ctx.beginPath(); polyPath(ctx, bs[i].pts); ctx.clip(); ctx.beginPath(); polyPath(ctx, bs[j].pts); ctx.clip();
        ctx.fillStyle = hatch(ctx, [bs[i].color, bs[j].color], z); ctx.fillRect(Math.max(bbs[i].x0, bbs[j].x0), Math.max(bbs[i].y0, bbs[j].y0), 1e4, 1e4);
        for (let k = j + 1; k < bs.length; k++) {
          if (!ov(bbs[k], bbs[i]) || !ov(bbs[k], bbs[j])) continue;
          ctx.save(); ctx.beginPath(); polyPath(ctx, bs[k].pts); ctx.clip();
          ctx.fillStyle = hatch(ctx, [bs[i].color, bs[j].color, bs[k].color], z); ctx.fillRect(bbs[k].x0, bbs[k].y0, bbs[k].x1 - bbs[k].x0, bbs[k].y1 - bbs[k].y0);
          ctx.restore();
        }
        ctx.restore();
      }
      for (const b of bs) {
        const isSel = o.sel && o.sel.id === b.id;
        ctx.beginPath(); polyPath(ctx, b.pts); ctx.strokeStyle = hexA(b.color, isSel ? 1 : 0.8); ctx.lineWidth = lw(isSel ? 3 : 1.4); ctx.stroke();
      }
    }
    /* water */
    if (L.water) {
      for (const w of S.water) {
        const poly = waterPoly(w); if (!poly) continue;
        const steps = D.wsteps[w.id]; const def = S.depthSteps[(w.defStep || 1) - 1] || S.depthSteps[0];
        ctx.save(); ctx.beginPath(); polyPath(ctx, poly); ctx.clip();
        ctx.fillStyle = def ? def.color : P.water; ctx.globalAlpha = 0.85; ctx.fill();
        if (steps) for (const [i, st] of steps) {
          const r = Math.floor(i / S.cols), c = i % S.cols; if (r < r0 || r > r1 || c < c0 || c > c1) continue;
          const s = S.depthSteps[st - 1]; if (!s) continue;
          ctx.beginPath(); hexPath(ctx, c, r); ctx.fillStyle = s.color; ctx.fill();
        }
        ctx.restore();
        const isSel = o.sel && o.sel.type === 'water' && o.sel.id === w.id;
        ctx.beginPath(); polyPath(ctx, poly); ctx.strokeStyle = isSel ? P.cy : P.water; ctx.lineWidth = lw(isSel ? 2.6 : 1.2); ctx.stroke();
        if (w.cl) {
          const len = G.polyLen(w.cl); let s = 0;
          ctx.strokeStyle = 'rgba(200,245,255,0.85)'; ctx.lineCap = 'round'; ctx.lineWidth = lw(1.6);
          let guard = 0;
          while (s < len && guard++ < 2000) {
            const u = s / len, v = speedAt(w, u), p = G.pointAt(w.cl, u);
            const sz = Math.min(4, Math.max(1.6, (Math.min(...w.lw, ...w.rw)) * 0.55));
            if (s > 3) {
              ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.ang); ctx.globalAlpha = Math.min(1, 0.35 + v * 0.25);
              ctx.beginPath(); ctx.moveTo(-sz, -sz); ctx.lineTo(sz * 0.3, 0); ctx.lineTo(-sz, sz); ctx.stroke(); ctx.restore();
            }
            s += Math.max(5, Math.min(60, 26 / Math.max(v, 0.15)));
          }
          if (isSel || o.tool === 'flow' || (o.sel && o.sel.type === 'speed' && o.sel.id === w.id)) (w.speeds || []).forEach((sp, k) => {
            const p = G.pointAt(w.cl, sp.s); const ss = o.sel && o.sel.type === 'speed' && o.sel.id === w.id && o.sel.k === k ? 1.4 : 1;
            ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.PI / 4); ctx.fillStyle = P.bg; ctx.strokeStyle = P.gold; ctx.lineWidth = lw(1.6);
            const q = lw(5) * ss; ctx.fillRect(-q, -q, q * 2, q * 2); ctx.strokeRect(-q, -q, q * 2, q * 2); ctx.restore();
          });
        }
      }
      /* depth points */
      const showDp = z >= 1.2 || o.tool === 'depth';
      if (showDp) for (const d of S.depthPts) {
        const isSel = o.sel && o.sel.id === d.id; const rr = lw(isSel ? 8 : 6.5);
        ctx.beginPath(); ctx.arc(d.x, d.y, rr, 0, Math.PI * 2); ctx.fillStyle = P.bg; ctx.fill(); ctx.strokeStyle = isSel ? P.gold : P.tx; ctx.lineWidth = lw(isSel ? 2 : 1.2); ctx.stroke();
        ctx.fillStyle = isSel ? P.gold : P.tx; ctx.font = `600 ${lw(isSel ? 10 : 8.5)}px "JetBrains Mono", monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(d.step), d.x, d.y + lw(0.5));
      }
    }
    /* grid */
    if (L.grid && tw >= 3) {
      const alpha = ex ? 0.22 : z < 0.5 ? 0.07 : z < 1.5 ? 0.12 : 0.2;
      if ((r1 - r0 + 1) * (c1 - c0 + 1) < 2500) {
        ctx.beginPath();
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) hexPath(ctx, c, r);
        ctx.strokeStyle = `rgba(94,230,240,${alpha})`; ctx.lineWidth = lw(ex ? 1 : 0.8); ctx.stroke();
      } else {
        ctx.fillStyle = gridPattern(ctx, z * dpr, alpha, (ex ? 1 : 0.8) * dpr);
        ctx.fillRect(0, 0, mapW, mapH);
      }
    }
    ctx.strokeStyle = 'rgba(94,230,240,0.35)'; ctx.lineWidth = lw(1); ctx.strokeRect(0, 0, mapW, mapH);
    /* zone nicknames */
    if (L.biomes && !ex && z >= 0.35) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 ${lw(11)}px Rajdhani, sans-serif`;
      for (const zn of D.zones) { if (zn.tiles.length < 12 && !S.zoneNames[zn.key]) continue; ctx.fillStyle = 'rgba(5,12,20,0.75)'; const t = D.zoneName(zn.key).toUpperCase(); const wd = ctx.measureText(t).width; ctx.fillRect(zn.cx - wd / 2 - lw(5), zn.cy - lw(8), wd + lw(10), lw(16)); ctx.fillStyle = P.tx; ctx.fillText(t, zn.cx, zn.cy + lw(0.5)); }
    }
    /* boundary */
    if (S.boundary && S.boundary.length >= 3) {
      ctx.beginPath(); ctx.rect(-5e3, -5e3, mapW + 1e4, mapH + 1e4); polyPath(ctx, S.boundary);
      ctx.fillStyle = 'rgba(1,4,8,0.62)'; ctx.fill('evenodd');
      const isSel = o.sel && o.sel.type === 'boundary';
      ctx.beginPath(); polyPath(ctx, S.boundary); ctx.strokeStyle = P.cy; ctx.lineWidth = lw(isSel ? 3 : 2); ctx.stroke();
    }
    /* biome names */
    if (L.biomes && !ex && z >= 0.3 && z < 4) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 ${lw(z < 1 ? 15 : 13)}px Rajdhani, sans-serif`;
      for (const b of S.biomes) { if (!b.pts || b.pts.length < 3) continue; const ce = G.centroid(b.pts); ctx.fillStyle = hexA(b.color, 0.95); ctx.fillText(b.name.toUpperCase(), ce.x, ce.y); }
    }
    /* landmark areas + animal ranges */
    if (L.landmarks) {
      for (const lm of S.landmarks) {
        const isSel = o.sel && o.sel.id === lm.id; const col = CAT_COL[lm.cat];
        const cs = o.cond ? lmCondition(lm, o.cond).state : 'on'; ctx.globalAlpha = cs === 'off' ? 0.15 : cs === 'static' ? 0.4 : 1;
        if (!lm.t) { /* not on the map yet: only its animal ranges can show */ }
        else if (lm.place === 'radius') {
          ctx.beginPath(); for (const t of lmTiles(lm)) hexPath(ctx, t.c, t.r);
          ctx.fillStyle = hexA(col, isSel ? 0.22 : 0.12); ctx.fill(); ctx.strokeStyle = hexA(col, isSel ? 0.8 : 0.35); ctx.lineWidth = lw(1); ctx.stroke();
        } else if (lm.place === 'area' && lm.pts && lm.pts.length >= 3) {
          ctx.beginPath(); for (const t of lmTiles(lm)) hexPath(ctx, t.c, t.r); ctx.fillStyle = hexA(col, isSel ? 0.2 : 0.1); ctx.fill();
          ctx.beginPath(); polyPath(ctx, lm.pts); ctx.setLineDash([lw(6), lw(4)]); ctx.strokeStyle = hexA(col, isSel ? 1 : 0.6); ctx.lineWidth = lw(isSel ? 2 : 1.2); ctx.stroke(); ctx.setLineDash([]);
        }
        ctx.globalAlpha = 1;
        const condSeason = o.cond && o.cond.season !== 'any' ? o.cond.season : null;
        if (lm.cat === 'animal' && !ex && (isSel || condSeason)) {
          for (const s of SEASONS) {
            const rg = lm.seasons[s]; if (!rg || !rg.pts || rg.pts.length < 3) continue;
            const act = condSeason ? s === condSeason : (o.season === 'all' || o.season === s); if (!act) continue;
            ctx.beginPath(); polyPath(ctx, rg.pts); ctx.fillStyle = hexA(SEASON_COL[s], 0.14); ctx.fill();
            ctx.setLineDash(s === 'autumn' ? [lw(6), lw(4)] : s === 'winter' ? [lw(2), lw(3)] : []); ctx.strokeStyle = SEASON_COL[s]; ctx.lineWidth = lw(2); ctx.stroke(); ctx.setLineDash([]);
            const bb = G.bbox(rg.pts); const top = rg.pts.reduce((a, p) => p.y < a.y ? p : a, rg.pts[0]); ctx.fillStyle = SEASON_COL[s]; ctx.font = `700 ${lw(12)}px Rajdhani, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText((condSeason && !isSel ? lm.name.toUpperCase() + ' · ' : '') + SEASON_LABEL[s].toUpperCase() + ' RANGE', top.x, bb.y0 - lw(4));
          }
        }
      }
    }
    /* hover tile */
    if (o.hover && !ex && D.inGrid(o.hover.c, o.hover.r)) { ctx.beginPath(); hexPath(ctx, o.hover.c, o.hover.r); ctx.strokeStyle = P.cy; ctx.lineWidth = lw(1.6); ctx.stroke(); }
    /* origin marker */
    if (!ex && z > 0.4) { const p = G.center(S.origin.c, S.origin.r); ctx.beginPath(); ctx.arc(p.x, p.y - G.R * 0.55, lw(3), 0, Math.PI * 2); ctx.fillStyle = P.gold; ctx.fill(); }
    /* coordinate labels */
    if (L.coords && !ex && z >= 3) {
      ctx.fillStyle = 'rgba(127,163,181,0.85)'; ctx.font = `${lw(Math.min(13, Math.max(8, tw * 0.17)))}px "JetBrains Mono", monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const p = G.center(c, r); ctx.fillText((c - S.origin.c) + ',' + (r - S.origin.r), p.x, p.y + G.R * 0.52); }
    }
    /* snap points near cursor */
    if (o.snapShow && !ex) {
      const t = o.snapShow.tile; const sv = o.snapShow;
      for (const q of [t, ...G.neighbors(t.c, t.r)]) {
        if (sv.opt.corner) for (const p of G.corners(q.c, q.r)) { ctx.beginPath(); ctx.arc(p.x, p.y, lw(2.4), 0, Math.PI * 2); ctx.fillStyle = P.bg; ctx.fill(); ctx.strokeStyle = 'rgba(94,230,240,0.8)'; ctx.lineWidth = lw(1); ctx.stroke(); }
        if (sv.opt.mid) for (const p of G.mids(q.c, q.r)) { ctx.fillStyle = 'rgba(242,193,78,0.85)'; ctx.fillRect(p.x - lw(2), p.y - lw(2), lw(4), lw(4)); }
        if (sv.opt.center) { const p = G.center(q.c, q.r); ctx.beginPath(); ctx.moveTo(p.x - lw(3.5), p.y); ctx.lineTo(p.x + lw(3.5), p.y); ctx.moveTo(p.x, p.y - lw(3.5)); ctx.lineTo(p.x, p.y + lw(3.5)); ctx.strokeStyle = '#C792EA'; ctx.lineWidth = lw(1.5); ctx.stroke(); }
      }
    }
    /* drawing preview */
    if (o.preview && !ex) {
      const pv = o.preview, pts = pv.pts;
      if (pts.length) {
        if (pv.kind === 'river') {
          ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (const p of pts) ctx.lineTo(p.x, p.y); if (pv.cursor) ctx.lineTo(pv.cursor.x, pv.cursor.y);
          ctx.strokeStyle = 'rgba(111,195,255,0.35)'; ctx.lineWidth = (pv.width || 6) * 2; ctx.lineJoin = 'round'; ctx.stroke();
        } else if (pts.length >= 2 && pv.kind !== 'split') {
          ctx.beginPath(); polyPath(ctx, pv.cursor ? [...pts, pv.cursor] : pts); ctx.fillStyle = hexA(pv.color || '#6FC3FF', 0.18); ctx.fill();
        }
        ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (const p of pts) ctx.lineTo(p.x, p.y);
        ctx.strokeStyle = pv.color || P.water; ctx.lineWidth = lw(2); ctx.stroke();
        if (pv.cursor) { ctx.beginPath(); ctx.moveTo(pts[pts.length - 1].x, pts[pts.length - 1].y); ctx.lineTo(pv.cursor.x, pv.cursor.y); ctx.setLineDash([lw(5), lw(4)]); ctx.stroke(); ctx.setLineDash([]); }
        pts.forEach((p, i) => { ctx.beginPath(); ctx.arc(p.x, p.y, lw(i === 0 ? 5 : 4), 0, Math.PI * 2); ctx.fillStyle = P.bg; ctx.fill(); ctx.strokeStyle = pv.color || P.water; ctx.lineWidth = lw(1.6); ctx.stroke(); });
      }
    }
    if (o.cursorSnap && !ex) { const p = o.cursorSnap; ctx.beginPath(); ctx.arc(p.x, p.y, lw(6), 0, Math.PI * 2); ctx.strokeStyle = '#C792EA'; ctx.lineWidth = lw(2); ctx.stroke(); }
    /* handles */
    if (o.handles && !ex) for (const h of o.handles) {
      const s = lw(h.kind === 'bank' ? 4 : h.kind === 'add' ? 3 : 4.5); const hot = o.hotHandle && o.hotHandle.key === h.key; const del = o.ptMode === 'delete';
      ctx.fillStyle = hot ? (del ? '#FF6B5B' : h.kind === 'bank' ? P.gold : P.cy) : P.bg; ctx.strokeStyle = del ? '#FF8A7A' : h.kind === 'bank' ? P.gold : h.kind === 'add' ? 'rgba(94,230,240,0.6)' : P.cy; ctx.lineWidth = lw(1.6);
      if (h.kind === 'node') { ctx.beginPath(); ctx.arc(h.x, h.y, s, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      else { if (h.from) { ctx.beginPath(); ctx.moveTo(h.from.x, h.from.y); ctx.lineTo(h.x, h.y); ctx.save(); ctx.globalAlpha = 0.35; ctx.stroke(); ctx.restore(); } ctx.fillRect(h.x - s, h.y - s, s * 2, s * 2); ctx.strokeRect(h.x - s, h.y - s, s * 2, s * 2); }
    }

    if (o.ghost && !ex) {
      const g = o.ghost; ctx.beginPath(); ctx.arc(g.x, g.y, lw(6), 0, Math.PI * 2); ctx.fillStyle = 'rgba(94,230,240,0.25)'; ctx.fill(); ctx.strokeStyle = P.cy; ctx.lineWidth = lw(1.6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(g.x - lw(3.5), g.y); ctx.lineTo(g.x + lw(3.5), g.y); ctx.moveTo(g.x, g.y - lw(3.5)); ctx.lineTo(g.x, g.y + lw(3.5)); ctx.stroke();
    }
    /* ---- screen-space layer: landmark icons ---- */
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    iconHits = [];
    if (L.landmarks) {
      const rad = Math.max(6, Math.min(15, tw * 0.3));
      const groups = new Map();
      for (const lm of S.landmarks) { if (!lm.t) continue; const k = lm.t.c + ',' + lm.t.r; (groups.get(k) || groups.set(k, []).get(k)).push(lm); }
      const items = [];
      for (const [, arr] of groups) {
        const p = G.center(arr[0].t.c, arr[0].t.r); const sx = (p.x - cam.x) * z, sy = (p.y - cam.y) * z;
        if (sx < -40 || sy < -40 || sx > W + 40 || sy > H + 40) continue;
        arr.forEach((lm, i) => {
          let ox = 0, oy = 0;
          if (arr.length > 1) { const a = -Math.PI / 2 + i * Math.PI * 2 / arr.length; ox = Math.cos(a) * rad * 0.8; oy = Math.sin(a) * rad * 0.8; }
          items.push({ lm, x: sx + ox, y: sy + oy });
        });
      }
      const hid = o.hoverLm, sid = o.sel && o.sel.id;
      items.sort((a, b) => (a.lm.id === hid) - (b.lm.id === hid) || (a.lm.id === sid) - (b.lm.id === sid));
      for (const it of items) {
        const st = it.lm.id === hid ? 'hover' : it.lm.id === sid ? 'sel' : '';
        const cd = o.cond ? lmCondition(it.lm, o.cond) : null;
        if (cd && cd.state === 'on' && !st) { ctx.beginPath(); ctx.arc(it.x, it.y, rad * 1.6, 0, Math.PI * 2); ctx.fillStyle = hexA(CAT_COL[it.lm.cat], 0.22); ctx.fill(); }
        ctx.globalAlpha = cd && !st ? (cd.state === 'off' ? 0.22 : cd.state === 'static' ? 0.45 : 1) : 1;
        badge(ctx, it.lm.cat, it.x, it.y, st === 'hover' ? rad * 1.15 : rad, S.symbol, st);
        ctx.globalAlpha = 1;
        if (cd && cd.state === 'on' && cd.tag && !ex && z >= 0.45) { const tg = cd.tag.length > 34 ? cd.tag.slice(0, 33) + '…' : cd.tag; ctx.font = '700 10.5px Rajdhani, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; const wd = ctx.measureText(tg).width; ctx.fillStyle = 'rgba(5,12,20,0.85)'; ctx.fillRect(it.x - wd / 2 - 4, it.y + rad + 3, wd + 8, 14); ctx.fillStyle = CAT_COL[it.lm.cat]; ctx.fillText(tg, it.x, it.y + rad + 5); }
        if (!ex && (z >= 2.5 || st)) { ctx.font = '600 12px Rajdhani, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(5,12,20,0.7)'; const wd = ctx.measureText(it.lm.name).width; ctx.fillRect(it.x + rad + 4, it.y - 8, wd + 8, 16); ctx.fillStyle = CAT_COL[it.lm.cat]; ctx.fillText(it.lm.name, it.x + rad + 8, it.y + 0.5); }
        iconHits.push({ id: it.lm.id, x: it.x, y: it.y, r: rad + 3 });
      }
    }
    /* task pins: a small flag on each tile with open tasks */
    flagHits = [];
    if (L.tasks && !ex) {
      const fl = new Map();
      for (const td of S.todos || []) { if (td.done) continue; const t = pinTile(td); if (!t || !D.inGrid(t.c, t.r)) continue; const k = t.c + ',' + t.r; (fl.get(k) || fl.set(k, { t, ids: [] }).get(k)).ids.push(td.id); }
      const fr = Math.max(7, Math.min(13, tw * 0.28));
      for (const [, f] of fl) {
        const p = G.center(f.t.c, f.t.r); const sx = (p.x - cam.x) * z + fr * 0.9, sy = (p.y - cam.y) * z - fr * 0.9;
        if (sx < -30 || sy < -30 || sx > W + 30 || sy > H + 30) continue;
        const hot = o.hoverFlag && o.hoverFlag === f.ids[0];
        ctx.save(); ctx.translate(sx, sy); const k = hot ? 1.25 : 1; ctx.scale(k, k);
        ctx.strokeStyle = '#050C14'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, fr); ctx.lineTo(0, -fr); ctx.stroke();
        ctx.strokeStyle = P.gold; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(0, fr); ctx.lineTo(0, -fr); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, -fr); ctx.lineTo(fr * 1.2, -fr * 0.55); ctx.lineTo(0, -fr * 0.1); ctx.closePath(); ctx.fillStyle = P.gold; ctx.fill(); ctx.strokeStyle = '#050C14'; ctx.lineWidth = 1; ctx.stroke();
        if (f.ids.length > 1) { ctx.fillStyle = '#050C14'; ctx.font = `700 ${Math.round(fr * 0.75)}px Inter, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(f.ids.length), fr * 0.45, -fr * 0.55); }
        ctx.restore();
        flagHits.push({ ids: f.ids, x: sx + fr * 0.4, y: sy - fr * 0.4, r: fr * 1.1 });
      }
    }
  }
  return { draw, badge, glyph, hexA, waterPoly, speedAt, P, get iconHits() { return iconHits; }, get flagHits() { return flagHits; } };
})();
