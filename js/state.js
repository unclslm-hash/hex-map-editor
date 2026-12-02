'use strict';
/* Map document, undo/redo history, ids, autosave and the sample map. */
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const SEASON_LABEL = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };
const SEASON_COL = { spring: '#8FD16A', summer: '#F2C14E', autumn: '#E0833A', winter: '#9CC8FF' };
const CATS = ['animal', 'fish', 'flower', 'crop', 'tower', 'sat', 'civ', 'arch'];
const CAT_LABEL = { animal: 'Land animal', fish: 'Fish', flower: 'Flower', crop: 'Fruit & vegetable', arch: 'Archaeology site', tower: 'Tower', sat: 'Fallen satellite', civ: 'Ancient civilization' };
const CAT_SHORT = { animal: 'Animal', fish: 'Fish', flower: 'Flower', crop: 'Fruit & veg', tower: 'Tower', sat: 'Satellite', civ: 'Ancient civ.', arch: 'Archaeology' };
const CAT_PLURAL = { animal: 'Land animals', fish: 'Fish', flower: 'Flowers', crop: 'Fruits & vegetables', arch: 'Archaeology sites', tower: 'Towers', sat: 'Fallen satellites', civ: 'Ancient civilization' };
const CAT_COL = { animal: '#8FD16A', fish: '#6FC3FF', flower: '#F28FC0', crop: '#F0735A', arch: '#D9A866', tower: '#5EE6F0', sat: '#F2C14E', civ: '#C792EA' };
const BIOME_COLORS = ['#3FB8A0', '#E0833A', '#7BC24A', '#9CC8FF', '#B39A6B', '#D86FA8', '#C9C35A', '#7E8CE0', '#E05A5A', '#5AC7C7'];
const DEF_LABEL = Object.assign({}, CAT_LABEL), DEF_PLURAL = Object.assign({}, CAT_PLURAL), DEF_SHORT = Object.assign({}, CAT_SHORT);
/* the user can rename categories; the built-in names stay as fallbacks */
function applyCatNames() {
  for (const c of CATS) {
    const o = (S.catNames || {})[c] || {};
    CAT_LABEL[c] = (o.one || '').trim() || DEF_LABEL[c];
    CAT_PLURAL[c] = (o.many || '').trim() || DEF_PLURAL[c];
    CAT_SHORT[c] = (o.one || '').trim() ? (o.one.trim().length > 13 ? o.one.trim().slice(0, 12) + '…' : o.one.trim()) : DEF_SHORT[c];
  }
}
const AUTOSAVE_KEY = 'snakerat.hexmap.autosave.v1';

function defaultLists() {
  return {
    times: ['Dawn', 'Day', 'Dusk', 'Night'],
    weather: ['Clear', 'Cloudy', 'Rain', 'Storm', 'Fog', 'Snow'],
    eras: ['First Builders', 'Second Ascendancy', 'The Fall', 'Present day'],
    subIcons: JSON.parse(JSON.stringify(DEFAULT_SUB_ICONS)),
    subtypes: {
      animal: ['Grazer', 'Predator', 'Scavenger', 'Flyer'],
      fish: ['Lake species', 'River species', 'Pond species'],
      flower: ['Wildflower', 'Medicinal herb', 'Rare bloom'],
      crop: ['Fruit', 'Vegetable', 'Root crop', 'Berry', 'Grain'],
      arch: ['Dig site', 'Artifact cache', 'Fossil bed', 'Buried structure'],
      tower: ['Relay spire', 'Watchtower', 'Beacon'],
      sat: ['Orbital array', 'Probe', 'Debris'],
      civ: ['Ruins', 'Glyphs', 'Statue', 'Burial site']
    }
  };
}
function blankMap() {
  return {
    v: 1, name: 'Map 01', cols: 50, rows: 58, origin: { c: 25, r: 28 },
    boundary: null, biomes: [], zoneNames: {}, water: [], depthPts: [], landmarks: [],
    depthSteps: [
      { label: 'Shallow, walkable', color: '#5FB8F0' },
      { label: 'Waist deep, needs waterproofing', color: '#2E86D1' },
      { label: 'Swimming depth', color: '#1C5FA6' },
      { label: 'Deep, needs diving gear', color: '#0D3568' }
    ],
    lists: defaultLists(),
    notes: '', notesEdited: '', todos: [], catNames: {},
    nextId: { lm: 1, wb: 1, bi: 1, dp: 1, td: 1 },
    symbol: 'circle'
  };
}
let S = blankMap();

