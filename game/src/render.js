// APEX DRIFT — render.js
// Canvas 2D renderer: world (camera, grass, track ribbon, kerbs, cars,
// smoke, skid marks, speed lines), HUD (lap, position, speed, times,
// minimap, position tower, countdown, final-lap + wrong-way banners),
// and the full-screen states (delegated to screens.js layouts).

import { FIELD, PALETTE, FONT } from './config.js';
import { pointAt, tangentAt, angleAt } from './tracks.js';
import { formatTime, formatSpeed, describeMode } from './modes.js';
import { mulberry32, hashSeed } from './random.js';
import {
  text, fontFor, shapePoints,
  titleLayout, selectLayout, resultsLayout, pauseLayout,
} from './screens.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_SELECT = 'select';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSE = 'pause';
export const SCREEN_RESULTS = 'results';

const W = FIELD.width;
const H = FIELD.height;

let _frame = 0;
let _cam = null;
let _camKey = '';
let _lastPlayerS = null;
let _wrongWay = false;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function trackLen(track) {
  return (track && typeof track.length === 'number' && track.length > 0) ? track.length : 4000;
}

function curvatureAt(track, s) {
  return normAngle(angleAt(track, s + 26) - angleAt(track, s - 26));
}

function modeLabel(id) {
  try {
    const d = describeMode(id);
    if (typeof d === 'string') return d;
    if (d && typeof d === 'object' && d.name) return d.name;
  } catch (err) { /* fall through */ }
  return String(id || 'Race');
}

function speedLabel(kmh) {
  try {
    const s = formatSpeed(kmh);
    if (typeof s === 'string' && s.length > 0) return s;
    if (typeof s === 'number') return String(Math.round(s));
  } catch (err) { /* fall through */ }
  return String(Math.round(kmh));
}

// --- camera ---------------------------------------------------------------

export function viewFor(world) {
  const player = (world && (world.player || (world.cars && world.cars[0]))) || null;
  const key = (world && world.track ? world.track.id : 'none') + ':' + (world ? world.seed : 0);
  if (!_cam || _camKey !== key) {
    _cam = { x: player ? player.x : 1200, y: player ? player.y : 900, zoom: 0.85 };
    _camKey = key;
  }
  if (player) {
    const topSpeed = (player.def && player.def.topSpeed) || 640;
    const targetZoom = 0.85 - Math.min(0.09, (Math.abs(player.speed || 0) / topSpeed) * 0.09);
    _cam.x += (player.x - _cam.x) * 0.12;
    _cam.y += (player.y - _cam.y) * 0.12;
    _cam.zoom += (targetZoom - _cam.zoom) * 0.06;
  }
  return {
    camX: _cam.x - W / 2 / _cam.zoom,
    camY: _cam.y - H / 2 / _cam.zoom,
    zoom: _cam.zoom,
  };
}

// --- seeded trackside decorations (cached per track) ----------------------

function decorations(track, seed) {
  if (track._decor && track._decorSeed === seed) return track._decor;
  const rng = mulberry32(hashSeed(track.id + ':' + String(seed)));
  const pts = track.points;
  const w = track.width || 72;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    minX = Math.min(minX, pts[i].x); maxX = Math.max(maxX, pts[i].x);
    minY = Math.min(minY, pts[i].y); maxY = Math.max(maxY, pts[i].y);
  }
  // Trees: scattered outside the road, never within w+46px of the centreline.
  const trees = [];
  let tries = 0;
  while (trees.length < 54 && tries < 800) {
    tries++;
    const x = minX - 130 + rng() * (maxX - minX + 260);
    const y = minY - 130 + rng() * (maxY - minY + 260);
    let dMin = Infinity;
    for (let i = 0; i < pts.length; i += 4) {
      const dx = x - pts[i].x, dy = y - pts[i].y;
      const d = dx * dx + dy * dy;
      if (d < dMin) dMin = d;
    }
    if (Math.sqrt(dMin) < w + 46) continue;
    trees.push({ x, y, r: 12 + rng() * 14, tone: rng() });
  }
  // Tyre stacks + numbered corner boards on the sharpest bends.
  const tyres = [];
  const boards = [];
  let boardNo = 0;
  let lastBoardS = -1e9;
  for (let i = 0; i < pts.length; i += 4) {
    const s = track.cum[i];
    const c = curvatureAt(track, s);
    if (Math.abs(c) <= 0.14) continue;
    const p = pts[i];
    const t = tangentAt(track, s);
    const nx = -t.y, ny = t.x;
    const side = -Math.sign(c); // outside of the corner
    if (tyres.length < 12 && i % 8 === 0) {
      tyres.push({ x: p.x + nx * side * (w + 22), y: p.y + ny * side * (w + 22), r: 9 + rng() * 3 });
    }
    if (Math.abs(c) > 0.2 && s - lastBoardS > 420 && boardNo < 8) {
      boardNo++;
      lastBoardS = s;
      boards.push({
        x: p.x + nx * side * (w + 34),
        y: p.y + ny * side * (w + 34),
        n: boardNo,
      });
    }
  }
  // Grandstand near the start line, on the outside of the road.
  const sp = pointAt(track, 0);
  const st = tangentAt(track, 0);
  const gx = sp.x + (-st.y) * (w + 110);
  const gy = sp.y + (st.x) * (w + 110);
  const decor = {
    trees,
    tyres,
    boards,
    grand: { x: gx, y: gy, angle: Math.atan2(st.y, st.x), w: 230, h: 48 },
  };
  track._decor = decor;
  track._decorSeed = seed;
  return decor;
}

