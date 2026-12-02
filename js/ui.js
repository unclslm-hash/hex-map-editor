'use strict';
/* Inspector, tool rail, top bar, landmark list, dialogs. */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = id => document.getElementById(id);
function badgeSVG(cat, size, idx) {
  const col = CAT_COL[cat];
  const base = S.symbol === 'hex' ? '<polygon points="0,-10.2 8.8,-5.1 8.8,5.1 0,10.2 -8.8,5.1 -8.8,-5.1" fill="#050C14" stroke="' + col + '" stroke-width="1.3"/>' : '<circle r="9.5" fill="#050C14" stroke="' + col + '" stroke-width="1.3"/>';
  return `<svg width="${size}" height="${size}" viewBox="-11 -11 22 22" aria-hidden="true" style="flex:none">${base}<g fill="none" stroke="${col}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" transform="scale(.85)"><path d="${(GLYPHS[cat][idx || 0] || GLYPHS[cat][0])[1]}"/></g></svg>`;
}
const TOOL_SVG = {
  select: '<path d="M5 3l14 8-6 2-2 6z"/>',
  biome: '<path d="M4 6l9-3 7 6-3 10-11-2z"/>',
  boundary: '<path d="M3 7l6-4 8 2 4 7-3 8-10 1-5-6z" stroke-dasharray="3 2"/>',
  lake: '<path d="M4 12c0-5 6-7 10-6s7 5 5 9-9 5-12 3-3-4-3-6z"/>',
  pond: '<ellipse cx="12" cy="13" rx="6" ry="4"/>',
  river: '<path d="M3 8c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0"/>',
  split: '<path d="M4 12c0-5 6-7 10-6s7 5 5 9-9 5-12 3-3-4-3-6z"/><path d="M6 20L18 4" stroke-dasharray="2 2"/>',
  depth: '<path d="M12 3v14M7 12l5 5 5-5M5 21h14"/>',
  flow: '<path d="M3 12h14M13 7l5 5-5 5M3 6h6M3 18h6"/>',
  landmark: '<path d="M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>'
};
const TOOL_HELP = {
  biome: 'Click snap points to outline a biome. Click the first point or press <kbd>Enter</kbd> to close it. <kbd>Backspace</kbd> removes the last point, <kbd>Esc</kbd> cancels.',
  boundary: 'Outline the playable edge of the map. There is only one boundary, so drawing a new one replaces the old one.',
  lake: 'Click snap points to outline a lake. Close it on the first point or with <kbd>Enter</kbd>.',
  pond: 'Click snap points to outline a pond. Close it on the first point or with <kbd>Enter</kbd>.',
  river: 'Click along the river’s center, from source to mouth. That order sets the flow direction. Double-click or press <kbd>Enter</kbd> to finish, then drag the yellow bank handles to shape each side.',
  split: 'Lake or pond: click two points across it, from outside one edge to outside the other. River: click on it to cut it in two. Each part keeps the same water body name and gets its own type.',
  depth: 'Click inside water to drop a depth point at the step chosen below. Water is shaded by the nearest points.',
  flow: 'Click on a river to add a speed point. Speed blends between points. More and brighter arrows mean faster water.',
  landmark: 'Pick a category and how it is placed, then click a tile. For an area, outline it with snap points; the icon goes to the tile nearest its center.',
  range: 'Outline this season’s roaming area with snap points. Close it on the first point or with <kbd>Enter</kbd>.',
  lmarea: 'Outline the landmark’s area. It counts whole tiles whose centers are inside.'
};

