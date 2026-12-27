/* GTA711 shared city blueprint
 * Used by create2.html (editor) and index.html (game).
 * Roads are painted on a 256×256 grid of 4×4 voxel cells.
 */
(function (root) {
  'use strict';

  const SIZE = 256;
  const CELL = 4;
  const WORLD = 1024;
  const SIDEWALK = 2;
  const ROAD_BRUSH = 9;

  const PREFABS = {
    building: { name: 'Building', w: 32, d: 32, color: '#a5503a', solid: true },
    park: { name: 'Park', w: 76, d: 76, color: '#5d8a3c', solid: true },
    fuel: { name: 'Gas station', w: 76, d: 76, color: '#e07a26', solid: true },
    mall: { name: 'Triangle mall', w: 76, d: 76, color: '#d45a8a', solid: true },
    carpark: { name: 'Car park', w: 76, d: 76, color: '#44464d', solid: true },
    construction: { name: 'Construction', w: 76, d: 76, color: '#e8792b', solid: true },
    base: { name: 'Military base', w: 76, d: 76, color: '#66724a', solid: true },
    tree: { name: 'Tree', w: 12, d: 12, color: '#4e8b35', solid: true },
    palm: { name: 'Palm', w: 10, d: 10, color: '#6fa53f', solid: true },
    lamp: { name: 'Lamp', w: 4, d: 4, color: '#fff0c0', solid: false },
    hydrant: { name: 'Hydrant', w: 4, d: 4, color: '#e0422c', solid: false },
    vend: { name: 'Vending', w: 6, d: 5, color: '#2f7fd6', solid: true },
    bench: { name: 'Bench', w: 9, d: 4, color: '#a0743f', solid: false },
    bin: { name: 'Bin', w: 4, d: 4, color: '#4d5359', solid: false },
    barrel: { name: 'Barrel', w: 4, d: 4, color: '#d23a22', solid: true },
    crates: { name: 'Crates', w: 12, d: 8, color: '#b98a4e', solid: true },
    gastank: { name: 'Gas tank', w: 16, d: 8, color: '#f0ede4', solid: true }
  };

  const PREFAB_ORDER = [
    'building', 'park', 'fuel', 'mall', 'carpark', 'construction', 'base',
    'tree', 'palm', 'lamp', 'hydrant', 'vend', 'bench', 'bin', 'barrel', 'crates', 'gastank'
  ];

  const STYLES = ['office', 'tower', 'brick', 'pink', 'teal', 'plaster', 'shop', 'ware'];

  function emptyRoads(fill) {
    const ch = fill === 'R' ? 'R' : '.';
    const rows = [];
    const line = ch.repeat(SIZE);
    for (let i = 0; i < SIZE; i++) rows.push(line);
    return rows;
  }

  function cloneMap(map) {
    return JSON.parse(JSON.stringify(map));
  }

  function emptyMap() {
    return {
      version: 1,
      size: SIZE,
      cell: CELL,
      world: WORLD,
      roads: emptyRoads('.'),
      prefabs: [],
      player: { x: 512, y: 512 },
      parks: [],
      crates: []
    };
  }

  function inCell(x, y) {
    return x >= 0 && y >= 0 && x < SIZE && y < SIZE;
  }

  function cellIndex(x, y) {
    return y * SIZE + x;
  }

  function worldToCell(v) {
    return Math.max(0, Math.min(SIZE - 1, Math.floor(v / CELL)));
  }

  function cellCenter(c) {
    return c * CELL + CELL * 0.5;
  }

  function roadRowsToGrid(rows) {
    const grid = new Uint8Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      const row = String(rows[y] || '');
      for (let x = 0; x < SIZE; x++) grid[cellIndex(x, y)] = row.charAt(x) === 'R' ? 1 : 0;
    }
    return grid;
  }

  function roadAt(grid, x, y) {
    return inCell(x, y) && grid[cellIndex(x, y)] === 1;
  }

  function prefabSize(p) {
    const def = PREFABS[p.t] || PREFABS.building;
    let w = p.w || def.w;
    let d = p.d || def.d;
    if (p.rot === 1 || p.rot === 3) {
      const t = w; w = d; d = t;
    }
    return { w, d };
  }

  function prefabBounds(p) {
    const s = prefabSize(p);
    return { x0: p.x, y0: p.y, x1: p.x + s.w, y1: p.y + s.d, w: s.w, d: s.d };
  }

  function analyse(map) {
    const roads = roadRowsToGrid(map.roads);
    const sidewalk = new Uint8Array(SIZE * SIZE);
    const dist = new Int16Array(SIZE * SIZE);
    dist.fill(999);

    const qx = [];
    const qy = [];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (!roadAt(roads, x, y)) continue;
        dist[cellIndex(x, y)] = 0;
        qx.push(x); qy.push(y);
      }
    }
    for (let i = 0; i < qx.length; i++) {
      const x = qx[i], y = qy[i], d0 = dist[cellIndex(x, y)];
      if (d0 >= SIDEWALK) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (!inCell(nx, ny)) continue;
        const ni = cellIndex(nx, ny);
        if (dist[ni] <= d0 + 1) continue;
        dist[ni] = d0 + 1;
        qx.push(nx); qy.push(ny);
      }
    }
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (roads[i]) continue;
      if (dist[i] > 0 && dist[i] <= SIDEWALK) sidewalk[i] = 1;
    }

    const junctions = [];
    const juncMask = new Uint8Array(SIZE * SIZE);
    const corridor = (x, y, dx, dy) => {
      let n = 0;
      for (let i = 1; i <= 8; i++) if (roadAt(roads, x + dx * i, y + dy * i)) n++;
      return n >= 6;
    };
    for (let y = 2; y < SIZE - 2; y++) {
      for (let x = 2; x < SIZE - 2; x++) {
        if (!roadAt(roads, x, y)) continue;
        let edge = 0;
        for (let r = 1; r <= 6; r++) {
          if (!roadAt(roads, x + r, y) || !roadAt(roads, x - r, y) || !roadAt(roads, x, y + r) || !roadAt(roads, x, y - r)) {
            edge = r - 1;
            break;
          }
          edge = r;
        }
        if (edge < 3) continue;
        let open = 0;
        if (corridor(x, y, 1, 0)) open++;
        if (corridor(x, y, -1, 0)) open++;
        if (corridor(x, y, 0, 1)) open++;
        if (corridor(x, y, 0, -1)) open++;
        if (open < 3) continue;
        let near = false;
        for (let j = 0; j < junctions.length; j++) {
          if (Math.abs(junctions[j].cx - x) + Math.abs(junctions[j].cy - y) < 16) { near = true; break; }
        }
        if (near) continue;
        let bx = x, by = y, best = edge;
        for (let oy = -8; oy <= 8; oy++) for (let ox = -8; ox <= 8; ox++) {
          const nx = x + ox, ny = y + oy;
          if (!roadAt(roads, nx, ny)) continue;
          let e = 0;
          for (let r = 1; r <= 8; r++) {
            if (!roadAt(roads, nx + r, ny) || !roadAt(roads, nx - r, ny) || !roadAt(roads, nx, ny + r) || !roadAt(roads, nx, ny - r)) break;
            e = r;
          }
          if (e > best) { best = e; bx = nx; by = ny; }
        }
        junctions.push({ cx: bx, cy: by, x: cellCenter(bx), y: cellCenter(by) });
        for (let oy = -6; oy <= 6; oy++) for (let ox = -6; ox <= 6; ox++) {
          if (inCell(x + ox, y + oy) && roadAt(roads, x + ox, y + oy)) juncMask[cellIndex(x + ox, y + oy)] = 1;
        }
      }
    }

    const seen = new Uint8Array(SIZE * SIZE);
    let roadCount = 0, best = 0, components = 0;
    for (let i = 0; i < SIZE * SIZE; i++) if (roads[i]) roadCount++;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const start = cellIndex(x, y);
        if (!roads[start] || seen[start]) continue;
        components++;
        let n = 0;
        const stack = [x, y];
        seen[start] = 1;
        while (stack.length) {
          const cy = stack.pop(), cx = stack.pop();
          n++;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = cx + dx, ny = cy + dy;
            if (!inCell(nx, ny)) continue;
            const ni = cellIndex(nx, ny);
            if (!roads[ni] || seen[ni]) continue;
            seen[ni] = 1;
            stack.push(nx, ny);
          }
        }
        if (n > best) best = n;
      }
    }

    const walkCells = [];
    const roadCells = [];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const i = cellIndex(x, y);
        if (roads[i]) roadCells.push(x, y);
        else if (sidewalk[i]) walkCells.push(x, y);
      }
    }

    return {
      roads, sidewalk, dist, junctions, juncMask,
      roadCount, largest: best, components,
      roadCells, walkCells
    };
  }

  function occupiedByPrefab(map, wx, wy) {
    for (let i = 0; i < map.prefabs.length; i++) {
      const p = map.prefabs[i];
      const def = PREFABS[p.t];
      if (!def || !def.solid) continue;
      const b = prefabBounds(p);
      if (wx >= b.x0 && wy >= b.y0 && wx < b.x1 && wy < b.y1) return p;
    }
    return null;
  }

  function spawnWalkable(map, analysis, x, y) {
    if (x < 8 || y < 8 || x > WORLD - 8 || y > WORLD - 8) return false;
    const cx = worldToCell(x), cy = worldToCell(y);
    const i = cellIndex(cx, cy);
    if (analysis.roads[i]) return false;
    if (occupiedByPrefab(map, x, y)) return false;
    return true;
  }

  function validate(map) {
    const errors = [];
    if (!map || typeof map !== 'object') return { ok: false, errors: ['Map object missing'] };
    if ((map.size | 0) !== SIZE) errors.push('size must be ' + SIZE);
    if ((map.cell | 0) !== CELL) errors.push('cell must be ' + CELL);
    if (!Array.isArray(map.roads) || map.roads.length !== SIZE) errors.push('roads must have ' + SIZE + ' rows');
    if (Array.isArray(map.roads)) {
      for (let r = 0; r < map.roads.length; r++) {
        const row = String(map.roads[r] || '');
        if (row.length !== SIZE) errors.push('roads row ' + r + ' length ' + row.length);
        for (let c = 0; c < row.length; c++) {
          const ch = row.charAt(c);
          if (ch !== '.' && ch !== 'R') errors.push('bad road cell "' + ch + '" at ' + r + ',' + c);
        }
      }
    }
    if (!Array.isArray(map.prefabs)) errors.push('prefabs must be an array');
    else {
      map.prefabs.forEach((p, i) => {
        if (!p || !PREFABS[p.t]) errors.push('bad prefab at ' + i);
        else if (typeof p.x !== 'number' || typeof p.y !== 'number') errors.push('prefab ' + i + ' missing position');
      });
    }
    if (!map.player || typeof map.player.x !== 'number' || typeof map.player.y !== 'number') {
      errors.push('player spawn missing');
    }
    if (!Array.isArray(map.parks)) errors.push('parks must be an array');
    if (!Array.isArray(map.crates)) errors.push('crates must be an array');

    if (errors.length) return { ok: false, errors };

    const analysis = analyse(map);
    if (analysis.roadCount < 40) errors.push('paint a usable road network');
    else if (analysis.largest < analysis.roadCount * 0.7) errors.push('roads must form one connected network');
    if (!spawnWalkable(map, analysis, map.player.x, map.player.y)) errors.push('player spawn must be walkable');

    const sig = planTrafficSignals(analysis);
    for (let j = 0; j < analysis.junctions.length; j++) {
      const jj = analysis.junctions[j];
      let n = 0;
      for (let k = 0; k < sig.signals.length; k++) {
        if (Math.hypot(sig.signals[k].jx - jj.x, sig.signals[k].jy - jj.y) < CELL * 14) n++;
      }
      if (n < 2) errors.push('junction near ' + jj.cx + ',' + jj.cy + ' needs sidewalk corners for signals (found ' + n + ')');
    }

    return { ok: errors.length === 0, errors, analysis, signalPlan: sig };
  }

  function signalSidewalkCorner(jcx, jcy, qx, qy, sidewalk, roads) {
    for (let d = 3; d <= 18; d++) {
      const cx = jcx + qx * d, cy = jcy + qy * d;
      if (!inCell(cx, cy) || !sidewalk[cellIndex(cx, cy)]) continue;
      let touch = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (inCell(nx, ny) && roads[cellIndex(nx, ny)]) touch = true;
      }
      if (!touch) continue;
      return { cx, cy, x: cx * CELL + 2, y: cy * CELL + 2 };
    }
    return null;
  }

  function crosswalkRoadCells(spot, qx, qy, roads) {
    const inward = [-qx, -qy];
    const along = [-qy, qx];
    const out = [];
    const seen = new Set();
    let cx = spot.cx, cy = spot.cy;
    for (let step = 0; step < 8; step++) {
      cx += inward[0]; cy += inward[1];
      if (!inCell(cx, cy) || !roads[cellIndex(cx, cy)]) break;
      for (let t = -2; t <= 2; t++) {
        const px = cx + along[0] * t, py = cy + along[1] * t;
        if (!inCell(px, py) || !roads[cellIndex(px, py)]) continue;
        const k = px + ',' + py;
        if (seen.has(k)) continue;
        seen.add(k);
        const rot = Math.atan2(along[1], along[0]);
        out.push({ cx: px, cy: py, x: px * CELL + 2, y: py * CELL + 2, rot });
      }
    }
    return out;
  }

  /** Corner sidewalk lights + adjacent road crosswalk cells (shared by game + editor). */
  function planTrafficSignals(analysis) {
    const sidewalk = analysis.sidewalk, roads = analysis.roads;
    const signals = [], crosswalks = [], warnings = [];
    const seenSig = new Set(), seenX = new Set();
    const corners = [[-1, -1, 0], [1, 1, 0], [-1, 1, 1], [1, -1, 1]];
    for (let ji = 0; ji < analysis.junctions.length; ji++) {
      const j = analysis.junctions[ji];
      let placed = 0;
      for (let ci = 0; ci < corners.length; ci++) {
        const qx = corners[ci][0], qy = corners[ci][1], ax = corners[ci][2];
        const spot = signalSidewalkCorner(j.cx, j.cy, qx, qy, sidewalk, roads);
        if (!spot) {
          warnings.push('Junction ' + j.cx + ',' + j.cy + ': no sidewalk at corner ' + qx + ',' + qy);
          continue;
        }
        const key = spot.cx + ',' + spot.cy;
        if (seenSig.has(key)) continue;
        seenSig.add(key);
        placed++;
        signals.push({ cx: spot.cx, cy: spot.cy, x: spot.x, y: spot.y, ax, jx: j.x, jy: j.y, qx, qy });
        const cw = crosswalkRoadCells(spot, qx, qy, roads);
        for (let wi = 0; wi < cw.length; wi++) {
          const ck = cw[wi].cx + ',' + cw[wi].cy;
          if (seenX.has(ck)) continue;
          seenX.add(ck);
          crosswalks.push(cw[wi]);
        }
      }
      if (placed < 2) warnings.push('Junction ' + j.cx + ',' + j.cy + ': only ' + placed + ' signal corners');
    }
    return { signals, crosswalks, warnings };
  }

  function exportJs(map) {
    const rows = map.roads.map(r => JSON.stringify(r)).join(',\n    ');
    const prefabs = JSON.stringify(map.prefabs, null, 2).replace(/\n/g, '\n    ');
    const parks = JSON.stringify(map.parks);
    const crates = JSON.stringify(map.crates);
    return (
      '/* GTA711 city blueprint — edited in create2.html */\n' +
      '(function (root) {\n' +
      '  const GTA711_CITY = {\n' +
      '    version: 1,\n' +
      '    size: ' + SIZE + ',\n' +
      '    cell: ' + CELL + ',\n' +
      '    world: ' + WORLD + ',\n' +
      '    player: { x: ' + map.player.x + ', y: ' + map.player.y + ' },\n' +
      '    parks: ' + parks + ',\n' +
      '    crates: ' + crates + ',\n' +
      '    prefabs: ' + prefabs + ',\n' +
      '    roads: [\n    ' + rows + '\n    ]\n' +
      '  };\n' +
      '  root.GTA711_CITY = GTA711_CITY;\n' +
      '})(typeof window !== \'undefined\' ? window : globalThis);\n'
    );
  }

  function parseFile(text) {
    text = String(text || '').trim();
    if (!text) throw new Error('Empty file');
    if (text[0] === '{') {
      const data = JSON.parse(text);
      if (data.roads) return data;
      throw new Error('JSON must include roads');
    }
    const fake = {};
    const wrapped = text.replace(/\(typeof window[^)]+\)/g, '(root)');
    const runner = new Function('root', wrapped + '\n;return root.GTA711_CITY;');
    const map = runner(fake);
    if (map && map.roads) return map;
    throw new Error('Could not find GTA711_CITY');
  }

  function defaultRoadGrid() {
    const rows = [];
    for (let cy = 0; cy < SIZE; cy++) {
      let line = '';
      const y = cy * CELL + 2;
      const ry = (y + 64) % 128;
      const dy = Math.min(ry, 128 - ry);
      for (let cx = 0; cx < SIZE; cx++) {
        const x = cx * CELL + 2;
        const rx = (x + 64) % 128;
        const dx = Math.min(rx, 128 - rx);
        line += (dx < 18 || dy < 18) ? 'R' : '.';
      }
      rows.push(line);
    }
    return rows;
  }

  root.GTA711City = {
    SIZE, CELL, WORLD, SIDEWALK, ROAD_BRUSH,
    PREFABS, PREFAB_ORDER, STYLES,
    emptyRoads, emptyMap, cloneMap,
    inCell, cellIndex, worldToCell, cellCenter,
    roadRowsToGrid, roadAt, prefabSize, prefabBounds,
    analyse, occupiedByPrefab, spawnWalkable, validate,
    planTrafficSignals, signalSidewalkCorner,
    exportJs, parseFile, defaultRoadGrid
  };
})(typeof window !== 'undefined' ? window : globalThis);