// --- skid marks + smoke (per-car, kept in module WeakMaps) ----------------

const _skids = new WeakMap(); // car -> { prev:{x,y}, segs:[{x1,y1,x2,y2,life}] }
const _smoke = new WeakMap(); // car -> [{x,y,r,life,vx,vy,dust}]

function updateSkidsAndSmoke(car) {
  let sk = _skids.get(car);
  if (!sk) {
    sk = { prev: { x: car.x, y: car.y }, segs: [] };
    _skids.set(car, sk);
  }
  const speed = Math.abs(car.speed || 0);
  if (car.drifting && speed > 40) {
    sk.segs.push({ x1: sk.prev.x, y1: sk.prev.y, x2: car.x, y2: car.y, life: 1 });
    if (sk.segs.length > 140) sk.segs.shift();
  }
  for (let i = sk.segs.length - 1; i >= 0; i--) {
    sk.segs[i].life *= 0.985;
    if (sk.segs[i].life < 0.04) sk.segs.splice(i, 1);
  }
  sk.prev.x = car.x;
  sk.prev.y = car.y;

  let parts = _smoke.get(car);
  if (!parts) {
    parts = [];
    _smoke.set(car, parts);
  }
  const rearX = car.x - Math.cos(car.angle) * 16;
  const rearY = car.y - Math.sin(car.angle) * 16;
  if (car.drifting && speed > 40) {
    for (let k = 0; k < 2; k++) {
      parts.push({
        x: rearX + (k === 0 ? 6 : -6), y: rearY + (k === 0 ? 6 : -6),
        r: 5, life: 1, vx: -Math.cos(car.angle) * 12, vy: -Math.sin(car.angle) * 12, dust: false,
      });
    }
  } else if (car.offTrack && speed > 60) {
    parts.push({
      x: rearX, y: rearY, r: 6, life: 0.8,
      vx: -Math.cos(car.angle) * 8, vy: -Math.sin(car.angle) * 8, dust: true,
    });
  }
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= 0.03;
    p.r += 0.55;
    p.x += p.vx * 0.016;
    p.y += p.vy * 0.016;
    if (p.life <= 0) parts.splice(i, 1);
  }
  if (parts.length > 90) parts.splice(0, parts.length - 90);
}