function newId(kind) {
  const pre = { lm: 'LM', wb: 'WB', bi: 'BI', dp: 'DP', td: 'TD' }[kind];
  const n = S.nextId[kind]++; return pre + '-' + String(n).padStart(4, '0');
}
function newLandmark(cat, t) {
  return {
    id: newId('lm'), cat, sub: (S.lists.subtypes[cat] || [])[0] || '', name: 'New ' + CAT_LABEL[cat].toLowerCase(), notes: '',
    t: t ? { c: t.c, r: t.r } : null, place: 'point', rad: 1, pts: null, custom: [],
    era: cat === 'civ' || cat === 'arch' ? (S.lists.eras[0] || '') : '', bloom: [], crop: { plant: [], harvest: [] },
    fish: { seasons: [], times: [], weather: [] },
    seasons: { spring: { beh: '', pts: null }, summer: { beh: '', pts: null }, autumn: { beh: '', pts: null }, winter: { beh: '', pts: null } }
  };
}
/* where a pinned task sits: its own tile, or the tile of the landmark it is pinned to */
function pinTile(td) {
  if (!td || !td.pin) return null;
  if (td.pin.lm) { const o = S.landmarks.find(l => l.id === td.pin.lm); return o && o.t ? o.t : null; }
  return { c: td.pin.c, r: td.pin.r };
}
function pinLabel(td) {
  if (!td || !td.pin) return '';
  if (td.pin.lm) { const o = S.landmarks.find(l => l.id === td.pin.lm); return o ? o.name : 'deleted landmark'; }
  return gxs(td.pin);
}
/* Condition preview: is a landmark active for a season / time of day / weather?
   Returns { state: 'on' | 'off' | 'static', tag }. An empty list on a landmark means "any". */
function lmCondition(o, c) {
  if (!c) return { state: 'on', tag: '' };
  const fits = (val, list) => val === 'any' || !list || !list.length || list.includes(val);
  if (o.cat === 'fish') { const f = o.fish || {}; const ok = fits(c.season, f.seasons) && fits(c.time, f.times) && fits(c.weather, f.weather); return { state: ok ? 'on' : 'off', tag: ok ? 'SPAWNS' : '' }; }
  if (o.cat === 'flower') { const ok = fits(c.season, o.bloom); return { state: ok ? 'on' : 'off', tag: ok && c.season !== 'any' && (o.bloom || []).length ? 'IN BLOOM' : '' }; }
  if (o.cat === 'crop') {
    const cr = o.crop || { plant: [], harvest: [] };
    if (c.season === 'any' || (!cr.plant.length && !cr.harvest.length)) return { state: 'on', tag: '' };
    const tags = []; if (cr.plant.includes(c.season)) tags.push('PLANT'); if (cr.harvest.includes(c.season)) tags.push('HARVEST');
    return { state: tags.length ? 'on' : 'off', tag: tags.join(' · ') };
  }
  if (o.cat === 'animal') { const s = c.season !== 'any' && o.seasons ? o.seasons[c.season] : null; return { state: 'on', tag: s && s.beh ? s.beh : '' }; }
  return { state: 'static', tag: '' };
}
function findById(id) {
  return S.landmarks.find(o => o.id === id) || S.water.find(o => o.id === id) || S.biomes.find(o => o.id === id) || S.depthPts.find(o => o.id === id) || null;
}

/* ---- history ---- */
const H = {
  undo: [], redo: [], pending: null,
  begin() { if (this.pending === null) this.pending = JSON.stringify(S); },
  end(label) {
    if (this.pending === null) return;
    const now = JSON.stringify(S);
    if (now !== this.pending) { this.undo.push(this.pending); if (this.undo.length > 200) this.undo.shift(); this.redo = []; }
    this.pending = null; changed();
  },
  cancel() { if (this.pending !== null) { S = JSON.parse(this.pending); this.pending = null; changed(); } },
  commit(fn) { this.begin(); fn(); this.end(); },
  doUndo() { if (!this.undo.length) return false; this.redo.push(JSON.stringify(S)); S = JSON.parse(this.undo.pop()); changed(); return true; },
  doRedo() { if (!this.redo.length) return false; this.undo.push(JSON.stringify(S)); S = JSON.parse(this.redo.pop()); changed(); return true; },
  reset() { this.undo = []; this.redo = []; this.pending = null; }
};

