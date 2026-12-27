/* Bake the original seed-711 city into city-data.js. Run: node bake-city.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = __dirname;
const sandbox = { console };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.runInNewContext(fs.readFileSync(path.join(dir, 'city-format.js'), 'utf8'), sandbox);
const City = sandbox.GTA711City;

let seed = 711;
const sr = () => {
  seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const si = (a, b) => a + Math.floor(sr() * (b - a + 1));
const pick = a => a[Math.floor(sr() * a.length)];
const hypot = Math.hypot;
const abs = Math.abs;
const PI = Math.PI;
const W = 1024;
const SB = 5;
const roadC = i => 64 + 128 * i;

const prefabs = [];
const parks = [];
const crates = [];
const add = p => prefabs.push(p);

function consumeTree(big) {
  const h = big ? si(10, 14) : si(7, 10), r = big ? si(6, 8) : si(4, 5);
  const cz = SB + h + r * .4;
  for (let dz = -r; dz <= r; dz++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const d = dx * dx + dy * dy + dz * dz * 1.5;
    if (d < r * r * (.72 + sr() * .35) && cz + dz > SB + 4) sr();
  }
}
function consumePalm() { si(13, 18); }
function consumeRoof(w, d) {
  const spots = Math.max(1, Math.floor(w * d / 420));
  for (let k = 0; k < spots; k++) { si(0, 10); si(0, 10); si(0, 4); }
}
function consumeBuilding(w, d, fl, st) {
  for (let f = 0; f < fl; f++) {
    if (st !== 'ware') {
      for (let k = 0; k < w * d / 260; k++) { si(0, 8); si(0, 8); pick([1, 2, 3, 4]); }
    } else for (let k = 0; k < 6; k++) { si(0, 8); si(0, 8); si(4, 6); }
  }
  if (st === 'shop') { pick([1, 2, 3]); pick([1, 2]); }
  consumeRoof(w, d);
}
function recordBuilding(x, y, w, d, fl, st) {
  add({ t: 'building', x, y, w, d, fl, st, seed });
  consumeBuilding(w, d, fl, st);
}

function fuelStation(x0, y0) {
  add({ t: 'fuel', x: x0, y: y0, seed });
  consumeBuilding(44, 24, 1, 'shop');
}
function parkLot(x0, y0) {
  add({ t: 'park', x: x0, y: y0, seed });
  for (let k = 0; k < 13; k++) {
    const x = si(7, 68), y = si(7, 68);
    if (abs(x - 38) > 9 && abs(y - 38) > 9) consumeTree(true);
  }
}
function carPark(x0, y0) {
  add({ t: 'carpark', x: x0, y: y0, seed });
  for (let i = 0; i <= 5; i++) if (i < 5) { sr(); sr(); }
}
function construction(x0, y0) { add({ t: 'construction', x: x0, y: y0 }); }
function base(x0, y0) {
  add({ t: 'base', x: x0, y: y0, seed });
  consumeBuilding(40, 23, 1, 'ware');
}
function lot(x0, y0, bx, by) {
  const c = hypot(bx - 3, by - 3), r = sr();
  if (c < 2.3 && r < .45) { recordBuilding(x0 + 4, y0 + 4, 68, 68, si(4, 6), pick(['office', 'tower'])); return; }
  if (r < .72) {
    const styles = ['brick', 'pink', 'teal', 'plaster', 'shop', 'brick', 'office'];
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const s = pick(styles), w = si(27, 34), d = si(27, 34);
      recordBuilding(x0 + 2 + a * (72 - w), y0 + 2 + b * (72 - d), w, d, s === 'shop' ? si(1, 2) : si(2, c < 2.5 ? 5 : 4), s);
    }
    if (sr() < .6) add({ t: 'barrel', x: x0 + 36, y: y0 + 36 });
    return;
  }
  if (sr() < .5) {
    recordBuilding(x0 + 2, y0 + 3, 72, 30, si(2, 4), pick(['brick', 'office', 'pink']));
    recordBuilding(x0 + 2, y0 + 43, 34, 31, si(1, 2), 'shop');
    recordBuilding(x0 + 41, y0 + 43, 33, 31, si(2, 4), pick(['teal', 'brick', 'plaster']));
    parks.push({ x: x0 + 38, y: y0 + 38, a: 0 });
  } else {
    recordBuilding(x0 + 3, y0 + 3, 70, 44, 2, 'ware');
    add({ t: 'gastank', x: x0 + 8, y: y0 + 56 });
    add({ t: 'crates', x: x0 + 34, y: y0 + 58 });
    add({ t: 'barrel', x: x0 + 54, y: y0 + 58 });
    add({ t: 'barrel', x: x0 + 58, y: y0 + 60 });
    add({ t: 'barrel', x: x0 + 55, y: y0 + 63 });
    parks.push({ x: x0 + 66, y: y0 + 62, a: PI / 2 });
  }
}

const special = {
  '3,3': parkLot, '1,2': fuelStation, '5,4': fuelStation, '2,5': fuelStation,
  '6,6': base, '4,2': construction, '0,5': parkLot, '5,1': carPark,
  '1,4': carPark, '4,5': carPark, '6,1': construction
};

for (let by = 0; by < 7; by++) for (let bx = 0; bx < 7; bx++) {
  const x0 = roadC(bx) + 26, y0 = roadC(by) + 26, f = special[bx + ',' + by];
  f ? f(x0, y0) : lot(x0, y0, bx, by);
  for (const k of [14, 58]) {
    add({ t: 'lamp', x: x0 + k, y: y0 - 7, dx: 0, dy: -1 });
    add({ t: 'lamp', x: x0 + k, y: y0 + 81, dx: 0, dy: 1 });
    add({ t: 'lamp', x: x0 - 7, y: y0 + k, dx: -1, dy: 0 });
    add({ t: 'lamp', x: x0 + 81, y: y0 + k, dx: 1, dy: 0 });
  }
  const home = bx === 4 && by === 3;
  if (sr() < .6) parks.push({ x: x0 + si(41, 44), y: y0 - 7, a: PI });
  else for (const k of [36, 46]) { add({ t: 'tree', x: x0 + k, y: y0 - 5, big: false, seed }); consumeTree(false); }
  if (home || sr() < .6) parks.push({ x: x0 - 7, y: y0 + si(41, 44), a: -PI / 2, type: home ? 'sports' : undefined });
  else for (const k of [36, 46]) { add({ t: 'tree', x: x0 - 5, y: y0 + k, big: false, seed }); consumeTree(false); }
  if (sr() < .6) add({ t: 'hydrant', x: x0 + 24, y: y0 - 6 });
  if (sr() < .6) add({ t: 'hydrant', x: x0 + 81, y: y0 + 24 });
  if (sr() < .5) add({ t: 'vend', x: x0 + 68, y: y0 - 6 });
  if (sr() < .6) add({ t: 'bin', x: x0 - 6, y: y0 + 26 });
  if (sr() < .5) add({ t: 'bench', x: x0 + 26, y: y0 + 80, vert: false });
  if (sr() < .5) add({ t: 'bin', x: x0 + 70, y: y0 + 80 });
  if (sr() < .35) crates.push({ x: x0 + 6.5, y: y0 - 4 });
}

for (let k = 0; k < 150; k++) {
  const s = si(0, 3), t = si(8, W - 9), u = si(6, 34);
  const x = s === 0 ? u : s === 1 ? W - u : t;
  const y = s === 2 ? u : s === 3 ? W - u : t;
  const rx = (t + 64) % 128, near = Math.min(rx, 128 - rx);
  if (near < 34) continue;
  if (sr() < .75) { add({ t: 'palm', x, y, seed }); consumePalm(); }
  else { add({ t: 'tree', x, y, big: true, seed }); consumeTree(true); }
}

parks.forEach(p => { if (p.type === undefined) delete p.type; });

const map = {
  version: 1,
  size: City.SIZE,
  cell: City.CELL,
  world: City.WORLD,
  roads: City.defaultRoadGrid(),
  prefabs,
  player: { x: roadC(4) + 25, y: roadC(3) + 46 },
  parks,
  crates
};

const check = City.validate(map);
if (!check.ok) {
  console.error(check.errors);
  process.exit(1);
}

fs.writeFileSync(path.join(dir, 'city-data.js'), City.exportJs(map));
console.log('Wrote city-data.js');
console.log('prefabs', prefabs.length, 'parks', parks.length, 'crates', crates.length);
console.log('roads', check.analysis.roadCount, 'junctions', check.analysis.junctions.length, 'largest', check.analysis.largest);
