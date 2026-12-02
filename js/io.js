'use strict';
/* Saving, loading, Excel / Godot JSON / PNG export, Excel import. */
/* Backup reminder: autosave only lives in this browser, so nudge toward a project file. */
const Backup = (() => {
  const KEY = 'snakerat.hexmap.backup.v1', SNOOZE = 30 * 60e3, AFTER_SAVE = 30 * 60e3, NEVER_SAVED = 20 * 60e3;
  let st = { lastSave: null, edits: 0, firstEdit: null, snoozeUntil: 0 };
  try { st = Object.assign(st, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { }
  const put = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { } };
  function due() {
    const now = Date.now(); if (!st.edits || now < st.snoozeUntil) return false;
    if (!st.lastSave) return st.edits >= 25 || (st.firstEdit && now - st.firstEdit >= NEVER_SAVED);
    return now - st.lastSave >= AFTER_SAVE || st.edits >= 75;
  }
  const ago = ms => { const m = Math.round(ms / 60e3); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
  function show() {
    const el = document.getElementById('backup'); if (!el) return;
    if (!due()) { el.style.display = 'none'; return; }
    const msg = st.lastSave ? `Your last project file is ${ago(Date.now() - st.lastSave)} old, and you've made ${st.edits} change${st.edits === 1 ? '' : 's'} since.` : `You haven't saved a project file yet (${st.edits} change${st.edits === 1 ? '' : 's'} so far).`;
    el.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F2C14E" stroke-width="2" aria-hidden="true" style="flex:none"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg><div style="flex:1"><b>Back up your map.</b> ${msg} Autosave only lives in this browser.</div><button class="btn pri" id="bkSave">SAVE PROJECT FILE</button><button class="btn" id="bkLater">LATER</button>`;
    el.style.display = 'flex'; const sn = document.getElementById('samplenote'); if (sn) sn.style.display = 'none';
    document.getElementById('bkSave').onclick = () => IO.saveProject();
    document.getElementById('bkLater').onclick = () => { st.snoozeUntil = Date.now() + SNOOZE; put(); show(); UI.toast('I’ll remind you again in 30 minutes.'); };
  }
  return {
    edited() { st.edits++; if (!st.firstEdit) st.firstEdit = Date.now(); put(); show(); },
    saved() { st.lastSave = Date.now(); st.edits = 0; st.firstEdit = null; st.snoozeUntil = 0; put(); show(); if (typeof UI !== 'undefined') UI.status(); },
    show,
    label() { return st.lastSave ? 'FILE SAVED ' + new Date(st.lastSave).toTimeString().slice(0, 5) + (st.edits ? ' · ' + st.edits + (st.edits === 1 ? ' CHANGE' : ' CHANGES') + ' SINCE' : '') : 'NO PROJECT FILE SAVED YET'; }
  };
})();
setInterval(() => Backup.show(), 60e3);
const IO = (() => {
  let DL = null;
  try { if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { DL = d; }).catch(() => { }); } catch (e) { }
  const fname = (ext) => (S.name || 'map').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') + ext;
  async function save(filename, data) {
    if (DL) {
      try { await DL.save({ filename, data }); UI.toast('Saved ' + filename); return true; }
      catch (e) { const c = e && e.code; if (c === 'declined') UI.toast('Download cancelled.'); else if (c === 'rate_limited') UI.toast('Another download is waiting for your answer.'); else UI.toast('Could not save the file here (' + (c || 'error') + '). Try opening the editor in a browser.'); return false; }
    }
    try {
      const blob = data instanceof Blob ? data : new Blob([data]); const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      UI.toast('Saved ' + filename); return true;
    } catch (e) { UI.toast('Downloads are not available in this view.'); return false; }
  }
  /* ---- project file ---- */
  const saveProject = async () => { const ok = await save(fname('.hexmap.json'), JSON.stringify(S)); if (ok) Backup.saved(); return ok; };
  function loadProject(file) {
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const m = JSON.parse(fr.result); if (!m || m.v !== 1 || !Array.isArray(m.biomes)) throw new Error('bad');
        H.begin(); S = upgrade(m); H.end(); Backup.saved(); V.sel = null; document.getElementById('samplenote').style.display = 'none'; T.fit(); UI.toast('Opened ' + file.name);
      } catch (e) { UI.toast('That file is not a hex map project.'); }
    };
    fr.readAsText(file);
  }

  /* ---- shared helpers ---- */
  const tilesStr = ts => ts.map(gxs).join('; ');
  const seasonKey = l => SEASONS.find(s => SEASON_LABEL[s].toLowerCase() === String(l).trim().toLowerCase());
  const catKey = l => { const v = String(l).trim().toLowerCase(); return CATS.find(c => c === l || CAT_LABEL[c].toLowerCase() === v || DEF_LABEL[c].toLowerCase() === v || CAT_PLURAL[c].toLowerCase() === v); };
  const bioIdsAt = i => D.bio[i] || [];
  const bName = id => (S.biomes.find(b => b.id === id) || {}).name || id;
  function lmByTile() { const m = new Map(); for (const o of S.landmarks) for (const t of lmTiles(o)) { if (!D.inGrid(t.c, t.r)) continue; const i = D.idx(t.c, t.r); (m.get(i) || m.set(i, []).get(i)).push(o.id); } return m; }
  function riverInfo(w) {
    if (!w.cl) return {};
    const a = G.tileAt(w.cl[0].x, w.cl[0].y), b = G.tileAt(w.cl[w.cl.length - 1].x, w.cl[w.cl.length - 1].y); const ws = w.lw.concat(w.rw);
    return { src: gxs(a), mouth: gxs(b), speeds: (w.speeds || []).map(s => s.v + ' m/s @ ' + Math.round(s.s * 100) + '%').join('; '), wmin: Math.min(...ws), wmax: Math.max(...ws) };
  }

  /* ---- Excel export ---- */
  function exportXLSX() {
    D.ensure();
    const LH = ['ID', 'Category', 'Subtype', 'Icon', 'Name', 'On map', 'X', 'Y', 'Biome', 'Placement', 'Radius', 'Tiles covered', 'Area tiles (X,Y)', 'Notes', 'Era', 'Bloom seasons', 'Planting seasons', 'Harvest seasons', 'Fish seasons', 'Fish times of day', 'Fish weather',
      ...SEASONS.flatMap(s => [SEASON_LABEL[s] + ' behaviour', SEASON_LABEL[s] + ' range tiles']), 'Custom fields'];
    const LR = S.landmarks.map(o => {
      const g = gx(o.t), ts = lmTiles(o);
      return [o.id, CAT_LABEL[o.cat], o.sub, GLYPHS[o.cat][iconIdx(o)][0], o.name, o.t ? 'Yes' : 'No', g.x, g.y, o.t ? D.biomeNames(o.t) : '', o.place, o.place === 'radius' ? o.rad : '', ts.length, o.place === 'point' ? '' : tilesStr(ts), o.notes, o.cat === 'civ' || o.cat === 'arch' ? o.era : '', o.cat === 'flower' ? (o.bloom || []).map(s => SEASON_LABEL[s]).join(', ') : '',
        o.cat === 'crop' && o.crop ? o.crop.plant.map(s => SEASON_LABEL[s]).join(', ') : '', o.cat === 'crop' && o.crop ? o.crop.harvest.map(s => SEASON_LABEL[s]).join(', ') : '',
        o.cat === 'fish' ? o.fish.seasons.map(s => SEASON_LABEL[s]).join(', ') : '', o.cat === 'fish' ? o.fish.times.join(', ') : '', o.cat === 'fish' ? o.fish.weather.join(', ') : '',
        ...SEASONS.flatMap(s => o.cat === 'animal' ? [o.seasons[s].beh, o.seasons[s].pts ? polyTiles(o.seasons[s].pts).length : ''] : ['', '']),
        o.custom.filter(c => c.k || c.v).map(c => c.k + ': ' + c.v).join(' | ')];
    });
    const WH = ['ID', 'Name', 'Type', 'Water body', 'Shape', 'Tiles', 'Default depth step', 'Default step meaning', 'Source X,Y', 'Mouth X,Y', 'Flow speeds', 'Min half-width', 'Max half-width', 'Notes'];
    const WR = S.water.map(w => { const ri = riverInfo(w); const st = S.depthSteps[(w.defStep || 1) - 1]; return [w.id, w.name, w.kind, w.body || '', w.cl ? 'Center line + banks' : 'Outline', (D.watTiles[w.id] || []).length, w.defStep || 1, st ? st.label : '', ri.src || '', ri.mouth || '', ri.speeds || '', ri.wmin === undefined ? '' : ri.wmin, ri.wmax === undefined ? '' : ri.wmax, w.notes || '']; });
    const DH = ['ID', 'Water ID', 'Water name', 'X', 'Y', 'Step', 'Step meaning', 'Metres'];
    const DR = S.depthPts.map(d => { const t = G.tileAt(d.x, d.y), g = gx(t), w = S.water.find(x => x.id === d.wid), st = S.depthSteps[d.step - 1]; return [d.id, d.wid, w ? w.name : '', g.x, g.y, d.step, st ? st.label : '', d.m || '']; });
    const SR = S.depthSteps.map((s, i) => [i + 1, s.label, s.color]);
    const BR = S.biomes.map(b => [b.id, b.name, b.color, (D.bioTiles[b.id] || []).length, b.notes || '']);
    const ZR = D.zones.map(z => [z.key, S.zoneNames[z.key] || '', z.ids.map(bName).join(' / '), z.ids.join(', '), z.tiles.length]);
    const byT = lmByTile(); const TR = [];
    for (let i = 0; i < D.mapped.length; i++) {
      if (!D.mapped[i]) continue; const c = i % S.cols, r = Math.floor(i / S.cols); const ws = D.wat[i] || [];
      const steps = ws.map(id => D.wsteps[id] && D.wsteps[id].get(i)).filter(Boolean);
      TR.push([c - S.origin.c, r - S.origin.r, c, r, D.inB[i] ? 'Yes' : 'No', bioIdsAt(i).length ? bioIdsAt(i).map(bName).join(' + ') : (D.inB[i] && !ws.length ? 'Unknown' : ''), D.zoneOf[i] ? D.zoneName(D.zoneOf[i]) : '', ws.map(id => (S.water.find(w => w.id === id) || {}).name).join(', '), steps.length ? Math.max(...steps) : '', (byT.get(i) || []).join(', ')]);
    }
    const MR = [['Field', 'Value'], ['Map name', S.name], ['Grid columns', S.cols], ['Grid rows', S.rows], ['Origin grid column', S.origin.c], ['Origin grid row', S.origin.r], ['Godot tile shape', 'Hexagon'], ['Godot tile layout', 'Stacked'], ['Godot tile offset axis', 'Horizontal'], ['Tile sizes (px)', '32×37, 64×74, 128×148'], ['Coordinates', 'X,Y are Godot map coordinates (Vector2i). Grid col/row count from the top-left tile.'], ['Exported', new Date().toLocaleString()]];
    const bytes = XL.build([
      { name: 'Landmarks', rows: [LH, ...LR], widths: [10, 18, 16, 14, 24, 8, 6, 6, 20, 10, 8, 10, 30, 40, 18, 18, 18, 18, 18, 18, 18, 30, 10, 30, 10, 30, 10, 30, 10, 36] },
      { name: 'Water', rows: [WH, ...WR], widths: [10, 22, 8, 18, 18, 8, 10, 28, 10, 10, 34, 10, 10, 36] },
      { name: 'Depth Points', rows: [DH, ...DR], widths: [10, 10, 22, 6, 6, 6, 32, 8] },
      { name: 'Depth Steps', rows: [['Step', 'Meaning', 'Colour'], ...SR], widths: [6, 40, 10] },
      { name: 'Biomes', rows: [['ID', 'Name', 'Colour', 'Tiles touched', 'Notes'], ...BR], widths: [10, 22, 10, 12, 40] },
      { name: 'Transition Zones', rows: [['Zone key', 'Nickname', 'Biomes', 'Biome IDs', 'Tiles'], ...ZR], widths: [24, 24, 36, 24, 8] },
      { name: 'Tiles', rows: [['X', 'Y', 'Grid col', 'Grid row', 'In boundary', 'Biomes', 'Transition zone', 'Water', 'Depth step', 'Landmarks'], ...TR], widths: [6, 6, 8, 8, 10, 30, 26, 22, 10, 24] },
      { name: 'Notes', rows: [['Done', 'Task', 'Who', 'Added', 'Done on', 'Pinned to'], ...S.todos.map(t => [t.done ? 'Yes' : 'No', t.text, t.who || '', t.added || '', t.doneOn || '', t.pin ? (t.pin.lm ? pinLabel(t) + ' (' + t.pin.lm + ')' : 'Tile ' + pinLabel(t)) : '']), [], ['Notes'], [S.notes || ''], S.notesEdited ? ['Last edited ' + S.notesEdited] : []], widths: [8, 60, 16, 14, 14, 30] },
      { name: 'Map', rows: MR, widths: [24, 70] }
    ]);
    return save(fname('.xlsx'), bytes);
  }

  /* ---- Excel import (matches rows by ID) ---- */
  async function importXLSX(file) {
    let book;
    try { book = await XL.read(await file.arrayBuffer()); } catch (e) { UI.toast('Could not read that Excel file: ' + e.message); return; }
    const table = name => { const rows = book[name]; if (!rows || !rows.length) return []; const hd = rows[0].map(h => String(h || '').trim()); return rows.slice(1).filter(r => r && r.some(v => v !== undefined && v !== null && v !== '')).map(r => { const o = {}; hd.forEach((h, i) => { o[h] = r[i] === undefined || r[i] === null ? '' : r[i]; }); return o; }); };
    const sv = v => String(v == null ? '' : v).trim();
    const log = { lmUpd: 0, lmNew: 0, lmUnplaced: 0, lmSkip: [], wUpd: 0, dUpd: 0, bUpd: 0, zUpd: 0, sUpd: 0 };
    H.begin();
    try {
      for (const row of table('Landmarks')) {
        const id = sv(row['ID']); let o = id && S.landmarks.find(l => l.id === id);
        const hasXY = row['X'] !== '' && row['Y'] !== '' && isFinite(+row['X']) && isFinite(+row['Y']);
        const t = hasXY ? { c: (+row['X']) + S.origin.c, r: (+row['Y']) + S.origin.r } : null;
        if (!o) {
          const c = catKey(row['Category']); if (!c) { log.lmSkip.push(id || sv(row['Name']) || '(row)'); continue; }
          o = newLandmark(c, t && D.inGrid(t.c, t.r) ? t : null); S.landmarks.push(o); log.lmNew++; if (!o.t) log.lmUnplaced++;
        } else log.lmUpd++;
        const c = catKey(row['Category']); if (c) o.cat = c;
        if (sv(row['Name'])) o.name = sv(row['Name']);
        if (sv(row['Subtype'])) { o.sub = sv(row['Subtype']); const L = S.lists.subtypes[o.cat]; if (o.sub && L && !L.includes(o.sub)) L.push(o.sub); }
        if ('Notes' in row) o.notes = sv(row['Notes']);
        if (t && D.inGrid(t.c, t.r) && (!o.t || t.c !== o.t.c || t.r !== o.t.r)) {
          if (o.place === 'area' && o.pts && o.t) { const a = G.center(o.t.c, o.t.r), b = G.center(t.c, t.r); o.pts.forEach(p => { p.x += b.x - a.x; p.y += b.y - a.y; }); }
          o.t = t;
        }
        const pl = sv(row['Placement']).toLowerCase(); if (pl === 'point' || pl === 'radius' || (pl === 'area' && o.pts)) o.place = pl;
        if (row['Radius'] !== '' && isFinite(+row['Radius'])) o.rad = Math.max(1, Math.min(30, +row['Radius'] | 0));
        if (o.cat === 'crop') { o.crop = o.crop || { plant: [], harvest: [] }; if ('Planting seasons' in row) o.crop.plant = sv(row['Planting seasons']).split(',').map(seasonKey).filter(Boolean); if ('Harvest seasons' in row) o.crop.harvest = sv(row['Harvest seasons']).split(',').map(seasonKey).filter(Boolean); }
        if (o.cat === 'flower' && 'Bloom seasons' in row) o.bloom = sv(row['Bloom seasons']).split(',').map(seasonKey).filter(Boolean);
        if ((o.cat === 'civ' || o.cat === 'arch') && 'Era' in row) { o.era = sv(row['Era']); if (o.era && !S.lists.eras.includes(o.era)) S.lists.eras.push(o.era); }
        if (o.cat === 'fish') {
          const sp = v => sv(v).split(',').map(s => s.trim()).filter(Boolean);
          if ('Fish seasons' in row) o.fish.seasons = sp(row['Fish seasons']).map(seasonKey).filter(Boolean);
          if ('Fish times of day' in row) { o.fish.times = sp(row['Fish times of day']); o.fish.times.forEach(v => { if (!S.lists.times.includes(v)) S.lists.times.push(v); }); }
          if ('Fish weather' in row) { o.fish.weather = sp(row['Fish weather']); o.fish.weather.forEach(v => { if (!S.lists.weather.includes(v)) S.lists.weather.push(v); }); }
        }
        if (o.cat === 'animal') for (const s of SEASONS) { const k = SEASON_LABEL[s] + ' behaviour'; if (k in row) o.seasons[s].beh = sv(row[k]); }
        if ('Custom fields' in row) o.custom = sv(row['Custom fields']).split('|').map(p => p.trim()).filter(Boolean).map(p => { const i = p.indexOf(':'); return i < 0 ? { k: p, v: '' } : { k: p.slice(0, i).trim(), v: p.slice(i + 1).trim() }; });
      }
      for (const row of table('Water')) {
        const w = S.water.find(x => x.id === sv(row['ID'])); if (!w) continue; log.wUpd++;
        if (sv(row['Name'])) w.name = sv(row['Name']);
        const k = sv(row['Type']).toLowerCase(); if (['lake', 'pond', 'river'].includes(k)) w.kind = k;
        if ('Water body' in row) w.body = sv(row['Water body']);
        if ('Notes' in row) w.notes = sv(row['Notes']);
        const ds = +row['Default depth step']; if (ds >= 1 && ds <= S.depthSteps.length) w.defStep = ds | 0;
      }
      for (const row of table('Depth Points')) {
        const d = S.depthPts.find(x => x.id === sv(row['ID'])); if (!d) continue; log.dUpd++;
        const st = +row['Step']; if (st >= 1 && st <= S.depthSteps.length) d.step = st | 0;
        if ('Metres' in row) d.m = sv(row['Metres']);
      }
      for (const row of table('Depth Steps')) { const i = (+row['Step'] | 0) - 1; const s = S.depthSteps[i]; if (!s) continue; if (sv(row['Meaning'])) s.label = sv(row['Meaning']); if (/^#[0-9a-f]{6}$/i.test(sv(row['Colour']))) s.color = sv(row['Colour']); log.sUpd++; }
      for (const row of table('Biomes')) {
        const b = S.biomes.find(x => x.id === sv(row['ID'])); if (!b) continue; log.bUpd++;
        if (sv(row['Name'])) b.name = sv(row['Name']); if (/^#[0-9a-f]{6}$/i.test(sv(row['Colour']))) b.color = sv(row['Colour']); if ('Notes' in row) b.notes = sv(row['Notes']);
      }
      for (const row of table('Transition Zones')) { const k = sv(row['Zone key']); if (!k) continue; const n = sv(row['Nickname']); if (n) S.zoneNames[k] = n; else delete S.zoneNames[k]; log.zUpd++; }
    } catch (e) { H.cancel(); UI.toast('Import stopped: ' + e.message); return; }
    H.end();
    const missing = S.landmarks.length - log.lmUpd - log.lmNew;
    UI.openModal('EXCEL IMPORTED', `<table class="t">
      <tr><td>Landmarks updated</td><td class="mono">${log.lmUpd}</td></tr><tr><td>New landmarks (rows without a known ID)</td><td class="mono">${log.lmNew}${log.lmUnplaced ? ' (' + log.lmUnplaced + ' with no X,Y, added to the list only)' : ''}</td></tr>
      <tr><td>Water features updated</td><td class="mono">${log.wUpd}</td></tr><tr><td>Depth points updated</td><td class="mono">${log.dUpd}</td></tr><tr><td>Depth steps updated</td><td class="mono">${log.sUpd}</td></tr>
      <tr><td>Biomes updated</td><td class="mono">${log.bUpd}</td></tr><tr><td>Zone nicknames checked</td><td class="mono">${log.zUpd}</td></tr></table>
      ${log.lmSkip.length ? `<div class="warn">Skipped ${log.lmSkip.length} landmark row(s) that had no known ID and no valid Category: ${esc(log.lmSkip.slice(0, 8).join(', '))}${log.lmSkip.length > 8 ? '…' : ''}</div>` : ''}
      ${missing > 0 ? `<div class="help">${missing} landmark(s) on the map were not in the sheet. They were kept; delete them in the editor if you meant to remove them.</div>` : ''}
      <div class="help">Shapes and positions of biomes and water are only changed in the editor. Undo with Ctrl+Z if anything looks wrong.</div>`, `<button class="btn pri" id="impOk">DONE</button>`);
    document.getElementById('impOk').onclick = UI.closeModal;
  }

  /* ---- Godot JSON ---- */
  function exportGodot() {
    D.ensure();
    const byT = lmByTile(); const xy = t => { const g = gx(t); return [g.x, g.y]; };
    const tiles = [];
    for (let i = 0; i < D.mapped.length; i++) {
      if (!D.mapped[i]) continue; const c = i % S.cols, r = Math.floor(i / S.cols); const ws = D.wat[i] || [];
      const steps = ws.map(id => D.wsteps[id] && D.wsteps[id].get(i)).filter(Boolean);
      tiles.push({ x: c - S.origin.c, y: r - S.origin.r, in_bounds: !!D.inB[i], biomes: bioIdsAt(i), zone: D.zoneOf[i] || null, water: ws, depth_step: steps.length ? Math.max(...steps) : null, landmarks: byT.get(i) || [] });
    }
    const out = {
      format: 'snakerat-hexmap-godot', version: 1,
      map: { name: S.name, cols: S.cols, rows: S.rows, origin_grid: { col: S.origin.c, row: S.origin.r } },
      godot: { tile_shape: 'TILE_SHAPE_HEXAGON', tile_layout: 'TILE_LAYOUT_STACKED', tile_offset_axis: 'TILE_OFFSET_AXIS_HORIZONTAL', tile_sizes: [[32, 37], [64, 74], [128, 148]], note: 'x and y are TileMapLayer map coordinates: use Vector2i(x, y).' },
      depth_steps: S.depthSteps.map((s, i) => ({ step: i + 1, meaning: s.label, color: s.color })),
      lists: { times_of_day: S.lists.times, weather: S.lists.weather, eras: S.lists.eras },
      biomes: S.biomes.map(b => ({ id: b.id, name: b.name, color: b.color, tile_count: (D.bioTiles[b.id] || []).length, notes: b.notes || '' })),
      zones: D.zones.map(z => ({ key: z.key, nickname: S.zoneNames[z.key] || '', name: D.zoneName(z.key), biomes: z.ids, tile_count: z.tiles.length })),
      water: S.water.map(w => ({ id: w.id, name: w.name, type: w.kind, body: w.body || '', default_depth_step: w.defStep || 1, notes: w.notes || '',
        flow: w.cl ? { centerline: w.cl.map(p => xy(G.tileAt(p.x, p.y))), speeds: (w.speeds || []).map(s => ({ along: Math.round(s.s * 1000) / 1000, mps: s.v })) } : null,
        tiles: (D.watTiles[w.id] || []).map(i => [i % S.cols - S.origin.c, Math.floor(i / S.cols) - S.origin.r]) })),
      depth_points: S.depthPts.map(d => { const g = xy(G.tileAt(d.x, d.y)); return { id: d.id, water: d.wid, x: g[0], y: g[1], step: d.step, metres: d.m || '' }; }),
      landmarks: S.landmarks.map(o => {
        const g = xy(o.t); const r = { id: o.id, category: o.cat, category_name: CAT_LABEL[o.cat], subtype: o.sub, icon: { set: o.cat, index: iconIdx(o), name: GLYPHS[o.cat][iconIdx(o)][0] }, name: o.name, on_map: !!o.t, x: o.t ? g[0] : null, y: o.t ? g[1] : null, biomes: D.biomesAt(o.t), placement: o.place, radius: o.place === 'radius' ? o.rad : 0, tiles: lmTiles(o).map(xy), notes: o.notes, custom: Object.fromEntries(o.custom.filter(c => c.k).map(c => [c.k, c.v])) };
        if (o.cat === 'civ' || o.cat === 'arch') r.era = o.era;
        if (o.cat === 'flower') r.bloom_seasons = o.bloom || [];
        if (o.cat === 'crop') r.cultivation = { gardenable: true, planting_seasons: (o.crop || {}).plant || [], harvest_seasons: (o.crop || {}).harvest || [] };
        if (o.cat === 'fish') r.spawn = { seasons: o.fish.seasons, times_of_day: o.fish.times, weather: o.fish.weather };
        if (o.cat === 'animal') r.den = o.t ? { x: g[0], y: g[1] } : null, r.seasons = Object.fromEntries(SEASONS.map(s => [s, { behavior: o.seasons[s].beh, range_tiles: o.seasons[s].pts ? polyTiles(o.seasons[s].pts).map(xy) : [] }]));
        return r;
      }),
      tiles
    };
    return save(fname('.godot.json'), JSON.stringify(out, null, 1));
  }

  /* ---- PNG ---- */
  function pngDialog() {
    const sizes = [16, 32, 64];
    const dims = px => { const z = px / G.TW; return [Math.ceil((G.TW * S.cols + G.HW) * z), Math.ceil((G.RS * S.rows + G.R / 2) * z)]; };
    UI.openModal('EXPORT IMAGE (.PNG)', `<div class="sec">Tile width</div><div class="seg" id="pS">${sizes.map(s => `<button data-s="${s}" aria-pressed="${s === 32}">${s} PX · ${dims(s).join(' × ')}</button>`).join('')}</div>
      <div class="sec">Include</div><div class="chips" id="pL">${[['grid', 'Grid'], ['biomes', 'Biomes'], ['unknown', 'Unknown tiles'], ['water', 'Water'], ['landmarks', 'Landmarks']].map(([k, l]) => `<button class="chip" data-k="${k}" aria-pressed="true">${l.toUpperCase()}</button>`).join('')}</div>
      <div class="help">Coordinate labels are never drawn in the image. The map boundary is drawn if there is one.</div>`, `<button class="btn" id="pC">CANCEL</button><button class="btn pri" id="pGo">SAVE PNG</button>`);
    let px = 32; const lay = { grid: true, biomes: true, unknown: true, water: true, landmarks: true, coords: false };
    document.querySelectorAll('#pS button').forEach(b => b.onclick = () => { px = +b.dataset.s; document.querySelectorAll('#pS button').forEach(q => q.setAttribute('aria-pressed', q === b)); });
    document.querySelectorAll('#pL button').forEach(b => b.onclick = () => { lay[b.dataset.k] = !lay[b.dataset.k]; b.setAttribute('aria-pressed', lay[b.dataset.k]); });
    document.getElementById('pC').onclick = UI.closeModal;
    document.getElementById('pGo').onclick = () => { UI.closeModal(); exportPNG(px, lay); };
  }
  function renderPNG(px, lay) {
    const z = px / G.TW; const W = Math.ceil((G.TW * S.cols + G.HW) * z), Hh = Math.ceil((G.RS * S.rows + G.R / 2) * z);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
    Rnd.draw(cv.getContext('2d'), { dpr: 1, cam: { x: 0, y: 0, z }, W, H: Hh, exportMode: true, layers: lay });
    return cv;
  }
  function exportPNG(px, lay) {
    UI.toast('Drawing the image…');
    setTimeout(() => {
      const cv = renderPNG(px, lay);
      cv.toBlob(b => { if (!b) { UI.toast('The image was too large for this browser. Try a smaller tile width.'); return; } save(fname('.png'), b); }, 'image/png');
    }, 30);
  }
  return { saveProject, loadProject, exportXLSX, importXLSX, exportGodot, pngDialog, renderPNG, exportPNG, save };
})();