function drawSkidsAndSmoke(ctx, car) {
  const sk = _skids.get(car);
  if (sk) {
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < sk.segs.length; i++) {
      const s = sk.segs[i];
      ctx.strokeStyle = 'rgba(12,16,24,' + (s.life * 0.5).toFixed(3) + ')';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    ctx.restore();
  }
  const parts = _smoke.get(car);
  if (parts) {
    ctx.save();
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      ctx.fillStyle = p.dust
        ? 'rgba(178,158,118,' + (p.life * 0.4).toFixed(3) + ')'
        : 'rgba(226,232,240,' + (p.life * 0.32).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// --- cars -----------------------------------------------------------------

function drawCar(ctx, car, isPlayer, index) {
  ctx.save();
  ctx.translate(car.x, car.y);
  if (isPlayer) {
    ctx.strokeStyle = 'rgba(245,158,11,0.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 27, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.rotate(car.angle);
  const pts = shapePoints(car.def.shape);
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fillStyle = car.def.color;
  ctx.fill();
  ctx.strokeStyle = car.def.dark;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Wheels.
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-13, -12, 9, 4);
  ctx.fillRect(6, -12, 9, 4);
  ctx.fillRect(-13, 8, 9, 4);
  ctx.fillRect(6, 8, 9, 4);
  // Windshield + racing stripe + number.
  ctx.fillStyle = 'rgba(15,23,42,0.85)';
  ctx.fillRect(2, -7, 11, 14);
  ctx.fillStyle = 'rgba(248,250,252,0.8)';
  ctx.fillRect(-18, -2.5, 34, 5);
  ctx.fillStyle = '#ffffff';
  ctx.font = fontFor(11, '800');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(index + 1), -7, 0);
  // Headlights.
  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.arc(20, -6, 1.8, 0, Math.PI * 2);
  ctx.arc(20, 6, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (isPlayer) {
    ctx.save();
    ctx.font = fontFor(11, '800');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = PALETTE.accent;
    ctx.fillText('YOU', car.x, car.y - 34);
    ctx.restore();
  }

  // Speed lines when flat out.
  const kmh = car.speedKmh || 0;
  if (kmh > 175) {
    ctx.save();
    ctx.strokeStyle = 'rgba(248,250,252,0.20)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let k = 0; k < 5; k++) {
      const lat = ((k - 2) * 9) + (((_frame + k * 7) % 5) - 2);
      const back = 30 + ((k * 13 + _frame * 3) % 30);
      const bx = car.x - Math.cos(car.angle) * back - Math.sin(car.angle) * lat;
      const by = car.y - Math.sin(car.angle) * back + Math.cos(car.angle) * lat;
      const ex = bx - Math.cos(car.angle) * (26 + k * 4);
      const ey = by - Math.sin(car.angle) * (26 + k * 4);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// --- world ----------------------------------------------------------------

export function drawWorld(ctx, world, view) {
  _frame++;
  const track = world.track;
  const v = view || viewFor(world);
  const pts = track.points;
  const n = pts.length;
  const w = track.width || 72;
  const seed = (world && typeof world.seed === 'number') ? world.seed : 1;
  const decor = decorations(track, seed);

  ctx.save();
  ctx.scale(v.zoom, v.zoom);
  ctx.translate(-v.camX, -v.camY);

  // Grass: base + two-tone checker patches across the visible area.
  const vx0 = v.camX - 40, vy0 = v.camY - 40;
  const vx1 = v.camX + W / v.zoom + 40, vy1 = v.camY + H / v.zoom + 40;
  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0);
  const cell = 200;
  ctx.fillStyle = PALETTE.grassAlt;
  const gx0 = Math.floor(vx0 / cell), gy0 = Math.floor(vy0 / cell);
  const gx1 = Math.ceil(vx1 / cell), gy1 = Math.ceil(vy1 / cell);
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gy = gy0; gy <= gy1; gy++) {
      if (((gx + gy) & 1) === 0) ctx.fillRect(gx * cell, gy * cell, cell, cell);
    }
  }

  // Trees.
  for (let i = 0; i < decor.trees.length; i++) {
    const t = decor.trees[i];
    ctx.fillStyle = t.tone > 0.5 ? '#14532d' : '#166534';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(34,197,94,0.35)';
    ctx.beginPath();
    ctx.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#451a03';
    ctx.beginPath();
    ctx.arc(t.x, t.y + t.r * 0.5, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Grandstand near the start line.
  const g = decor.grand;
  ctx.save();
  ctx.translate(g.x, g.y);
  ctx.rotate(g.angle);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-g.w / 2, -g.h / 2, g.w, g.h);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-g.w / 2, -g.h / 2, g.w, 10);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 14; c++) {
      ctx.fillStyle = ((r + c) % 2 === 0) ? PALETTE.accent : '#e2e8f0';
      ctx.fillRect(-g.w / 2 + 10 + c * 15, -g.h / 2 + 14 + r * 11, 11, 8);
    }
  }
  ctx.restore();

  // Tyre stacks.
  for (let i = 0; i < decor.tyres.length; i++) {
    const t = decor.tyres[i];
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  // Asphalt ribbon: dark edge, asphalt body, round joins.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < n; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.strokeStyle = '#1c212b';
  ctx.lineWidth = w * 2 + 8;
  ctx.stroke();
  ctx.strokeStyle = PALETTE.asphalt;
  ctx.lineWidth = w * 2;
  ctx.stroke();

  // Red/white kerbs on the curves: short dashes along both edges.
  for (let i = 0; i < n; i += 2) {
    const s = track.cum[i];
    const c = curvatureAt(track, s);
    if (Math.abs(c) <= 0.10) continue;
    const p = pts[i];
    const t = tangentAt(track, s);
    const nx = -t.y, ny = t.x;
    const ang = Math.atan2(t.y, t.x);
    const col = ((i >> 1) % 2 === 0) ? PALETTE.kerbA : PALETTE.kerbB;
    for (let side = -1; side <= 1; side += 2) {
      ctx.save();
      ctx.translate(p.x + nx * side * (w + 4), p.y + ny * side * (w + 4));
      ctx.rotate(ang);
      ctx.fillStyle = col;
      ctx.fillRect(-8, -3.5, 16, 7);
      ctx.restore();
    }
  }

  // Dashed centre line.
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < n; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.setLineDash([18, 22]);
  ctx.strokeStyle = PALETTE.line;
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // START / FINISH checkered line across the road at s = 0.
  const sp = pointAt(track, 0);
  const st = tangentAt(track, 0);
  const sang = Math.atan2(st.y, st.x);
  const snx = -st.y, sny = st.x;
  const cols = 8;
  const sq = (w * 2) / cols;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < cols; col++) {
      const cx = sp.x + snx * (-w + col * sq + sq / 2) + st.x * (row * sq - sq + sq / 2);
      const cy = sp.y + sny * (-w + col * sq + sq / 2) + st.y * (row * sq - sq + sq / 2);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sang);
      ctx.fillStyle = ((row + col) % 2 === 0) ? '#f8fafc' : '#0f172a';
      ctx.fillRect(-sq / 2, -sq / 2, sq, sq);
      ctx.restore();
    }
  }

  // Corner number boards.
  for (let i = 0; i < decor.boards.length; i++) {
    const b = decor.boards[i];
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(b.x, b.y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.font = fontFor(13, '800');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(b.n), b.x, b.y + 0.5);
  }

  // Cars: skid marks + smoke underneath, player on top.
  const cars = world.cars || [];
  for (let i = 0; i < cars.length; i++) updateSkidsAndSmoke(cars[i]);
  for (let i = 0; i < cars.length; i++) {
    const car = cars[i];
    if (car === world.player) continue;
    drawSkidsAndSmoke(ctx, car);
  }
  if (world.player) drawSkidsAndSmoke(ctx, world.player);
  for (let i = 0; i < cars.length; i++) {
    const car = cars[i];
    if (car === world.player) continue;
    drawCar(ctx, car, false, i);
  }
  if (world.player) drawCar(ctx, world.player, true, 0);

  ctx.restore();
}