/* ---- autosave (this browser only) ---- */
let autosaveTimer = 0, lastSaved = null;
function scheduleAutosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    try { localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(S)); lastSaved = new Date(); if (typeof UI !== 'undefined') UI.status(); } catch (e) { lastSaved = null; }
  }, 600);
}
function loadAutosave() {
  try { const s = localStorage.getItem(AUTOSAVE_KEY); if (!s) return false; const m = JSON.parse(s); if (!m || m.v !== 1) return false; S = upgrade(m); return true; } catch (e) { return false; }
}
function upgrade(m) {
  const b = blankMap();
  for (const k of Object.keys(b)) if (m[k] === undefined) m[k] = b[k];
  m.lists = Object.assign(defaultLists(), m.lists || {});
  m.nextId = Object.assign({ lm: 1, wb: 1, bi: 1, dp: 1, td: 1 }, m.nextId || {});
  for (const c of CATS) if (!m.lists.subtypes[c]) m.lists.subtypes[c] = defaultLists().subtypes[c] || [];
  m.lists.subIcons = m.lists.subIcons || {}; for (const c of CATS) if (!m.lists.subIcons[c]) m.lists.subIcons[c] = Object.assign({}, DEFAULT_SUB_ICONS[c] || {});
  m.catNames = m.catNames || {};
  for (const o of m.landmarks || []) { if (!o.bloom) o.bloom = []; if (!o.crop) o.crop = { plant: [], harvest: [] }; }
  return m;
}

