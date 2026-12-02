'use strict';
/* Boot, draw loop, change handling. */
let drawQueued = false;
function requestDraw() { if (drawQueued) return; drawQueued = true; requestAnimationFrame(() => { drawQueued = false; paint(); }); }
function paint() {
  const cv = T.canvas; const dpr = window.devicePixelRatio || 1; const r = cv.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const drawing = T.isDrawTool(V.tool) || V.tool === 'depth';
  try {
    Rnd.draw(cv.getContext('2d'), {
      dpr, cam: V.cam, W: r.width, H: r.height, sel: V.sel, hover: V.hover, hoverLm: V.hoverLm, handles: T.handles(), hotHandle: V.hotHandle, tool: V.tool, season: V.season, ptMode: V.ptMode, ghost: V.ghost, hoverFlag: V.hoverFlag, cond: V.cond,
      preview: V.draft ? { kind: V.draft.kind, pts: V.draft.pts, cursor: V.cursor, color: T.draftColor(), width: V.riverW } : null,
      snapShow: drawing && V.cursor && V.cam.z >= 1.2 ? { tile: V.cursor.tile, opt: V.snapOpt } : null,
      cursorSnap: drawing ? V.cursor : null
    });
  } catch (e) { console.error(e); }
}
function changed() {
  applyCatNames(); D.dirty = true; T.validateSel(); scheduleAutosave(); if (typeof Backup !== 'undefined') Backup.edited();
  if (typeof UI !== 'undefined') UI.refresh();
  requestDraw();
}
{
  const fresh = !loadAutosave();
  if (fresh) sampleMap();
  applyCatNames();
  H.reset();
  UI.init();
  T.init(document.getElementById('cv'));
  if (fresh) document.getElementById('samplenote').style.display = 'block';
  const ro = new ResizeObserver(() => requestDraw()); ro.observe(document.getElementById('stage'));
  requestAnimationFrame(() => {
    T.fit();
    UI.refresh(); requestDraw();
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(requestDraw);
}