const UI = (() => {
  let binds = {}, acts = {}, toastT = 0;
  const listState = { open: false, cat: 'all', q: '', sub: '', bio: '', st: '', hi: null, newCat: 'tower' };
  const statusDot = o => o.t
    ? `<svg width="14" height="14" viewBox="0 0 14 14" role="img" aria-label="On the map" style="flex:none"><title>On the map</title><circle cx="7" cy="7" r="5" fill="#5EE6F0"/></svg>`
    : `<svg width="14" height="14" viewBox="0 0 14 14" role="img" aria-label="Not placed yet" style="flex:none"><title>Not placed yet</title><circle cx="7" cy="7" r="5" fill="none" stroke="#F2C14E" stroke-width="1.6" stroke-dasharray="2.4 1.8"/></svg>`;

  function wire(root) {
    root.querySelectorAll('[data-b]').forEach(el => {
      const k = el.dataset.b; const ev = el.type === 'checkbox' || el.tagName === 'SELECT' || el.type === 'color' ? 'change' : 'change';
      el.addEventListener(ev, () => { const f = binds[k]; if (!f) return; const v = el.type === 'checkbox' ? el.checked : el.value; H.commit(() => f(v)); });
    });
    root.querySelectorAll('[data-a]').forEach(el => el.addEventListener('click', e => { const f = acts[el.dataset.a]; if (f) f(e, el); }));
  }
  const B = (k, f) => { binds[k] = f; return `data-b="${k}"`; };
  const A = (k, f) => { acts[k] = f; return `data-a="${k}"`; };
  const kvs = arr => `<div class="kv">${arr.map(([k, v]) => `<div><span>${esc(k)}</span>${esc(v)}</div>`).join('')}</div>`;
  const segm = (key, opts, cur, f) => `<div class="seg">${opts.map(([v, l]) => `<button aria-pressed="${v === cur}" ${A(key + ':' + v, () => f(v))}>${esc(l)}</button>`).join('')}</div>`;

  /* ---------- tool rail ---------- */
  function tools() {
    $('rail').innerHTML = Object.keys(TOOL_INFO).map(t => `<button class="tool" data-t="${t}" aria-pressed="${V.tool === t || (t === 'landmark' && V.tool === 'lmarea') || (t === 'select' && V.tool === 'range')}" title="${TOOL_INFO[t].label} (${TOOL_INFO[t].key})"><svg viewBox="0 0 24 24" aria-hidden="true">${TOOL_SVG[t]}</svg>${TOOL_INFO[t].label.toUpperCase()}</button>`).join('');
    $('rail').querySelectorAll('.tool').forEach(b => b.addEventListener('click', () => T.setTool(b.dataset.t)));
    $('snapcard').style.display = T.isDrawTool(V.tool) || V.tool === 'depth' ? 'flex' : 'none';
  }
  /* layers: one compact button with a checklist popover */
  const LAYER_LIST = [['grid', 'Hex grid'], ['coords', 'Coordinate labels'], ['biomes', 'Biomes & zones'], ['unknown', 'Unknown tiles (?)'], ['water', 'Water & depth'], ['landmarks', 'Landmarks'], ['tasks', 'Task pins']];
  function layers() {
    const off = LAYER_LIST.filter(([k]) => !LAY[k]).length;
    $('layers').innerHTML = `<button class="hb" id="btnLayers" aria-haspopup="true">LAYERS ▾${off ? `<span class="badge" style="background:var(--mu)" aria-label="${off} hidden">${off} OFF</span>` : ''}</button>`;
    $('btnLayers').onclick = e => {
      const m = $('menuLayers');
      if (m.classList.contains('open')) { m.classList.remove('open'); return; }
      m.innerHTML = '<div class="sec" style="padding:6px 10px 2px">Show on map</div>' + LAYER_LIST.map(([k, l]) => `<label style="display:flex;gap:10px;align-items:center;padding:8px 12px;cursor:pointer;font-size:13.5px"><input type="checkbox" data-l="${k}" ${LAY[k] ? 'checked' : ''}>${l}</label>`).join('');
      m.querySelectorAll('[data-l]').forEach(cb => cb.onchange = () => { LAY[cb.dataset.l] = cb.checked; requestDraw(); status(); const btn = $('btnLayers'); const n = LAYER_LIST.filter(([k]) => !LAY[k]).length; btn.innerHTML = 'LAYERS ▾' + (n ? `<span class="badge" style="background:var(--mu)">${n} OFF</span>` : ''); });
      const r = e.currentTarget.getBoundingClientRect(); m.style.top = (r.bottom + 4) + 'px'; m.style.left = Math.max(8, r.left) + 'px'; m.classList.add('open');
      setTimeout(() => { const offf = ev => { if (!m.contains(ev.target) && ev.target.id !== 'btnLayers') { m.classList.remove('open'); document.removeEventListener('pointerdown', offf); } }; document.addEventListener('pointerdown', offf); });
    };
  }

  /* ---------- inspector ---------- */
  function refresh() {
    binds = {}; acts = {};
    if (V.ptMode !== 'move' && (!V.sel || !['biome', 'water', 'boundary', 'landmark'].includes(V.sel.type) || V.tool !== 'select')) { V.ptMode = 'move'; V.ghost = null; }
    const el = $('insp'); const parts = [];
    if (V.tool !== 'select') parts.push(toolBlock());
    const o = T.selObj();
    if (o) parts.push(selBlock(o));
    else if (V.tool === 'select') parts.push(overview());
    el.innerHTML = parts.join('<hr style="border:0;border-top:1px solid var(--bd);width:100%;margin:4px 0">');
    wire(el);
    $('btnUndo').disabled = !H.undo.length; $('btnRedo').disabled = !H.redo.length;
    if (document.activeElement !== $('mapname')) $('mapname').value = S.name;
    $('symC').setAttribute('aria-pressed', S.symbol !== 'hex'); $('symH').setAttribute('aria-pressed', S.symbol === 'hex');
    if (listState.open) renderList();
    if (V.cond) condCard();
    if (notesState.open && !(document.activeElement && document.activeElement.id === 'notesText')) renderNotes();
    clearTimeout(refresh.hcT); refresh.hcT = setTimeout(() => { const hc = healthCount(); $('btnCheck').innerHTML = 'CHECK' + (hc ? `<span class="badge" style="background:var(--mu)" aria-label="${hc} items to check">${hc}</span>` : ''); }, 250);
    const openTodos = S.todos.filter(t => !t.done).length; $('btnNotes').innerHTML = 'NOTES' + (openTodos ? `<span class="badge" aria-label="${openTodos} open tasks">${openTodos}</span>` : '');
    status();
  }
  function toolBlock() {
    const t = V.tool; let h = `<div class="sec">${esc((TOOL_INFO[t] || { label: t === 'range' ? 'Draw range' : 'Draw area' }).label)} tool</div><div class="help">${TOOL_HELP[t] || ''}</div>`;
    if (t === 'range' && V.target) { const o = S.landmarks.find(l => l.id === V.target.id); h = `<div class="sec">Drawing ${SEASON_LABEL[V.target.season]} range</div><div class="ttl">${esc(o ? o.name : '')}</div><div class="help">${TOOL_HELP.range}</div>`; }
    if (t === 'lmarea') h = `<div class="sec">Drawing landmark area</div><div class="help">${TOOL_HELP.lmarea}</div>`;
    if (t === 'river') h += `<label class="fld">Default half-width (each bank)<input type="number" min="1" max="60" step="0.5" value="${V.riverW}" id="rvw"></label>`;
    if (t === 'landmark') {
      h += `<div class="catpick">${CATS.map(c => `<button aria-pressed="${V.lmCat === c}" ${A('cat:' + c, () => { V.lmCat = c; refresh(); })}>${badgeSVG(c, 26)}${esc(CAT_SHORT[c])}</button>`).join('')}</div>`;
      h += `<div class="sec">Place as</div>` + segm('pl', [['point', 'POINT'], ['radius', 'RADIUS'], ['area', 'DRAW AREA']], V.lmPlace, v => { V.lmPlace = v; V.draft = null; refresh(); tools(); });
      if (V.lmPlace === 'radius') h += `<div class="row"><label class="fld">Radius in tiles<input type="number" min="1" max="30" value="${V.lmRad}" id="lmrad"></label><div class="mono" style="padding-bottom:10px;color:var(--mu)">= ${G.radius({ c: 0, r: 0 }, V.lmRad).length} tiles</div></div>`;
    }
    if (t === 'depth') h += `<div class="sec">Step for new points</div><div class="steps">${S.depthSteps.map((s, i) => `<button aria-pressed="${V.depthStep === i + 1}" ${A('ds:' + i, () => { V.depthStep = i + 1; refresh(); })}><span class="sw" style="background:${esc(s.color)}"></span><b class="mono">${i + 1}</b><span>${esc(s.label)}</span></button>`).join('')}</div><button class="btn dash" ${A('editSteps', () => listsDialog('steps'))}>EDIT STEPS</button>`;
    if (V.draft && V.draft.pts.length) h += `<div class="kv"><div><span>Points</span>${V.draft.pts.length}</div><div><span>Last snap</span>${esc(V.cursor ? V.cursor.kind : '—')}</div></div><div class="btns">${V.draft.kind !== 'split' ? `<button class="btn pri" ${A('fin', () => T.finishDraft())}>FINISH (ENTER)</button>` : ''}<button class="btn" ${A('undoPt', () => { V.draft.pts.pop(); if (!V.draft.pts.length) V.draft = null; refresh(); requestDraw(); })}>UNDO POINT</button><button class="btn" ${A('cancel', () => T.cancelDraft())}>CANCEL</button></div>`;
    setTimeout(() => {
      const rv = $('rvw'); if (rv) rv.addEventListener('change', () => { V.riverW = Math.max(1, +rv.value || 6); });
      const lr = $('lmrad'); if (lr) lr.addEventListener('change', () => { V.lmRad = Math.max(1, Math.min(30, lr.value | 0)); refresh(); });
    });
    return h;
  }
  function overview() {
    D.ensure();
    let unk = 0; for (let i = 0; i < D.inB.length; i++) if (D.inB[i] && !D.bio[i] && !D.wat[i]) unk++;
    const counts = CATS.map(c => [CAT_PLURAL[c], S.landmarks.filter(l => l.cat === c).length]);
    return `<div class="sec">Map</div><div class="ttl">${esc(S.name)}</div>` +
      kvs([['Grid', S.cols + ' × ' + S.rows], ['Tiles', (S.cols * S.rows).toLocaleString()], ['0,0 at', 'col ' + S.origin.c + ', row ' + S.origin.r], ['Unknown tiles', unk.toLocaleString()], ['Biomes', S.biomes.length], ['Transition zones', D.zones.length], ['Water features', S.water.length], ['Landmarks', S.landmarks.length + (S.landmarks.some(o => !o.t) ? ' (' + S.landmarks.filter(o => !o.t).length + ' not placed)' : '')]]) +
      `<div class="lst">${counts.map(([k, n], i) => `<div>${badgeSVG(CATS[i], 20)}<span class="g">${esc(k)}</span><span class="mono">${n}</span></div>`).join('')}</div>` +
      `<div class="btns"><button class="btn" ${A('ol', () => openList('all'))}>LANDMARK LIST</button><button class="btn" ${A('og', gridDialog)}>GRID &amp; ORIGIN</button><button class="btn" ${A('olists', () => listsDialog('times'))}>LISTS &amp; STEPS</button><button class="btn" ${A('fit', () => T.fit())}>FIT MAP (0)</button></div>` +
      (D.zones.length ? `<div class="sec">Transition zones</div>${zoneRows(D.zones)}` : '') +
      `<div class="sec">Shortcuts</div><div class="help"><kbd>V</kbd> select · <kbd>B</kbd> biome · <kbd>M</kbd> bounds · <kbd>L</kbd> lake · <kbd>P</kbd> pond · <kbd>R</kbd> river · <kbd>X</kbd> split · <kbd>D</kbd> depth · <kbd>F</kbd> flow · <kbd>K</kbd> landmark<br>Drag empty space or hold <kbd>Space</kbd> to pan · wheel to zoom · <kbd>0</kbd> fit · <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo · <kbd>Del</kbd> delete</div>`;
  }
  function zoneRows(zs) {
    return `<div class="lst">${zs.map((z, i) => {
      const cols = z.ids.map(id => (S.biomes.find(b => b.id === id) || {}).color || '#888');
      const sw = `<svg width="22" height="22" aria-hidden="true" style="flex:none"><defs><pattern id="zp${i}" width="${7 * cols.length}" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">${cols.map((c, k) => `<rect x="${k * 7}" width="7" height="8" fill="${esc(c)}"/>`).join('')}</pattern></defs><rect width="22" height="22" fill="url(#zp${i})"/></svg>`;
      return `<div style="flex-wrap:wrap">${sw}<div class="g"><input class="in" placeholder="${esc(z.ids.map(id => (S.biomes.find(b => b.id === id) || {}).name).join(' / '))}" value="${esc(S.zoneNames[z.key] || '')}" aria-label="Nickname" ${B('zn:' + z.key, v => { if (v.trim()) S.zoneNames[z.key] = v.trim(); else delete S.zoneNames[z.key]; })}></div><span class="mono" style="color:var(--mu)">${z.tiles.length} tiles</span></div>`;
    }).join('')}</div><div class="help">Type a nickname for any zone. Up to 3 biomes can overlap.</div>`;
  }
  /* point editing: move / add / delete, for outlines and river center lines */
  function ptEdit(isRiver) {
    const help = {
      move: isRiver ? 'Drag cyan dots to move the center line and yellow squares to move one bank. Drag a small square between dots to add a point.' : 'Drag a corner point to move it. Drag a small square on an edge to add a point.',
      add: 'Click anywhere on ' + (isRiver ? 'the river' : 'an edge') + ' to add a point there. It snaps like the drawing tools, and you can drag it straight away. Press <kbd>Esc</kbd> when done.',
      delete: 'Click a point (shown in red) to delete it. ' + (isRiver ? 'A river keeps at least 2 points.' : 'A shape keeps at least 3 points.') + ' Press <kbd>Esc</kbd> when done.'
    }[V.ptMode];
    return `<div class="sec">Edit points</div>` + segm('pm', [['move', 'MOVE'], ['add', '+ ADD'], ['delete', '− DELETE']], V.ptMode, v => { V.ptMode = v; V.ghost = null; refresh(); requestDraw(); }) + `<div class="help">${help}</div>`;
  }
  function selBlock(o) {
    const s = V.sel; D.ensure();
    if (s.type === 'boundary') {
      let n = 0; for (let i = 0; i < D.inB.length; i++) n += D.inB[i];
      return `<div class="sec">Selected · Map boundary</div><div class="ttl">Map boundary</div>${kvs([['Points', S.boundary.length], ['Tiles inside', n.toLocaleString() + ' / ' + (S.cols * S.rows).toLocaleString()]])}${ptEdit(false)}<div class="btns"><button class="btn" ${A('redraw', () => T.setTool('boundary'))}>REDRAW</button><button class="btn dng" ${A('del', T.deleteSel)}>DELETE</button></div>`;
    }
    if (s.type === 'biome') {
      const zs = D.zones.filter(z => z.ids.includes(o.id));
      return `<div class="sec">Selected · Biome</div><div class="ttl"><span class="sw" style="background:${esc(o.color)};width:18px;height:18px"></span>${esc(o.name)}</div>
        <div class="row"><label class="fld">Name<input value="${esc(o.name)}" ${B('bn', v => { o.name = v.trim() || o.name; })}></label><label class="fld" style="flex:0 0 64px">Colour<input type="color" value="${esc(o.color)}" style="padding:2px;height:38px" ${B('bc', v => { o.color = v; })}></label></div>
        ${kvs([['ID', o.id], ['Tiles touched', ((D.bioTiles[o.id] || []).length).toLocaleString()], ['Points', o.pts.length], ['Zones', zs.length]])}
        <label class="fld">Notes<textarea ${B('bno', v => { o.notes = v; })}>${esc(o.notes || '')}</textarea></label>
        ${ptEdit(false)}${zs.length ? '<div class="sec">Transition zones</div>' + zoneRows(zs) : ''}
        <div class="btns"><button class="btn dng" ${A('del', T.deleteSel)}>DELETE BIOME</button></div>`;
    }
    if (s.type === 'water') return waterBlock(o);
    if (s.type === 'depth') {
      const w = S.water.find(x => x.id === o.wid); const t = G.tileAt(o.x, o.y);
      return `<div class="sec">Selected · Depth point</div><div class="ttl">Step ${o.step} · ${esc(w ? w.name : '')}</div>
        <div class="steps">${S.depthSteps.map((st, i) => `<button aria-pressed="${o.step === i + 1}" ${A('dps:' + i, () => { H.commit(() => { o.step = i + 1; V.depthStep = i + 1; }); })}><span class="sw" style="background:${esc(st.color)}"></span><b class="mono">${i + 1}</b><span>${esc(st.label)}</span></button>`).join('')}</div>
        <label class="fld">Depth in metres (optional)<input value="${esc(o.m || '')}" ${B('dpm', v => { o.m = v; })}></label>
        ${kvs([['ID', o.id], ['Tile', gxs(t)]])}<div class="btns"><button class="btn" ${A('editSteps', () => listsDialog('steps'))}>EDIT STEPS</button><button class="btn dng" ${A('del', T.deleteSel)}>DELETE</button></div>`;
    }
    if (s.type === 'speed') {
      const sp = o.speeds[s.k]; if (!sp) return '';
      return `<div class="sec">Selected · Speed point</div><div class="ttl">${esc(o.name)}</div>
        <div class="row"><label class="fld">Speed (m/s)<input type="number" step="0.1" min="0" value="${sp.v}" ${B('spv', v => { sp.v = Math.max(0, +v || 0); })}></label><label class="fld">Along river (%)<input type="number" min="0" max="100" value="${Math.round(sp.s * 100)}" ${B('sps', v => { sp.s = Math.max(0, Math.min(1, (+v || 0) / 100)); o.speeds.sort((a, b) => a.s - b.s); V.sel.k = o.speeds.indexOf(sp); })}></label></div>
        <div class="help">Drag the diamond along the river to move it.</div><div class="btns"><button class="btn" ${A('selr', () => T.select({ type: 'water', id: o.id }))}>SELECT RIVER</button><button class="btn dng" ${A('del', T.deleteSel)}>DELETE</button></div>`;
    }
    if (s.type === 'landmark') return lmBlock(o);
    return '';
  }
  function waterBlock(o) {
    const bodies = [...new Set(S.water.map(w => w.body).filter(Boolean))];
    const dps = S.depthPts.filter(d => d.wid === o.id);
    let h = `<div class="sec">Selected · Water</div><div class="ttl">${esc(o.name)}</div>
      <label class="fld">Name<input value="${esc(o.name)}" ${B('wn', v => { o.name = v.trim() || o.name; })}></label>
      <div class="sec">Type</div>${segm('wk', [['river', 'RIVER'], ['lake', 'LAKE'], ['pond', 'POND']], o.kind, v => H.commit(() => { o.kind = v; }))}
      <label class="fld">Water body (groups connected parts)<input list="bodies" value="${esc(o.body || '')}" placeholder="e.g. Mirror Basin" ${B('wbd', v => { o.body = v.trim(); })}><datalist id="bodies">${bodies.map(b => `<option value="${esc(b)}">`).join('')}</datalist></label>
      ${kvs([['ID', o.id], ['Tiles touched', ((D.watTiles[o.id] || []).length).toLocaleString()], ['Depth points', dps.length], ['Shape', o.cl ? 'Center line + banks' : 'Outline']])}
      <label class="fld">Depth where no points are placed<select ${B('wds', v => { o.defStep = +v; })}>${S.depthSteps.map((st, i) => `<option value="${i + 1}"${o.defStep === i + 1 ? ' selected' : ''}>${i + 1} · ${esc(st.label)}</option>`).join('')}</select></label>`;
    if (o.cl) {
      const ws = o.lw.concat(o.rw);
      h += ptEdit(true) + `<div class="sec">Banks</div>
        <label style="display:flex;gap:8px;font-size:13px;align-items:center"><input type="checkbox" ${V.bothBanks ? 'checked' : ''} id="both">Move both banks together</label>
        <div class="row"><label class="fld">Set every half-width<input type="number" min="1" step="0.5" placeholder="${Math.min(...ws)}–${Math.max(...ws)}" ${B('wall', v => { const n = Math.max(0.8, +v || 0); if (n) { o.lw = o.lw.map(() => n); o.rw = o.rw.map(() => n); } })}></label></div>
        <div class="sec">Flow</div><div class="help">Direction follows the center line from the first point (source) to the last (mouth).</div>
        <div class="lst">${(o.speeds || []).map((sp, k) => `<div><span class="mono" style="color:var(--gold)">◆</span><span class="g">${Math.round(sp.s * 100)}% along</span><span class="mono">${sp.v} m/s</span><button class="mini" ${A('sp' + k, () => T.select({ type: 'speed', id: o.id, k }))}>EDIT</button></div>`).join('') || '<div class="help">No speed points. Use the Flow tool.</div>'}</div>
        <div class="btns"><button class="btn" ${A('rev', () => H.commit(() => { o.cl.reverse(); const l = o.lw.slice().reverse(), r = o.rw.slice().reverse(); o.lw = r; o.rw = l; o.speeds = (o.speeds || []).map(sp => ({ s: 1 - sp.s, v: sp.v })).sort((a, b) => a.s - b.s); }))}>REVERSE DIRECTION</button><button class="btn" ${A('tf', () => T.setTool('flow'))}>FLOW TOOL</button></div>`;
    } else h += ptEdit(false);
    h += `<label class="fld">Notes<textarea ${B('wno', v => { o.notes = v; })}>${esc(o.notes || '')}</textarea></label>
      <div class="btns"><button class="btn" ${A('td', () => T.setTool('depth'))}>DEPTH TOOL</button><button class="btn" ${A('ts', () => T.setTool('split'))}>SPLIT TOOL</button><button class="btn dng" ${A('del', T.deleteSel)}>DELETE</button></div>`;
    setTimeout(() => { const b = $('both'); if (b) b.addEventListener('change', () => { V.bothBanks = b.checked; }); });
    return h;
  }
  function lmBlock(o) {
    const tiles = lmTiles(o); const subs = S.lists.subtypes[o.cat] || [];
    let h = `<div class="sec">Selected · ${esc(CAT_LABEL[o.cat])}</div><div class="ttl">${badgeSVG(o.cat, 34, iconIdx(o))}${esc(o.name)}</div>
      ${!o.t ? `<div class="warn" style="display:flex;flex-direction:column;gap:8px"><span>${V.pick ? 'Click a tile on the map to place it. <kbd>Esc</kbd> cancels.' : 'Not on the map yet. It’s saved in the list and exports with no X,Y.'}</span>${V.pick ? '' : `<button class="btn pri" ${A('place', () => T.placeLandmark(o))}>PLACE ON MAP</button>`}</div>` : ''}
      <label class="fld">Name<input value="${esc(o.name)}" ${B('ln', v => { o.name = v.trim() || o.name; })}></label>
      <div class="row"><label class="fld">Category<select ${B('lc', v => { o.cat = v; o.sub = (S.lists.subtypes[v] || [])[0] || ''; })}>${CATS.map(c => `<option value="${c}"${c === o.cat ? ' selected' : ''}>${esc(CAT_LABEL[c])}</option>`).join('')}</select></label>
      <label class="fld">Subtype<select ${B('ls', v => { o.sub = v; })}>${(subs.includes(o.sub) || !o.sub ? subs : [o.sub, ...subs]).map(x => `<option${x === o.sub ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label></div>
      <div class="help" style="display:flex;align-items:center;gap:8px">${badgeSVG(o.cat, 24, iconIdx(o))}<span style="flex:1">Symbol: ${esc(GLYPHS[o.cat][iconIdx(o)][0])}${o.sub ? ' (set by the “' + esc(o.sub) + '” subtype)' : ''}</span><button class="mini" ${A('chgIcon', () => { listsDialog.cat = o.cat; listsDialog('subtypes'); })}>CHANGE</button></div>
      ${kvs([['ID', o.id], [o.cat === 'animal' ? 'Den tile (X,Y)' : 'Icon tile (X,Y)', o.t ? gxs(o.t) : 'Not placed'], ['Biome', D.biomeNames(o.t)], ['Tiles covered', tiles.length]])}
      <div class="sec">Placement</div>${segm('lp', [['point', 'POINT'], ['radius', 'RADIUS'], ['area', 'AREA']], o.place, v => {
        if (v === 'area' && !o.pts && o.t) { V.target = { id: o.id }; T.setTool('lmarea'); return; }
        H.commit(() => { o.place = v; });
      })}`;
    if (o.place === 'radius') h += `<label class="fld">Radius in tiles<input type="number" min="1" max="30" value="${o.rad}" ${B('lr', v => { o.rad = Math.max(1, Math.min(30, v | 0)); })}></label>`;
    if (o.place === 'area' && o.t) h += `<div class="btns"><button class="btn" ${A('redA', () => { V.target = { id: o.id }; T.setTool('lmarea'); })}>REDRAW AREA</button></div>`;
    if (o.place === 'area' || (o.cat === 'animal' && V.season !== 'all' && o.seasons[V.season].pts)) h += ptEdit(false);
    h += `<label class="fld">Notes<textarea ${B('lno', v => { o.notes = v; })}>${esc(o.notes || '')}</textarea></label>`;
    if (o.cat === 'animal') {
      h += `<div class="sec">Behaviour by season</div><div class="chips">${[['all', 'ALL']].concat(SEASONS.map(s => [s, SEASON_LABEL[s].toUpperCase()])).map(([k, l]) => `<button class="chip" aria-pressed="${V.season === k}" ${A('ssn:' + k, () => { V.season = k; refresh(); requestDraw(); })}>${l}</button>`).join('')}</div>
        <div class="help">The icon sits on the den. Pick one season to edit its range’s points on the map.</div>
        ${SEASONS.map(s => { const rg = o.seasons[s]; const n = rg.pts ? polyTiles(rg.pts).length : 0; return `<div class="season"><span class="nm" style="color:${SEASON_COL[s]}">${SEASON_LABEL[s].toUpperCase()}</span><input class="in" placeholder="Behaviour" value="${esc(rg.beh)}" ${B('beh:' + s, v => { rg.beh = v; })}><div class="ac">${rg.pts ? n + ' tiles' : 'No range'}<button class="mini" ${A('dr:' + s, () => { V.target = { id: o.id, season: s }; T.setTool('range'); })}>${rg.pts ? 'REDRAW' : 'DRAW RANGE'}</button>${rg.pts ? `<button class="mini" ${A('cr:' + s, () => H.commit(() => { rg.pts = null; }))}>CLEAR</button>` : ''}</div></div>`; }).join('')}`;
    }
    if (o.cat === 'fish') {
      const tog = (arr, v) => { const i = arr.indexOf(v); if (i < 0) arr.push(v); else arr.splice(i, 1); };
      const chipset = (key, items, arr, labelOf) => `<div class="chips">${items.map(v => `<button class="chip" aria-pressed="${arr.includes(v)}" ${A(key + ':' + v, () => H.commit(() => tog(arr, v)))}>${esc((labelOf ? labelOf(v) : v).toUpperCase())}</button>`).join('')}</div>`;
      h += `<div class="sec">Spawns in seasons</div>${chipset('fs', SEASONS, o.fish.seasons, s => SEASON_LABEL[s])}
        <div class="sec">Time of day</div>${chipset('ft', S.lists.times, o.fish.times)}
        <div class="sec">Weather</div>${chipset('fw', S.lists.weather, o.fish.weather)}
        <div class="btns"><button class="btn dash" ${A('el', () => listsDialog('times'))}>EDIT TIME &amp; WEATHER LISTS</button></div>`;
    }
    if (o.cat === 'flower') { o.bloom = o.bloom || []; h += `<div class="sec">Blooms in</div><div class="chips">${SEASONS.map(s => `<button class="chip" aria-pressed="${o.bloom.includes(s)}" ${A('bl:' + s, () => H.commit(() => { const i = o.bloom.indexOf(s); if (i < 0) o.bloom.push(s); else o.bloom.splice(i, 1); }))}>${SEASON_LABEL[s].toUpperCase()}</button>`).join('')}</div>`; }
    if (o.cat === 'crop') {
      o.crop = o.crop || { plant: [], harvest: [] };
      const row = (key, arr) => `<div class="chips">${SEASONS.map(s => `<button class="chip" aria-pressed="${arr.includes(s)}" ${A(key + ':' + s, () => H.commit(() => { const i = arr.indexOf(s); if (i < 0) arr.push(s); else arr.splice(i, 1); }))}>${SEASON_LABEL[s].toUpperCase()}</button>`).join('')}</div>`;
      h += `<div class="sec">Plant in</div>${row('cp', o.crop.plant)}<div class="sec">Harvest in</div>${row('ch', o.crop.harvest)}<div class="help">Can be grown in a garden. Use custom fields for things like yield or growing time.</div>`;
    }
    if (o.cat === 'civ' || o.cat === 'arch') h += `<label class="fld">Era<select ${B('le', v => { o.era = v; })}><option value="">—</option>${S.lists.eras.map(e => `<option${e === o.era ? ' selected' : ''}>${esc(e)}</option>`).join('')}</select></label><div class="btns"><button class="btn dash" ${A('ee', () => listsDialog('eras'))}>EDIT ERAS</button></div>`;
    const here = S.todos.filter(td => td.pin && (td.pin.lm === o.id || (o.t && !td.pin.lm && td.pin.c === o.t.c && td.pin.r === o.t.r)));
    h += `<div class="sec">Tasks here</div><div class="lst">${here.map(td => `<div><input type="checkbox" ${td.done ? 'checked' : ''} aria-label="Done" ${A('tdk' + td.id, () => H.commit(() => { td.done = !td.done; td.doneOn = td.done ? new Date().toLocaleDateString() : ''; }))}><span class="g" style="${td.done ? 'text-decoration:line-through;color:var(--mu)' : ''}">${esc(td.text)}${td.who ? ' <span style="color:var(--gold)">· ' + esc(td.who) + '</span>' : ''}</span><button class="mini" ${A('tdo' + td.id, () => openNotes(td.id))}>OPEN</button></div>`).join('') || '<div class="help">No tasks pinned here.</div>'}</div>
      <div class="row" style="flex-wrap:nowrap"><input class="in" id="lmTask" placeholder="Add a task for this landmark…" aria-label="New task for this landmark"><button class="btn" ${A('lmTaskAdd', () => { const i = $('lmTask'); const tx = i.value.trim(); if (!tx) { i.focus(); return; } H.commit(() => S.todos.push({ id: newId('td'), text: tx, who: notesState.lastWho || '', done: false, added: new Date().toLocaleDateString(), pin: { lm: o.id } })); toast('Task added and pinned to ' + o.name + '.'); })} style="flex:none">ADD</button></div>`;
    setTimeout(() => { const i = $('lmTask'); if (i) i.onkeydown = e => { if (e.key === 'Enter') acts.lmTaskAdd(); }; });
    h += `<div class="sec">Custom fields</div>${o.custom.map((cf, i) => `<div class="cust"><input placeholder="Field" value="${esc(cf.k)}" aria-label="Field name" ${B('ck' + i, v => { cf.k = v; })}><input placeholder="Value" value="${esc(cf.v)}" aria-label="Field value" ${B('cv' + i, v => { cf.v = v; })}><button class="x" aria-label="Remove field" ${A('cx' + i, () => H.commit(() => o.custom.splice(i, 1)))}>×</button></div>`).join('')}
      <button class="btn dash" ${A('cadd', () => H.commit(() => o.custom.push({ k: '', v: '' })))}>+ ADD FIELD</button>
      <div class="btns"><button class="btn" ${A('openl', () => openList(o.cat, o.id))}>OPEN IN ${esc(CAT_PLURAL[o.cat].toUpperCase())} LIST</button>${o.t ? `<button class="btn" ${A('ctr', () => T.panTo(G.center(o.t.c, o.t.r), 1.5))}>CENTER ON MAP</button><button class="btn" ${A('unpl', () => H.commit(() => { o.t = null; o.pts = null; if (o.place === 'area') o.place = 'point'; }))}>REMOVE FROM MAP</button>` : ''}<button class="btn dng" ${A('del', T.deleteSel)}>DELETE</button></div>`;
    return h;
  }

  /* ---------- landmark list ---------- */
  function openList(cat, hi) { listState.open = true; listState.cat = cat || 'all'; listState.hi = hi || null; listState.sub = ''; renderList(true); }
  function closeList() { listState.open = false; $('list').classList.remove('open'); }
  function renderList(scroll) {
    const el = $('list'); el.classList.add('open'); D.ensure();
    const ls = listState; const q = ls.q.toLowerCase();
    if (ls.st === 'active' && !V.cond) ls.st = '';
    const rows = S.landmarks.filter(o => (ls.cat === 'all' || o.cat === ls.cat) && (!ls.sub || o.sub === ls.sub) && (!ls.st || (ls.st === 'active' ? !!(V.cond && o.t && ['fish', 'flower', 'crop', 'animal'].includes(o.cat) && lmCondition(o, V.cond).state === 'on') : (ls.st === 'on') === !!o.t)) && (!ls.bio || D.biomesAt(o.t).includes(ls.bio) || (ls.bio === '?' && !D.biomesAt(o.t).length))
      && (!q || [o.name, o.sub, o.notes, o.id, o.era, gxs(o.t), ...o.custom.map(c => c.k + ' ' + c.v)].join(' ').toLowerCase().includes(q)));
    const subs = ls.cat === 'all' ? [] : (S.lists.subtypes[ls.cat] || []);
    const keepFocus = document.activeElement && document.activeElement.id === 'lq';
    const oldBody = el.querySelector('.body'); const keepScroll = oldBody ? oldBody.scrollTop : 0;
    el.innerHTML = `<div class="hd"><div style="display:flex;align-items:center;gap:8px"><div class="ttl" style="flex:1">Landmarks</div><button class="x" id="lclose" aria-label="Close list" style="width:36px">×</button></div>
      <div class="tabs">${[['all', 'All']].concat(CATS.map(c => [c, CAT_PLURAL[c]])).map(([k, l]) => `<button class="chip" data-cat="${k}" aria-pressed="${ls.cat === k}">${esc(l.toUpperCase())} ${k === 'all' ? S.landmarks.length : S.landmarks.filter(o => o.cat === k).length}</button>`).join('')}</div>
      <input class="in" id="lq" placeholder="Search name, notes, ID, X,Y…" value="${esc(ls.q)}" aria-label="Search landmarks">
      <div class="row" style="align-items:flex-end"><label class="fld">New landmark<select id="lnc">${CATS.map(c => `<option value="${c}"${c === (ls.cat === 'all' ? ls.newCat : ls.cat) ? ' selected' : ''}>${esc(CAT_LABEL[c])}</option>`).join('')}</select></label><button class="btn pri" id="lnew">+ ADD TO LIST</button></div>
      <div class="row">${subs.length ? `<label class="fld">Subtype<select id="lsub"><option value="">All</option>${subs.map(s => `<option${s === ls.sub ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></label>` : ''}<label class="fld">Biome<select id="lbio"><option value="">All</option>${S.biomes.map(b => `<option value="${b.id}"${b.id === ls.bio ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}<option value="?"${ls.bio === '?' ? ' selected' : ''}>Unknown</option></select></label><label class="fld">Status<select id="lst"><option value="">All</option><option value="on"${ls.st === 'on' ? ' selected' : ''}>On map</option><option value="off"${ls.st === 'off' ? ' selected' : ''}>Not placed</option>${V.cond ? `<option value="active"${ls.st === 'active' ? ' selected' : ''}>Active in preview</option>` : ''}</select></label></div>
      <div class="help" style="display:flex;gap:14px;align-items:center;flex-wrap:wrap"><span style="display:flex;gap:6px;align-items:center">${statusDot({ t: 1 })}On the map</span><span style="display:flex;gap:6px;align-items:center">${statusDot({})}Not placed yet (${S.landmarks.filter(o => !o.t).length})</span></div></div>
      <div class="body">${rows.length ? `<table><thead><tr><th></th><th>Name</th><th>Subtype</th><th>Biome</th><th style="text-align:right">X,Y</th></tr></thead><tbody>${rows.map(o => `<tr class="it${(V.sel && V.sel.id === o.id) || ls.hi === o.id ? ' on' : ''}" data-id="${o.id}" tabindex="0"><td><div style="display:flex;gap:6px;align-items:center">${statusDot(o)}${badgeSVG(o.cat, 22, iconIdx(o))}</div></td><td>${esc(o.name)}<div class="mono" style="color:var(--mu);font-size:11px">${o.id}</div></td><td>${esc(o.sub)}</td><td>${esc(D.biomeNames(o.t))}</td><td class="n">${o.t ? gxs(o.t) : '<span style="color:#F2C14E">not placed</span>'}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No landmarks match. Clear the search or pick another tab.</div>'}</div>`;
    $('lclose').onclick = closeList;
    el.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { ls.cat = b.dataset.cat; ls.sub = ''; renderList(); });
    const lq = $('lq'); lq.oninput = () => { ls.q = lq.value; renderList(); };
    if (keepFocus) { lq.focus(); lq.setSelectionRange(lq.value.length, lq.value.length); }
    const lsub = $('lsub'); if (lsub) lsub.onchange = () => { ls.sub = lsub.value; renderList(); };
    $('lbio').onchange = () => { ls.bio = $('lbio').value; renderList(); };
    $('lst').onchange = () => { ls.st = $('lst').value; renderList(); };
    $('lnc').onchange = () => { ls.newCat = $('lnc').value; };
    $('lnew').onclick = () => {
      const cat = $('lnc').value; ls.newCat = cat; let o;
      H.commit(() => { o = newLandmark(cat, null); S.landmarks.push(o); });
      ls.hi = o.id; if (ls.cat !== 'all' && ls.cat !== cat) ls.cat = cat; if (ls.st === 'on') ls.st = '';
      V.sel = { type: 'landmark', id: o.id }; refresh(); renderList(true);
      toast('Added to the list. Fill in its details, then use PLACE ON MAP when you’re ready.');
      setTimeout(() => { const inp = document.querySelector('#insp input'); if (inp) { inp.focus(); inp.select(); } });
    };
    el.querySelectorAll('tr.it').forEach(tr => {
      const go = () => { const o = S.landmarks.find(l => l.id === tr.dataset.id); if (!o) return; ls.hi = o.id; V.sel = { type: 'landmark', id: o.id }; if (o.t) T.panTo(G.center(o.t.c, o.t.r), 2); refresh(); };
      tr.onclick = go; tr.onkeydown = e => { if (e.key === 'Enter') go(); };
    });
    const nb = el.querySelector('.body'); if (nb) nb.scrollTop = keepScroll;
    if (scroll && ls.hi) { const tr = el.querySelector(`tr[data-id="${ls.hi}"]`); if (tr) tr.scrollIntoView({ block: 'center' }); }
  }

  /* ---------- map health check ---------- */
  function healthGroups() {
    D.ensure();
    const groups = [];
    const add = (key, title, help, items) => { if (items.length) groups.push({ key, title, help, items }); };
    const lmGo = o => () => { closeModal(); V.sel = { type: 'landmark', id: o.id }; if (o.t) T.panTo(G.center(o.t.c, o.t.r), 1.5); refresh(); };
    const shapeGo = (type, o, pts) => () => { closeModal(); V.sel = { type, id: o.id }; if (pts && pts.length) T.panTo(G.centroid(pts), 0.8); refresh(); };
    const basics = [];
    if (!S.boundary) basics.push({ label: 'No map boundary drawn yet', act: 'DRAW', go: () => { closeModal(); T.setTool('boundary'); } });
    let unk = 0, inside = 0; for (let i = 0; i < D.inB.length; i++) if (D.inB[i]) { inside++; if (!D.bio[i] && !D.wat[i]) unk++; }
    if (unk) basics.push({ label: `${unk.toLocaleString()} tiles ${S.boundary ? 'inside the boundary' : 'on the map'} have no biome (${Math.round(unk / inside * 100)}%)`, act: 'SHOW', go: () => { closeModal(); LAY.unknown = true; LAY.biomes = true; layers(); T.fit(); } });
    add('basics', 'Map basics', 'Boundary and unknown (gray “?”) tiles.', basics);
    add('unplaced', 'Landmarks not placed yet', 'They are in the list but not on the map.', S.landmarks.filter(o => !o.t).map(o => ({ cat: o.cat, idx: iconIdx(o), label: o.name, act: 'OPEN', go: lmGo(o) })));
    if (S.boundary) add('outside', 'Landmarks outside the boundary', 'Their icon tile is outside the playable area.', S.landmarks.filter(o => o.t && D.inGrid(o.t.c, o.t.r) && !D.inB[D.idx(o.t.c, o.t.r)]).map(o => ({ cat: o.cat, idx: iconIdx(o), label: o.name + ' · ' + gxs(o.t), act: 'GO TO', go: lmGo(o) })));
    const missing = [];
    for (const o of S.landmarks) {
      const m = [];
      if (/^New /.test(o.name)) m.push('name');
      if (!o.sub) m.push('subtype');
      if (o.cat === 'fish' && !o.fish.seasons.length && !o.fish.times.length && !o.fish.weather.length) m.push('spawn conditions');
      if (o.cat === 'flower' && !(o.bloom || []).length) m.push('bloom seasons');
      if (o.cat === 'crop' && !((o.crop || {}).plant || []).length && !((o.crop || {}).harvest || []).length) m.push('planting / harvest seasons');
      if (o.cat === 'animal') { if (!SEASONS.some(s => o.seasons[s].beh)) m.push('seasonal behaviour'); if (!SEASONS.some(s => o.seasons[s].pts)) m.push('roaming ranges'); }
      if ((o.cat === 'civ' || o.cat === 'arch') && !o.era) m.push('era');
      if (m.length) missing.push({ cat: o.cat, idx: iconIdx(o), label: o.name + ' · missing ' + m.join(', '), act: 'FILL IN', go: lmGo(o) });
    }
    add('details', 'Landmarks missing details', 'Empty fields that the exports would leave blank.', missing);
    add('biomes', 'Biomes with placeholder names', '', S.biomes.filter(b => /^Biome \d+$/.test(b.name)).map(b => ({ sw: b.color, label: b.name, act: 'RENAME', go: shapeGo('biome', b, b.pts) })));
    add('zones', 'Transition zones without a nickname', 'Optional, but nicknames make the Excel sheet easier to read.', D.zones.filter(z => !S.zoneNames[z.key]).map(z => ({ label: D.zoneName(z.key) + ' · ' + z.tiles.length + (z.tiles.length === 1 ? ' tile' : ' tiles'), act: 'NAME', go: () => { closeModal(); V.sel = { type: 'biome', id: z.ids[0] }; T.panTo({ x: z.cx, y: z.cy }, 0.8); refresh(); } })));
    const wpts = w => w.cl || w.pts || [];
    add('water', 'Water without depth points', 'Shaded with its default step only.', S.water.filter(w => !S.depthPts.some(d => d.wid === w.id)).map(w => ({ label: w.name + ' (' + w.kind + ')', act: 'GO TO', go: shapeGo('water', w, wpts(w)) })));
    add('waternames', 'Water with placeholder names', '', S.water.filter(w => /^(Lake|Pond|River) \d+$/.test(w.name)).map(w => ({ label: w.name, act: 'RENAME', go: shapeGo('water', w, wpts(w)) })));
    add('tasks', 'Open tasks', 'From the Notes panel.', S.todos.filter(t => !t.done).map(t => ({ label: t.text + (t.who ? ' · ' + t.who : ''), act: 'OPEN', go: () => { closeModal(); openNotes(t.id); } })));
    return groups;
  }
  function healthCount() { try { return healthGroups().reduce((n, g) => n + g.items.length, 0); } catch (e) { return 0; } }
  function healthDialog() {
    const gs = healthGroups(); const n = gs.reduce((a, g) => a + g.items.length, 0);
    const body = n ? `<div class="help" style="font-size:14px">${n} loose end${n === 1 ? '' : 's'}. Click any item to jump to it.</div>` + gs.map(g => `<details class="hc"${g.items.length <= 8 ? ' open' : ''}><summary>${esc(g.title.toUpperCase())}<span class="badge">${g.items.length}</span></summary>${g.help ? `<div class="help" style="padding-bottom:6px">${esc(g.help)}</div>` : ''}${g.items.map((it, i) => `<button class="hc-item" data-g="${g.key}" data-i="${i}">${it.cat ? badgeSVG(it.cat, 20, it.idx) : it.sw ? `<span class="sw" style="background:${esc(it.sw)}"></span>` : ''}<span>${esc(it.label)}</span><span class="go">${esc(it.act)} →</span></button>`).join('')}</details>`).join('')
      : '<div class="help" style="font-size:15px">Nothing to fix. Every tile has a biome, every landmark is placed and filled in, and there are no open tasks.</div>';
    openModal('MAP HEALTH CHECK', body, `<button class="btn pri" id="hcDone">DONE</button>`);
    $('hcDone').onclick = closeModal;
    document.querySelectorAll('.hc-item').forEach(b => b.onclick = () => { const g = gs.find(x => x.key === b.dataset.g); g.items[+b.dataset.i].go(); });
  }

  /* ---------- condition preview ---------- */
  let condMin = false;
  function condCard() {
    const el = $('condcard'), c = V.cond;
    $('btnCond').setAttribute('aria-pressed', !!c);
    if (!c) { el.style.display = 'none'; return; }
    const chipRow = (key, vals, cur, label) => `<div class="chips">${[['any', 'ANY']].concat(vals.map(v => [v, (label ? label(v) : v).toUpperCase()])).map(([v, l]) => `<button class="chip" data-ck="${key}" data-cv="${esc(v)}" aria-pressed="${cur === v}">${esc(l)}</button>`).join('')}</div>`;
    const by = cat => S.landmarks.filter(o => o.cat === cat && o.t);
    const on = arr => arr.filter(o => lmCondition(o, c).state === 'on');
    const fish = by('fish'), fl = by('flower'), cr = by('crop'), an = by('animal');
    const crOn = on(cr); const plant = crOn.filter(o => /PLANT/.test(lmCondition(o, c).tag)).length, harvest = crOn.filter(o => /HARVEST/.test(lmCondition(o, c).tag)).length;
    const roaming = c.season === 'any' ? 0 : an.filter(o => o.seasons[c.season] && o.seasons[c.season].pts).length;
    const sumLine = [c.season === 'any' ? 'Any season' : SEASON_LABEL[c.season], c.time === 'any' ? 'any time' : c.time, c.weather === 'any' ? 'any weather' : c.weather].join(' · ');
    if (condMin) {
      el.innerHTML = `<div style="display:flex;align-items:center;gap:8px"><div style="flex:1"><div class="sec" style="font-size:11px">Condition preview</div><div style="font-size:13px">${esc(sumLine)} · ${on(fish).length}/${fish.length} fish · ${on(fl).length}/${fl.length} in bloom</div></div><button class="mini" id="condMax">EXPAND</button><button class="x" id="condX" aria-label="Close preview" style="width:30px">×</button></div>`;
      el.style.display = 'flex'; el.style.width = 'auto';
      $('condMax').onclick = () => { condMin = false; condCard(); };
      $('condX').onclick = () => { V.cond = null; condCard(); requestDraw(); if (listState.open) renderList(); };
      return;
    }
    el.style.width = 'min(470px,calc(100% - 24px))';
    el.innerHTML = `<div style="display:flex;align-items:center;gap:8px"><div class="sec" style="flex:1">Condition preview</div><button class="mini" id="condMin">MINIMIZE</button><button class="x" id="condX" aria-label="Close preview" style="width:30px">×</button></div>
      <div class="sec" style="font-size:11px">Season</div>${chipRow('season', SEASONS, c.season, s => SEASON_LABEL[s])}
      <div class="sec" style="font-size:11px">Time of day <span style="text-transform:none;letter-spacing:0;font-family:Inter">(fish only)</span></div>${chipRow('time', S.lists.times, c.time)}
      <div class="sec" style="font-size:11px">Weather <span style="text-transform:none;letter-spacing:0;font-family:Inter">(fish only)</span></div>${chipRow('weather', S.lists.weather, c.weather)}
      <div class="kv" style="grid-template-columns:repeat(4,minmax(0,1fr));margin-top:4px"><div><span>Fish spawning</span>${on(fish).length} / ${fish.length}</div><div><span>Flowers in bloom</span>${on(fl).length} / ${fl.length}</div><div><span>Crops</span>${c.season === 'any' ? cr.length : (plant + ' plant · ' + harvest + ' harvest')}</div><div><span>Herds roaming</span>${c.season === 'any' ? '—' : roaming + ' / ' + an.length}</div></div>
      <div class="help" style="font-size:11.5px">Bright = active now. Faded = not active. Towers, satellites and ruins don't change, so they're dimmed. A landmark with nothing set counts as always active.</div>`;
    el.style.display = 'flex';
    $('condMin').onclick = () => { condMin = true; condCard(); };
    $('condX').onclick = () => { V.cond = null; condCard(); requestDraw(); if (listState.open) renderList(); };
    el.querySelectorAll('[data-ck]').forEach(b => b.onclick = () => { V.cond[b.dataset.ck] = b.dataset.cv; condCard(); requestDraw(); if (listState.open) renderList(); });
  }

  /* ---------- notes & to-do panel ---------- */
  const notesState = { open: false, filter: 'all', hi: null };
  function openNotes(hi) { notesState.open = true; notesState.hi = typeof hi === 'string' ? hi : null; if (notesState.hi) { const td = S.todos.find(t => t.id === notesState.hi); if (td && td.done && notesState.filter === 'open') notesState.filter = 'all'; if (td && !td.done && notesState.filter === 'done') notesState.filter = 'all'; } renderNotes(true); }
  const PIN_SVG = '<svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true" style="vertical-align:-1px"><path d="M2 11V1l8 3-8 3" fill="#F2C14E" stroke="#F2C14E" stroke-width="1.2" stroke-linejoin="round"/></svg>';
  function closeNotes() { notesState.open = false; $('notes').classList.remove('open'); }
  function renderNotes(scrollHi) {
    const el = $('notes'); el.classList.add('open');
    const f = notesState.filter, all = S.todos;
    const items = all.filter(t => f === 'all' || (f === 'open' ? !t.done : t.done));
    const openN = all.filter(t => !t.done).length, doneN = all.length - openN;
    const ae = document.activeElement; const focusId = ae && el.contains(ae) ? ae.id : null;
    const bodyEl = el.querySelector('.body'); const keep = bodyEl ? bodyEl.scrollTop : 0;
    el.innerHTML = `<div class="hd"><div class="ttl" style="flex:1">Notes &amp; to-do</div><button class="x" id="nclose" aria-label="Close notes" style="width:36px">×</button></div>
      <div class="body">
        <div class="sec" style="margin:0">To-do · ${openN} open${doneN ? ', ' + doneN + ' done' : ''}</div>
        <div class="row" style="flex-wrap:nowrap"><input class="in" id="tdText" placeholder="Add a task…" aria-label="New task"><input class="in" id="tdWho" placeholder="Who (optional)" aria-label="Who" style="width:130px;flex:none"><button class="btn pri" id="tdAdd" style="flex:none">ADD</button></div>
        <div class="chips">${[['all', 'All ' + all.length], ['open', 'Open ' + openN], ['done', 'Done ' + doneN]].map(([k, l]) => `<button class="chip" data-nf="${k}" aria-pressed="${f === k}">${esc(l.toUpperCase())}</button>`).join('')}${doneN ? '<button class="mini" id="tdClear" style="margin-left:auto">CLEAR DONE</button>' : ''}</div>
        <div>${items.length ? items.map(t => `<div class="todo${t.done ? ' done' : ''}${notesState.hi === t.id ? ' hi' : ''}" data-id="${t.id}"><input type="checkbox" ${t.done ? 'checked' : ''} aria-label="Done"><div><textarea class="tt" rows="1" aria-label="Task">${esc(t.text)}</textarea><div class="mono" style="color:var(--mu);font-size:10.5px;padding-left:7px">${esc(t.added || '')}${t.doneOn ? ' · done ' + esc(t.doneOn) : ''} · ${t.pin ? `<button class="lnk" data-go title="Show on map">${PIN_SVG} ${esc(pinLabel(t))}</button> <button class="lnk" data-unpin>unpin</button>` : `<button class="lnk" data-pin>${PIN_SVG} pin to map</button>`}</div></div><input type="text" class="who" value="${esc(t.who || '')}" placeholder="Who" aria-label="Who"><button class="x" aria-label="Delete task">×</button></div>`).join('') : `<div class="empty" style="padding:10px 0">${all.length ? 'Nothing in this view.' : 'No tasks yet. Type one above and press Enter.'}</div>`}</div>
        <div class="sec" style="margin:8px 0 0">Notes</div>
        <textarea id="notesText" aria-label="Notes" placeholder="Longer notes for yourself or whoever works on the map next: lore, open questions, decisions, hand-off notes…">${esc(S.notes || '')}</textarea>
        <div class="help">${S.notesEdited ? 'Last edited ' + esc(S.notesEdited) + '. ' : ''}Notes and tasks are saved with the map: in autosave, in the project file and as a Notes sheet in the Excel export.</div>
      </div>`;
    const nb = el.querySelector('.body'); nb.scrollTop = keep;
    if (scrollHi && notesState.hi) { const r = el.querySelector(`.todo[data-id="${notesState.hi}"]`); if (r) r.scrollIntoView({ block: 'center' }); }
    $('nclose').onclick = closeNotes;
    const add = () => { const tx = $('tdText').value.trim(); if (!tx) { $('tdText').focus(); return; } const who = $('tdWho').value.trim(); H.commit(() => S.todos.push({ id: newId('td'), text: tx, who, done: false, added: new Date().toLocaleDateString() })); notesState.lastWho = who; renderNotes(); $('tdText').focus(); };
    $('tdAdd').onclick = add; $('tdText').onkeydown = e => { if (e.key === 'Enter') add(); };
    if (notesState.lastWho) $('tdWho').value = notesState.lastWho;
    el.querySelectorAll('[data-nf]').forEach(b => b.onclick = () => { notesState.filter = b.dataset.nf; renderNotes(); });
    const clr = $('tdClear'); if (clr) clr.onclick = () => H.commit(() => { S.todos = S.todos.filter(t => !t.done); });
    el.querySelectorAll('.todo').forEach(row => {
      const t = S.todos.find(x => x.id === row.dataset.id); if (!t) return;
      const [cb, tt, who, del] = [row.querySelector('[type=checkbox]'), row.querySelector('.tt'), row.querySelector('.who'), row.querySelector('.x')];
      cb.onchange = () => H.commit(() => { t.done = cb.checked; t.doneOn = cb.checked ? new Date().toLocaleDateString() : ''; });
      tt.onchange = () => { const v = tt.value.trim(); if (v) H.commit(() => { t.text = v; }); else tt.value = t.text; };
      tt.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); tt.blur(); } };
      const fit = () => { tt.style.height = 'auto'; tt.style.height = tt.scrollHeight + 2 + 'px'; }; tt.oninput = fit; requestAnimationFrame(fit);
      who.onchange = () => H.commit(() => { t.who = who.value.trim(); });
      del.onclick = () => H.commit(() => { S.todos = S.todos.filter(x => x.id !== t.id); });
      const go = row.querySelector('[data-go]'); if (go) go.onclick = () => { const p = pinTile(t); if (!p) { toast('That landmark is not on the map.'); return; } T.panTo(G.center(p.c, p.r), 1.5); if (t.pin.lm) { V.sel = { type: 'landmark', id: t.pin.lm }; refresh(); } };
      const up = row.querySelector('[data-unpin]'); if (up) up.onclick = () => H.commit(() => { t.pin = null; });
      const pn = row.querySelector('[data-pin]'); if (pn) pn.onclick = () => {
        toast('Click a tile to pin “' + t.text.slice(0, 40) + '”. Esc cancels.');
        V.pick = tile => { if (!D.inGrid(tile.c, tile.r)) { toast('That is outside the grid.'); return; } H.commit(() => { t.pin = { c: tile.c, r: tile.r }; }); toast('Pinned at ' + gxs(tile) + '.'); };
      };
    });
    const ta = $('notesText');
    ta.onchange = () => H.commit(() => { S.notes = ta.value; S.notesEdited = new Date().toLocaleString(); });
    if (focusId && $(focusId)) $(focusId).focus();
  }

  /* ---------- tooltip, status, toast ---------- */
  function tip() {
    const el = $('tip'); const h = V.hover;
    if (!h || V.drag) { el.style.display = 'none'; return; }
    const lm = V.hoverLm && S.landmarks.find(l => l.id === V.hoverLm);
    let html = '';
    if (V.hoverFlagIds) html += V.hoverFlagIds.map(id => S.todos.find(t => t.id === id)).filter(Boolean).map(t => `<div class="b" style="color:#F2C14E;white-space:normal;max-width:280px">☐ ${esc(t.text)}${t.who ? ' <span style="color:var(--mu)">· ' + esc(t.who) + '</span>' : ''}</div>`).join('') + '<div style="color:var(--mu)">Click to open in Notes</div>';
    if (lm) html = `<div class="b" style="color:${CAT_COL[lm.cat]}">${esc(lm.name)}</div>${esc(CAT_LABEL[lm.cat])} · ${esc(lm.sub)}<br>`;
    const ws = D.waterAt(h).map(id => (S.water.find(w => w.id === id) || {}).name).filter(Boolean);
    html += `HEX ${gxs(h)} · ${esc(D.biomeNames(h))}${ws.length ? ' · ' + esc(ws.join(', ')) : ''}`;
    if (V.cursor && V.cursor.kind) html += `<br><span style="color:#C792EA">SNAP · ${esc(V.cursor.kind.toUpperCase())}</span>`;
    el.innerHTML = html; el.style.display = 'block';
    const st = $('stage').getBoundingClientRect(); let x = V.mouse.x + 16, y = V.mouse.y + 16;
    if (x + el.offsetWidth > st.width - 8) x = V.mouse.x - el.offsetWidth - 12; if (y + el.offsetHeight > st.height - 8) y = V.mouse.y - el.offsetHeight - 12;
    el.style.left = x + 'px'; el.style.top = y + 'px';
  }
  function status() {
    const z = Math.round(V.cam.z * 100); $('zoomlbl').textContent = z + '%';
    const h = V.hover;
    $('status').innerHTML = `<span><b>${h ? 'HEX ' + gxs(h) : 'HEX —'}</b></span><span>${h ? esc(D.biomeNames(h).toUpperCase()) : ''}</span><span>ZOOM ${z}%</span><span>LABELS: ${LAY.coords ? (V.cam.z >= 3 ? 'ALL' : 'ON HOVER (ALL AT 300%)') : 'OFF'}</span><span>${(S.cols * S.rows).toLocaleString()} TILES · 0,0 = COL ${S.origin.c} ROW ${S.origin.r}</span><span>${lastSaved ? 'AUTOSAVED ' + lastSaved.toTimeString().slice(0, 5) : 'NOT AUTOSAVED'}</span><span>${typeof Backup !== 'undefined' ? Backup.label() : ''}</span>`;
  }
  function toast(msg) { const el = $('toast'); el.textContent = msg; el.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => { el.style.display = 'none'; }, 3800); }

  /* ---------- modal + menus ---------- */
  function openModal(title, body, foot) { $('mTitle').textContent = title; $('mBody').innerHTML = body; $('mFoot').innerHTML = foot || ''; $('modal').classList.add('open'); }
  function closeModal() { $('modal').classList.remove('open'); }
  const modalOpen = () => $('modal').classList.contains('open');
  function confirmDlg(title, msg, okLabel, onOk) {
    openModal(title, `<div class="help" style="font-size:14px">${msg}</div>`, `<button class="btn" id="cNo">CANCEL</button><button class="btn pri" id="cOk">${esc(okLabel)}</button>`);
    $('cNo').onclick = closeModal; $('cOk').onclick = () => { closeModal(); onOk(); };
  }
  function menu(id, anchor, items) {
    const m = $(id); m.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : `<button data-i="${i}">${esc(it[0])}</button>`).join('');
    const r = anchor.getBoundingClientRect(); m.style.top = (r.bottom + 4) + 'px'; m.style.left = Math.max(8, Math.min(window.innerWidth - 250, r.right - 240)) + 'px';
    m.classList.add('open');
    m.querySelectorAll('button').forEach(b => b.onclick = () => { m.classList.remove('open'); items[+b.dataset.i][1](); });
    setTimeout(() => { const off = e => { if (!m.contains(e.target)) { m.classList.remove('open'); document.removeEventListener('pointerdown', off); } }; document.addEventListener('pointerdown', off); });
  }

  /* ---------- grid & origin dialog ---------- */
  function gridDialog() {
    openModal('GRID & ORIGIN', `<div class="cols2"><div style="display:flex;flex-direction:column;gap:12px">
      <div class="sec">Grid size</div>
      <div class="row"><label class="fld">Columns<input class="in" type="number" id="gC" min="4" max="400" value="${S.cols}"></label><label class="fld">Rows<input class="in" type="number" id="gR" min="4" max="400" value="${S.rows}"></label></div>
      <div class="help">Changing these adds or removes tiles on the right and bottom edges.</div>
      <div class="sec">Add tiles to one side</div>
      <div class="row"><label class="fld">Add<input class="in" type="number" id="gN" min="1" max="200" value="10"></label><label class="fld">Side<select class="in" id="gS"><option>Right</option><option>Left</option><option>Bottom</option><option>Top</option></select></label><button class="btn" id="gAdd">ADD</button></div>
      <div class="help">Rows added to the top go in pairs, so 0,0 stays on an even row and the numbers keep matching Godot.</div>
      <div class="sec">Godot TileSet</div>
      <table class="t"><tr><td>Tile shape</td><td>Hexagon</td></tr><tr><td>Tile layout</td><td>Stacked</td></tr><tr><td>Tile offset axis</td><td>Horizontal (point on top)</td></tr></table>
      <div class="sec">Export tile sizes</div><table class="t"><tr><th>Width</th><th>Height</th></tr><tr><td>32 px</td><td>37 px</td></tr><tr><td>64 px</td><td>74 px</td></tr><tr><td>128 px</td><td>148 px</td></tr></table>
      </div><div style="display:flex;flex-direction:column;gap:12px">
      <div class="sec">Origin (0,0)</div>
      <div class="help">Tiles left of or above 0,0 get negative numbers, the same as Godot. 0,0 must be on an even grid row.</div>
      <div class="row"><label class="fld">Grid column<input class="in" type="number" id="oC" min="0" value="${S.origin.c}"></label><label class="fld">Grid row (even)<input class="in" type="number" id="oR" min="0" step="2" value="${S.origin.r}"></label></div>
      <div id="oMsg"></div>
      <div class="btns"><button class="btn" id="oPick">PICK ON MAP</button><button class="btn pri" id="oSet">SET ORIGIN</button></div>
      <table class="t"><tr><td>X range</td><td class="mono">${-S.origin.c} … ${S.cols - 1 - S.origin.c}</td></tr><tr><td>Y range</td><td class="mono">${-S.origin.r} … ${S.rows - 1 - S.origin.r}</td></tr></table>
      </div></div>`, `<button class="btn pri" id="gDone">DONE</button>`);
    $('gDone').onclick = closeModal;
    const applySize = () => { const c = Math.max(4, Math.min(400, $('gC').value | 0)), r = Math.max(4, Math.min(400, $('gR').value | 0)); if (c === S.cols && r === S.rows) return; H.commit(() => { S.cols = c; S.rows = r; if (S.origin.c >= c) S.origin.c = c - 1; if (S.origin.r >= r) S.origin.r = (r - 1) & ~1; }); gridDialog(); };
    $('gC').onchange = applySize; $('gR').onchange = applySize;
    $('gAdd').onclick = () => {
      let n = Math.max(1, Math.min(200, $('gN').value | 0)); const side = $('gS').value;
      if (side === 'Top' && n % 2) { n += 1; toast('Added ' + n + ' rows: rows on top are added in pairs.'); }
      H.commit(() => {
        if (side === 'Right') S.cols += n; else if (side === 'Bottom') S.rows += n;
        else { const dc = side === 'Left' ? n : 0, dr = side === 'Top' ? n : 0; shiftAll(dc, dr); if (dc) S.cols += n; if (dr) S.rows += n; }
      });
      V.cam.x += side === 'Left' ? n * G.TW : 0; V.cam.y += side === 'Top' ? n * G.RS : 0;
      gridDialog();
    };
    const setO = (c, r) => {
      if (r % 2) { $('oMsg').innerHTML = `<div class="err">Row ${r} is odd. Pick an even row so the row offsets match Godot (rows ${r - 1} or ${r + 1}).</div>`; return false; }
      if (c < 0 || r < 0 || c >= S.cols || r >= S.rows) { $('oMsg').innerHTML = '<div class="err">That tile is outside the grid.</div>'; return false; }
      H.commit(() => { S.origin = { c, r }; }); gridDialog(); return true;
    };
    $('oSet').onclick = () => setO($('oC').value | 0, $('oR').value | 0);
    $('oPick').onclick = () => { closeModal(); toast('Click a tile on an even row to make it 0,0.'); const pick = t => { if (t.r % 2) { toast('That row is odd. Pick a tile one row up or down.'); V.pick = pick; return; } if (D.inGrid(t.c, t.r)) { H.commit(() => { S.origin = { c: t.c, r: t.r }; }); toast('0,0 is now grid column ' + t.c + ', row ' + t.r + '.'); } }; V.pick = pick; };
  }
  function shiftAll(dc, dr) {
    const dx = dc * G.TW, dy = dr * G.RS; const mv = p => { p.x += dx; p.y += dy; };
    if (S.boundary) S.boundary.forEach(mv);
    S.biomes.forEach(b => b.pts.forEach(mv));
    S.water.forEach(w => { (w.pts || []).forEach(mv); (w.cl || []).forEach(mv); });
    S.depthPts.forEach(mv);
    (S.todos || []).forEach(td => { if (td.pin && !td.pin.lm) { td.pin.c += dc; td.pin.r += dr; } });
    S.landmarks.forEach(o => { if (o.t) { o.t.c += dc; o.t.r += dr; } if (o.pts) o.pts.forEach(mv); SEASONS.forEach(s => { if (o.seasons[s].pts) o.seasons[s].pts.forEach(mv); }); });
    S.origin.c += dc; S.origin.r += dr;
  }

  /* ---------- lists & depth steps dialog ---------- */
  function listsDialog(tab) {
    const tabs = [['cats', 'Landmark types'], ['subtypes', 'Subtypes & icons'], ['times', 'Times of day'], ['weather', 'Weather'], ['eras', 'Eras'], ['steps', 'Depth steps']];
    let cat = listsDialog.cat || 'animal';
    const render = () => {
      let body = `<div class="tabs2">${tabs.map(([k, l]) => `<button class="chip" data-tab="${k}" aria-pressed="${k === tab}">${esc(l.toUpperCase())}</button>`).join('')}</div>`;
      if (tab === 'cats') {
        body += `<div class="help">Rename any landmark type. The name is used everywhere: the tool, the list, the panel and the exports. Leave a box empty to go back to the built-in name. Exports still include the built-in type key (such as <span class="mono">animal</span>) so Godot code keeps working.</div><div class="ledit cats" id="led"><div class="mono" style="color:var(--mu);font-size:11px"><span></span><span>NAME</span><span>PLURAL (TABS, LISTS)</span><span></span></div>${CATS.map(c => `<div>${badgeSVG(c, 28, 0)}<input type="text" data-one="${c}" value="${esc(((S.catNames || {})[c] || {}).one || '')}" placeholder="${esc(DEF_LABEL[c])}" aria-label="${esc(DEF_LABEL[c])} name"><input type="text" data-many="${c}" value="${esc(((S.catNames || {})[c] || {}).many || '')}" placeholder="${esc(DEF_PLURAL[c])}" aria-label="${esc(DEF_LABEL[c])} plural"><button class="x" data-reset="${c}" title="Use the built-in name">RESET</button></div>`).join('')}</div>`;
      } else if (tab === 'steps') {
        body += `<div class="help">Water is shaded in steps. Say what each step means in the game.</div><div class="ledit steps2" id="led">${S.depthSteps.map((s, i) => `<div><span class="mono" style="align-self:center;text-align:center">${i + 1}</span><input type="text" value="${esc(s.label)}" data-i="${i}" aria-label="Step ${i + 1} meaning"><input type="color" value="${esc(s.color)}" data-c="${i}" aria-label="Step ${i + 1} colour"><button class="x" data-del="${i}" aria-label="Remove step">×</button></div>`).join('')}</div><button class="btn dash" id="ladd">+ ADD STEP</button>`;
      } else {
        let arr = tab === 'subtypes' ? S.lists.subtypes[cat] : S.lists[tab];
        if (tab === 'subtypes') body += `<div class="chips">${CATS.map(c => `<button class="chip" data-sc="${c}" aria-pressed="${c === cat}">${esc(CAT_LABEL[c].toUpperCase())}</button>`).join('')}</div>`;
        const subs = tab === 'subtypes', icm = subs ? (S.lists.subIcons[cat] = S.lists.subIcons[cat] || {}) : null;
        body += `<div class="help">${tab === 'eras' ? 'Oldest first. Ancient civilization and archaeology sites pick their era from this list.' : subs ? 'Pick one of the 5 symbols for each subtype. Landmarks with that subtype use it on the map and in the list. Renaming a subtype also renames it on every landmark that uses it.' : 'Renaming an item also renames it on every landmark that uses it.'}</div><div class="ledit${subs ? ' subs' : ''}" id="led">${arr.map((v, i) => `<div><input type="text" value="${esc(v)}" data-i="${i}" aria-label="Item ${i + 1}">${subs ? `<div class="ipick" role="radiogroup" aria-label="Symbol for ${esc(v)}">${GLYPHS[cat].map((g, k) => `<button class="x" data-ic="${i}" data-k="${k}" role="radio" aria-checked="${(icm[v] || 0) === k}" aria-pressed="${(icm[v] || 0) === k}" title="${esc(g[0])}">${badgeSVG(cat, 26, k)}</button>`).join('')}</div>` : ''}<button class="x" data-up="${i}" aria-label="Move up">↑</button><button class="x" data-dn="${i}" aria-label="Move down">↓</button><button class="x" data-del="${i}" aria-label="Remove">×</button></div>`).join('')}</div><button class="btn dash" id="ladd">+ ADD</button>`;
      }
      openModal('LISTS, TYPES & DEPTH STEPS', body, `<button class="btn pri" id="lDone">DONE</button>`);
      $('lDone').onclick = () => { closeModal(); refresh(); };
      document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
      document.querySelectorAll('[data-sc]').forEach(b => b.onclick = () => { cat = listsDialog.cat = b.dataset.sc; render(); });
      const led = $('led');
      if (tab === 'cats') {
        const setName = (c, key, v) => H.commit(() => { S.catNames = S.catNames || {}; const o = Object.assign({}, S.catNames[c]); o[key] = v.trim(); if (!o.one && !o.many) delete S.catNames[c]; else S.catNames[c] = o; });
        led.querySelectorAll('[data-one]').forEach(inp => inp.onchange = () => setName(inp.dataset.one, 'one', inp.value));
        led.querySelectorAll('[data-many]').forEach(inp => inp.onchange = () => setName(inp.dataset.many, 'many', inp.value));
        led.querySelectorAll('[data-reset]').forEach(b => b.onclick = () => { H.commit(() => { if (S.catNames) delete S.catNames[b.dataset.reset]; }); render(); });
        return;
      }
      if (tab === 'steps') {
        led.querySelectorAll('[data-i]').forEach(inp => inp.onchange = () => H.commit(() => { S.depthSteps[+inp.dataset.i].label = inp.value; }));
        led.querySelectorAll('[data-c]').forEach(inp => inp.onchange = () => H.commit(() => { S.depthSteps[+inp.dataset.c].color = inp.value; }));
        led.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { if (S.depthSteps.length <= 1) return; H.commit(() => { const i = +b.dataset.del; S.depthSteps.splice(i, 1); const n = S.depthSteps.length; S.depthPts.forEach(d => { if (d.step > i + 1) d.step--; d.step = Math.min(d.step, n); }); S.water.forEach(w => { if (w.defStep > i + 1) w.defStep--; w.defStep = Math.min(w.defStep || 1, n); }); }); render(); });
        $('ladd').onclick = () => { H.commit(() => S.depthSteps.push({ label: 'Step ' + (S.depthSteps.length + 1), color: '#082448' })); render(); };
        return;
      }
      const get = () => tab === 'subtypes' ? S.lists.subtypes[cat] : S.lists[tab];
      const rename = (oldV, newV) => S.landmarks.forEach(o => {
        if (tab === 'times') o.fish.times = o.fish.times.map(x => x === oldV ? newV : x);
        if (tab === 'weather') o.fish.weather = o.fish.weather.map(x => x === oldV ? newV : x);
        if (tab === 'eras' && o.era === oldV) o.era = newV;
        if (tab === 'subtypes' && o.cat === cat && o.sub === oldV) o.sub = newV;
      });
      led.querySelectorAll('[data-i]').forEach(inp => inp.onchange = () => { const i = +inp.dataset.i, v = inp.value.trim(); if (!v) return; H.commit(() => { const a = get(); rename(a[i], v); if (tab === 'subtypes') { const m = S.lists.subIcons[cat]; if (a[i] in m) { m[v] = m[a[i]]; delete m[a[i]]; } } a[i] = v; }); });
      led.querySelectorAll('[data-ic]').forEach(b => b.onclick = () => { const i = +b.dataset.ic, k = +b.dataset.k; H.commit(() => { S.lists.subIcons[cat][get()[i]] = k; }); render(); });
      led.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const i = +b.dataset.up; if (!i) return; H.commit(() => { const a = get(); [a[i - 1], a[i]] = [a[i], a[i - 1]]; }); render(); });
      led.querySelectorAll('[data-dn]').forEach(b => b.onclick = () => { const i = +b.dataset.dn; const a = get(); if (i >= a.length - 1) return; H.commit(() => { [a[i + 1], a[i]] = [a[i], a[i + 1]]; }); render(); });
      led.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { H.commit(() => { const gone = get().splice(+b.dataset.del, 1)[0]; if (tab === 'subtypes' && S.lists.subIcons[cat]) delete S.lists.subIcons[cat][gone]; }); render(); });
      $('ladd').onclick = () => { H.commit(() => { const a = get(); let n = 'New item', k = 2; while (a.includes(n)) n = 'New item ' + k++; a.push(n); }); render(); const ins = $('led').querySelectorAll('input'); if (ins.length) { ins[ins.length - 1].focus(); ins[ins.length - 1].select(); } };
    };
    render();
  }

  function init() {
    tools(); layers();
    $('mapname').addEventListener('change', () => H.commit(() => { S.name = $('mapname').value.trim() || 'Map'; }));
    $('btnUndo').onclick = () => H.doUndo(); $('btnRedo').onclick = () => H.doRedo();
    $('symC').onclick = () => H.commit(() => { S.symbol = 'circle'; }); $('symH').onclick = () => H.commit(() => { S.symbol = 'hex'; });
    $('btnList').onclick = () => listState.open ? closeList() : openList('all');
    $('btnNotes').onclick = () => notesState.open ? closeNotes() : openNotes();
    $('btnCheck').onclick = healthDialog;
    $('btnCond').onclick = () => { V.cond = V.cond ? null : { season: 'any', time: 'any', weather: 'any' }; condCard(); requestDraw(); if (listState.open) renderList(); };
    $('mClose').onclick = closeModal; $('modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal') closeModal(); });
    $('snC').onchange = e => { V.snapOpt.corner = e.target.checked; requestDraw(); };
    $('snM').onchange = e => { V.snapOpt.mid = e.target.checked; requestDraw(); };
    $('snX').onchange = e => { V.snapOpt.center = e.target.checked; requestDraw(); };
    $('btnFile').onclick = e => menu('menuFile', e.currentTarget, [
      ['Save project file (Ctrl+S)', IO.saveProject], ['Open project file…', () => $('fileProject').click()], '-',
      ['Import changes from Excel…', () => $('fileXlsx').click()], '-',
      ['Grid & origin…', gridDialog], ['Landmark types & icons…', () => listsDialog('cats')], ['Lists & depth steps…', () => listsDialog('times')], ['Notes & to-do', openNotes], ['Map health check…', healthDialog], '-',
      ['New blank map', () => confirmDlg('NEW BLANK MAP', 'This clears the current map. You can still undo it with Ctrl+Z, and the autosave will be replaced.', 'CLEAR MAP', () => { H.commit(() => { const keep = { lists: S.lists, depthSteps: S.depthSteps, symbol: S.symbol }; S = Object.assign(blankMap(), keep); }); V.sel = null; $('samplenote').style.display = 'none'; T.fit(); })],
      ['Load the sample map', () => confirmDlg('LOAD SAMPLE MAP', 'This replaces the current map with the sample. You can undo it with Ctrl+Z.', 'LOAD SAMPLE', () => { H.begin(); sampleMap(); H.end(); V.sel = null; T.fit(); })]
    ]);
    $('btnExport').onclick = e => menu('menuExport', e.currentTarget, [
      ['Excel workbook (.xlsx)', IO.exportXLSX], ['Godot data (.json)', IO.exportGodot], ['Image (.png)…', IO.pngDialog]
    ]);
    $('fileProject').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) IO.loadProject(f); };
    $('fileXlsx').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) IO.importXLSX(f); };
    const mq = window.matchMedia('(max-width:900px)'); const ib = $('btnInsp');
    const setM = () => { ib.style.display = mq.matches ? '' : 'none'; if (!mq.matches) $('insp').classList.remove('hide'); };
    mq.addEventListener('change', setM); setM(); ib.onclick = () => $('insp').classList.toggle('hide');
  }
  return { init, refresh, tools, layers, tip, status, toast, openNotes, openModal, closeModal, modalOpen, confirmDlg, openList, closeList, gridDialog, listsDialog, badgeSVG };
})();