// --- HUD ------------------------------------------------------------------

function hudPanel(ctx, x, y, w, h) {
  ctx.save();
  ctx.beginPath();
  const r = 10;
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
  ctx.fillStyle = 'rgba(17,24,39,0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(248,250,252,0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

export function drawHUD(ctx, world) {
  const player = world.player || (world.cars && world.cars[0]) || null;
  const track = world.track;
  const laps = world.laps || (track && track.laps) || 3;
  const cars = (world.cars || []).slice();
  cars.sort((a, b) => (a.place || 99) - (b.place || 99));

  // Top-left: LAP + POSITION. world lap counts COMPLETED laps, so the lap
  // on screen is completed + 1, clamped to the race length.
  hudPanel(ctx, 16, 14, 252, 66);
  text(ctx, 'LAP', 32, 34, { size: 12, weight: '800', color: PALETTE.muted });
  text(ctx, Math.min((player ? (player.lap || 0) : 0) + 1, laps) + '/' + laps, 32, 66, { size: 30, weight: '900' });
  text(ctx, 'POS', 150, 34, { size: 12, weight: '800', color: PALETTE.muted });
  text(ctx, 'P' + (player ? (player.place || 1) : 1) + '/' + Math.max(1, cars.length), 150, 66, { size: 30, weight: '900', color: PALETTE.accent });

  // Top-centre: race time, best + last lap, mode.
  hudPanel(ctx, W / 2 - 190, 14, 380, 66);
  const raceTime = (world.phase === 'countdown') ? 0 : (world.raceTime || 0);
  text(ctx, formatTime(raceTime), W / 2, 46, { size: 28, weight: '800', align: 'center' });
  const bestTxt = player && player.bestLap > 0 ? formatTime(player.bestLap) : '--:--.---';
  const lastTxt = player && player.lastLap > 0 ? formatTime(player.lastLap) : '--:--.---';
  text(ctx, 'BEST ' + bestTxt + '   LAST ' + lastTxt, W / 2, 68, { size: 13, color: PALETTE.muted, align: 'center' });

  // Top-right: speed + bar.
  hudPanel(ctx, W - 268, 14, 252, 66);
  const kmh = player ? (player.speedKmh || 0) : 0;
  const label = speedLabel(kmh);
  const hasUnit = label.indexOf('km') >= 0;
  text(ctx, label, W - 32, 52, { size: 30, weight: '900', align: 'right' });
  if (!hasUnit) text(ctx, 'km/h', W - 32, 70, { size: 12, weight: '700', color: PALETTE.muted, align: 'right' });
  const topSpeed = (player && player.def && player.def.topSpeed) || 640;
  const frac = clamp(kmh / (topSpeed * 0.32), 0, 1);
  ctx.save();
  ctx.fillStyle = 'rgba(248,250,252,0.16)';
  ctx.fillRect(W - 236, 62, 180, 8);
  ctx.fillStyle = kmh > 175 ? '#22c55e' : PALETTE.accent;
  ctx.fillRect(W - 236, 62, Math.max(4, 180 * frac), 8);
  ctx.restore();

  // Position tower (left, below the top bar).
  const towerH = 30 + cars.length * 26;
  hudPanel(ctx, 16, 92, 216, towerH);
  text(ctx, 'STANDINGS', 30, 114, { size: 12, weight: '800', color: PALETTE.muted });
  const leader = cars[0] || null;
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    const ry = 126 + i * 26;
    const isPlayer = c === player;
    if (isPlayer) {
      ctx.fillStyle = 'rgba(245,158,11,0.16)';
      ctx.fillRect(20, ry - 2, 208, 24);
    }
    text(ctx, String(c.place || (i + 1)), 30, ry + 16, { size: 15, weight: '800', color: (c.place || 99) === 1 ? PALETTE.accent : PALETTE.text });
    ctx.fillStyle = (c.def && c.def.color) || '#94a3b8';
    ctx.fillRect(52, ry + 5, 12, 12);
    text(ctx, (c.def && c.def.name) || ('Driver ' + (i + 1)), 72, ry + 16, { size: 14, weight: isPlayer ? '800' : '' });
    let gap = '';
    if (i === 0) gap = 'LEADER';
    else if (c.finished && leader && leader.finished) gap = '+' + ((c.finishTime || 0) - (leader.finishTime || 0)).toFixed(1) + 's';
    else if (leader) gap = '+' + Math.max(0, Math.round((leader.progress || 0) - (c.progress || 0))) + 'm';
    text(ctx, gap, 224, ry + 16, { size: 12, color: PALETTE.muted, align: 'right' });
  }

  // Minimap (bottom-right): track outline + car dots.
  const mw = 220, mh = 150;
  const mx = W - mw - 16, my = H - mh - 16;
  hudPanel(ctx, mx, my, mw, mh);
  text(ctx, (track && track.name ? track.name.toUpperCase() : 'TRACK'), mx + 12, my + 18, { size: 11, weight: '800', color: PALETTE.muted });
  if (track && track.points && track.points.length > 2) {
    if (!track._mini) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < track.points.length; i++) {
        minX = Math.min(minX, track.points[i].x); maxX = Math.max(maxX, track.points[i].x);
        minY = Math.min(minY, track.points[i].y); maxY = Math.max(maxY, track.points[i].y);
      }
      const sc = Math.min((mw - 28) / Math.max(1, maxX - minX), (mh - 36) / Math.max(1, maxY - minY));
      track._mini = { minX, minY, sc, ox: mx + (mw - (maxX - minX) * sc) / 2, oy: my + 26 + (mh - 26 - (maxY - minY) * sc) / 2 };
    }
    const mm = track._mini;
    const mapPt = (px, py) => ({ x: mm.ox + (px - mm.minX) * mm.sc, y: mm.oy + (py - mm.minY) * mm.sc });
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= track.points.length; i++) {
      const p = mapPt(track.points[i % track.points.length].x, track.points[i % track.points.length].y);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(248,250,252,0.55)';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.stroke();
    // Start marker.
    const sp = mapPt(track.points[0].x, track.points[0].y);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(sp.x - 3, sp.y - 3, 6, 6);
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const p = mapPt(c.x, c.y);
      const isPlayer = c === player;
      ctx.fillStyle = isPlayer ? '#ffffff' : ((c.def && c.def.color) || '#94a3b8');
      ctx.beginPath();
      ctx.arc(p.x, p.y, isPlayer ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      if (isPlayer) {
        ctx.strokeStyle = PALETTE.accent;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Countdown overlay.
  if (world.phase === 'countdown') {
    const c = (typeof world.countdown === 'number') ? world.countdown : 3;
    const label = c > 0.05 ? String(Math.max(1, Math.ceil(c))) : 'GO!';
    ctx.save();
    ctx.font = fontFor(150, '900');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(4,8,16,0.85)';
    ctx.strokeText(label, W / 2, H / 2 - 20);
    ctx.fillStyle = label === 'GO!' ? '#22c55e' : PALETTE.accent;
    ctx.fillText(label, W / 2, H / 2 - 20);
    ctx.restore();
    text(ctx, 'GET READY', W / 2, H / 2 + 80, { size: 22, weight: '800', color: PALETTE.text, align: 'center' });
  } else if (world.phase === 'racing' && (world.raceTime || 0) < 0.75) {
    ctx.save();
    ctx.font = fontFor(110, '900');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(4,8,16,0.85)';
    ctx.strokeText('GO!', W / 2, H / 2 - 20);
    ctx.fillStyle = '#22c55e';
    ctx.fillText('GO!', W / 2, H / 2 - 20);
    ctx.restore();
  }

  // FINAL LAP banner: player is on the last lap (completed laps = laps - 1).
  if (world.phase === 'racing' && player && player.lap === laps - 1 && laps > 1) {
    ctx.save();
    ctx.fillStyle = PALETTE.accent;
    const bw = 260, bh = 40;
    ctx.beginPath();
    ctx.moveTo(W / 2 - bw / 2 + 8, 92);
    ctx.lineTo(W / 2 + bw / 2 - 8, 92);
    ctx.arcTo(W / 2 + bw / 2, 92, W / 2 + bw / 2, 100, 8);
    ctx.lineTo(W / 2 + bw / 2, 92 + bh - 8);
    ctx.arcTo(W / 2 + bw / 2, 92 + bh, W / 2 + bw / 2 - 8, 92 + bh, 8);
    ctx.lineTo(W / 2 - bw / 2 + 8, 92 + bh);
    ctx.arcTo(W / 2 - bw / 2, 92 + bh, W / 2 - bw / 2, 92 + bh - 8, 8);
    ctx.lineTo(W / 2 - bw / 2, 100);
    ctx.arcTo(W / 2 - bw / 2, 92, W / 2 - bw / 2 + 8, 92, 8);
    ctx.closePath();
    ctx.fill();
    text(ctx, 'FINAL LAP', W / 2, 92 + 27, { size: 22, weight: '900', color: '#111827', align: 'center' });
    ctx.restore();
  }

  // Wrong-way indicator: player s decreasing while racing.
  if (world.phase === 'racing' && player) {
    const len = trackLen(track);
    let delta = 0;
    if (_lastPlayerS !== null && typeof player.s === 'number') {
      delta = player.s - _lastPlayerS;
      if (delta < -len / 2) delta += len;
      if (delta > len / 2) delta -= len;
    }
    _wrongWay = delta < -0.5 && (player.speedKmh || 0) > 15;
    _lastPlayerS = player.s;
    if (_wrongWay && (_frame % 40) < 28) {
      ctx.save();
      ctx.fillStyle = 'rgba(220,38,38,0.92)';
      ctx.fillRect(W / 2 - 150, H / 2 + 96, 300, 46);
      text(ctx, 'WRONG WAY!', W / 2, H / 2 + 127, { size: 24, weight: '900', color: '#ffffff', align: 'center' });
      ctx.restore();
    }
  } else {
    _lastPlayerS = player ? player.s : null;
    _wrongWay = false;
  }

  // Mode tag (bottom-left, small, off the road).
  text(ctx, modeLabel(world.mode).toUpperCase(), 20, H - 22, { size: 13, weight: '800', color: PALETTE.muted });
}

// --- full screens (delegated to screens.js) --------------------------------

export function drawTitle(ctx, ui) {
  titleLayout(ctx, ui || {});
}

export function drawSelect(ctx, ui) {
  selectLayout(ctx, ui || {});
}

export function drawResults(ctx, world, ui) {
  resultsLayout(ctx, world || {}, ui || {});
}

export function drawPause(ctx) {
  pauseLayout(ctx);
}
