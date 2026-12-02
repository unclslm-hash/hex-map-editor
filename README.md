# hex-map-editor

This is a hex map editor project for worldbuilding (Snakerat Games).

**Live editor:** https://unclslm-hash.github.io/hex-map-editor/

A browser-based map editor for a pointy-top hex grid (new maps start at 50 × 58 tiles; resize anytime) that matches Godot's TileSet settings (Hexagon / Stacked / Horizontal offset). It has no dependencies and no build step. Open `index.html` in any modern browser, online or offline.

## What it does

- **Grid:** resizable hex grid, X,Y labels (all labels at 300% zoom and above, on hover below that), and a 0,0 origin you can set yourself (even rows only, so the numbering matches Godot).
- **Biomes:** shapes that snap to hex corners, edge midpoints and centers. Move, add or delete points on any outline or river with the Edit points control. Where up to 3 biomes overlap, the editor creates a striped transition zone you can give a nickname. Tiles with no biome are drawn in gray with a "?".
- **Map boundary:** one outline for the playable area.
- **Water:** lakes and ponds, rivers drawn by their center line with banks you can drag on each side, a tool to split water into lake / pond / river parts, stepped depth shading with your own step meanings, and flow speed points.
- **Landmarks:** land animals, fish, flowers, fruits & vegetables, towers, fallen satellites, ancient civilization sites and archaeology sites. Each can be placed as a point, a radius or a drawn area. Land animals have a den and a roaming range for each season; fish have season, time-of-day and weather spawn rules; ruins and archaeology sites have an era; flowers have bloom seasons; fruits & vegetables have planting and harvest seasons. Each type has 5 symbols, and every subtype can be assigned one of them (File → Landmark types & icons); the types themselves can be renamed there too. Custom fields on any landmark.
- **Condition preview:** pick a season, time of day and weather to see which fish spawn, which flowers bloom, which crops to plant or harvest, and where each herd roams.
- **Map health check:** a Check button lists loose ends (no boundary, unknown tiles, unplaced or incomplete landmarks, unnamed biomes and zones, water without depth points, open tasks); click one to jump to it.
- **Landmark list:** search and filter, and click a row to pan the map to it. Add landmarks to the list first and place them on the map later; a dot shows which are on the map (filled) and which are not placed yet (dashed).
- **Export:** Excel (.xlsx), Godot data (.json) and PNG. **Import:** changes from Excel, matched by ID.
- **Notes & to-do:** a Notes button in the top bar opens a to-do list (with who and dates) and a large notes box. Tasks can be pinned to a tile or a landmark; open pinned tasks show as yellow flags on the map. They are saved with the map and exported as a Notes sheet in Excel.
- **Saving:** autosaves in your browser, and you can save or open a project file (`.hexmap.json`). A reminder appears if you go too long without saving a project file. Undo and redo.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page layout and styles |
| `js/glyphs.js` | The 40 landmark symbols (5 per type) and default subtype icons |
| `js/geo.js` | Hex math: tile centers, snapping, neighbours, polygon helpers |
| `js/state.js` | Map data, undo/redo, autosave, sample map |
| `js/derived.js` | Per-tile facts: biomes, zones, water, depth, boundary |
| `js/render.js` | Canvas drawing (live view and PNG export) |
| `js/tools.js` | Mouse, keyboard and the drawing tools |
| `js/ui.js` | Inspector panel, landmark list, dialogs |
| `js/xlsx.js` | Built-in Excel reader and writer (no outside library) |
| `js/io.js` | Save, open, export and import |
| `js/main.js` | Start-up and draw loop |

## Using the data in Godot

The X and Y values in the exports are TileMapLayer map coordinates, so use them as `Vector2i(x, y)`. Use these TileSet settings: Tile Shape **Hexagon**, Tile Layout **Stacked**, Tile Offset Axis **Horizontal**. Tile sizes: 32×37, 64×74 or 128×148 px.