/* ---- sample map, so the editor opens mid-use ---- */
function sampleMap() {
  S = blankMap(); S.name = 'Sample continent'; S.cols = 100; S.rows = 116; S.origin = { c: 50, r: 58 };
  const C = (c, r) => G.center(c, r);
  const K = (c, r, i) => G.corners(c, r)[i];
  S.boundary = [C(8, 10), C(30, 6), C(55, 8), C(78, 5), C(92, 14), C(94, 40), C(90, 62), C(95, 86), C(86, 106), C(60, 110), C(34, 108), C(12, 98), C(6, 70), C(10, 40)];
  const bi = (name, color, pts) => { S.biomes.push({ id: newId('bi'), name, color, pts, notes: '' }); };
  bi('Crystal Steppe', '#3FB8A0', [C(10, 12), C(34, 8), C(52, 12), C(54, 34), C(44, 46), C(24, 48), C(10, 40)]);
  bi('Ashen Wastes', '#E0833A', [C(46, 10), C(78, 6), C(92, 16), C(93, 42), C(74, 50), C(56, 44), C(48, 30)]);
  bi('Verdant Hollow', '#7BC24A', [C(10, 40), C(24, 48), C(44, 46), C(56, 44), C(74, 50), C(70, 78), C(44, 86), C(14, 80), C(7, 62)]);
  bi('Frost Shelf', '#9CC8FF', [C(74, 50), C(93, 42), C(90, 62), C(94, 84), C(84, 96), C(70, 78)]);
  const T = (c, r) => G.center(c, r);
  S.water.push({ id: newId('wb'), name: 'Mirror Lake', kind: 'lake', body: 'Mirror Basin', pts: [K(44, 58, 5), K(48, 56, 0), K(53, 58, 1), K(55, 63, 2), K(52, 67, 3), K(46, 67, 4), K(42, 63, 4)], defStep: 1, notes: '' });
  S.water.push({ id: newId('wb'), name: 'Silverrun', kind: 'river', body: 'Mirror Basin', cl: [T(36, 12), T(37, 22), T(35, 32), T(39, 42), T(43, 50), T(45, 57)], lw: [3, 3.5, 4, 5, 6, 7], rw: [3, 3.5, 4, 5, 6, 7], speeds: [{ s: 0, v: 0.8 }, { s: 0.45, v: 2.4 }, { s: 1, v: 1.0 }], defStep: 1, notes: '' });
  S.water.push({ id: newId('wb'), name: 'Lower Silverrun', kind: 'river', body: 'Mirror Basin', cl: [T(53, 65), T(58, 72), T(62, 82), T(60, 94), T(64, 108)], lw: [7, 7, 8, 8, 9], rw: [7, 7, 8, 8, 9], speeds: [{ s: 0, v: 1.2 }, { s: 1, v: 0.6 }], defStep: 2, notes: '' });
  S.water.push({ id: newId('wb'), name: 'Reed Pond', kind: 'pond', body: '', pts: [K(24, 68, 5), K(25, 67, 1), K(26, 69, 2), K(25, 70, 3), K(23, 69, 4)], defStep: 1, notes: '' });
  const lake = S.water[0];
  [[48, 61, 4, ''], [46, 59, 2, ''], [51, 63, 3, ''], [44, 63, 1, ''], [50, 58, 2, '']].forEach(([c, r, st, m]) => { const p = C(c, r); S.depthPts.push({ id: newId('dp'), wid: lake.id, x: p.x, y: p.y, step: st, m }); });
  const lm = (cat, t, f) => { const o = newLandmark(cat, { c: t[0], r: t[1] }); Object.assign(o, f); S.landmarks.push(o); return o; };
  lm('tower', [62, 30], { name: 'Relay Spire 7', sub: 'Relay spire', notes: 'Pre-collapse comms relay. Climbable; top floor holds a data log.', custom: [{ k: 'Height (m)', v: '140' }, { k: 'Status', v: 'Damaged' }] });
  lm('sat', [72, 22], { name: 'Shard of Halcyon', sub: 'Orbital array', place: 'radius', rad: 2, notes: 'Debris field. Salvage spawns daily.' });
  lm('civ', [24, 22], { name: 'Sunken Colonnade', sub: 'Ruins', era: 'Second Ascendancy', notes: 'Glyph wall, untranslated.' });
  lm('civ', [62, 30], { name: 'Spire Foundations', sub: 'Ruins', era: 'First Builders', notes: 'The relay was built on older stonework.' });
  const a = lm('animal', [30, 60], { name: 'Ridgeback herd', sub: 'Grazer', notes: 'Herd of 4–6.' });
  a.seasons.spring = { beh: 'Calving near the den. Passive.', pts: [C(27, 57), C(33, 57), C(34, 62), C(29, 64), C(26, 61)] };
  a.seasons.summer = { beh: 'Grazes north-east in herds.', pts: [C(30, 50), C(42, 48), C(44, 54), C(38, 60), C(31, 58)] };
  a.seasons.autumn = { beh: 'Rut. Males charge if approached.', pts: [C(24, 54), C(34, 52), C(38, 62), C(30, 68), C(22, 64)] };
  a.seasons.winter = { beh: 'Sleeps in the den.', pts: null };
  lm('fish', [48, 61], { name: 'Glassfin', sub: 'Lake species', fish: { seasons: ['spring', 'summer'], times: ['Dusk', 'Night'], weather: ['Rain', 'Storm', 'Fog'] } });
  lm('fish', [62, 82], { name: 'Riverback', sub: 'River species', fish: { seasons: ['summer', 'autumn'], times: ['Day'], weather: ['Clear', 'Cloudy'] } });
  lm('animal', [80, 70], { name: 'Frost stalker', sub: 'Predator', notes: 'Solitary.' });
  lm('flower', [36, 70], { name: 'Duskbell meadow', sub: 'Medicinal herb', place: 'radius', rad: 1, bloom: ['spring', 'summer'], notes: 'Petals glow faintly at night.' });
  lm('crop', [40, 76], { name: 'Wild sunplum grove', sub: 'Fruit', place: 'radius', rad: 1, crop: { plant: ['spring'], harvest: ['autumn'] }, notes: 'Cuttings grow well in a garden plot.' });
  lm('arch', [20, 30], { name: 'Steppe dig 1', sub: 'Dig site', era: 'First Builders', notes: 'Half-buried wall segment.' });
  S.zoneNames = {};
  const td = (text, who, done) => S.todos.push({ id: newId('td'), text, who, done, added: new Date().toLocaleDateString() });
  td('Draw the real coastline as the map boundary', '', false);
  td('Decide which eras the ruins belong to', '', false); S.todos[S.todos.length - 1].pin = { lm: 'LM-0003' };
  td('Check whether the Frost Shelf coast needs a harbour', '', false); S.todos[S.todos.length - 1].pin = { c: 90, r: 70 };
  td('Name the transition zone between the Steppe and the Wastes', '', true);
  S.notes = 'Sample notes. Use this space for longer thoughts about the map: lore, open questions, or hand-off notes for whoever works on it next.';
  return S;
}
