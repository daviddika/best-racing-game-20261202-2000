// APEX DRIFT — screens.js
// Shared panel/button helpers plus the full-screen layouts (title, race
// setup, results, pause). Pure canvas 2D, PALETTE + FONT only, no images.
// Layout functions record clickable zones on the `ui` object so main.js can
// hit-test mouse clicks with selectHit(ui, x, y).

import { FIELD, PALETTE, FONT, CARS, TRACKS, MODES, BEST_KEY } from './config.js';
import { formatTime, describeMode, gpPointsFor } from './modes.js';

const W = FIELD.width;
const H = FIELD.height;

export function fontFamily() {
  return (typeof FONT === 'string' && FONT.length > 0) ? FONT : 'system-ui, sans-serif';
}

export function fontFor(size, weight) {
  return (weight ? weight + ' ' : '') + size + 'px ' + fontFamily();
}

// --- text ---------------------------------------------------------------

export function text(ctx, str, x, y, opts) {
  const o = opts || {};
  ctx.save();
  ctx.font = fontFor(o.size || 16, o.weight || '');
  ctx.textAlign = o.align || 'left';
  ctx.textBaseline = o.baseline || 'alphabetic';
  ctx.fillStyle = o.color || PALETTE.text;
  if (typeof o.alpha === 'number') ctx.globalAlpha = o.alpha;
  ctx.fillText(String(str), x, y);
  ctx.restore();
}

export function wrapText(ctx, str, maxWidth, size, weight) {
  ctx.save();
  ctx.font = fontFor(size || 13, weight || '');
  const words = String(str).split(/\s+/);
  const lines = [];
  let line = '';
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + ' ' + words[i] : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = words[i];
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  ctx.restore();
  return lines;
}

function rr(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.arcTo(x + w, y, x + w, y + rad, rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x + rad, y + h);
  ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.lineTo(x, y + rad);
  ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
}

// --- shared widgets ------------------------------------------------------

export function panel(ctx, x, y, w, h, title) {
  ctx.save();
  rr(ctx, x, y, w, h, 12);
  ctx.fillStyle = PALETTE.panel;
  ctx.globalAlpha = 0.92;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(248,250,252,0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (title) {
    text(ctx, title, x + 16, y + 26, { size: 15, weight: '700', color: PALETTE.accent });
    ctx.strokeStyle = 'rgba(248,250,252,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 14, y + 36);
    ctx.lineTo(x + w - 14, y + 36);
    ctx.stroke();
  }
  ctx.restore();
}

export function button(ctx, x, y, w, h, label, selected, opts) {
  const o = opts || {};
  ctx.save();
  rr(ctx, x, y, w, h, 10);
  if (o.filled) {
    ctx.fillStyle = PALETTE.accent;
    ctx.fill();
  } else if (selected) {
    ctx.fillStyle = 'rgba(245,158,11,0.18)';
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(17,24,39,0.9)';
    ctx.fill();
  }
  ctx.strokeStyle = selected ? PALETTE.accent : 'rgba(248,250,252,0.22)';
  ctx.lineWidth = selected ? 3 : 1.5;
  ctx.stroke();
  const color = o.filled ? '#111827' : (selected ? PALETTE.accent : PALETTE.text);
  text(ctx, label, x + w / 2, y + h / 2 + (o.size || 18) * 0.36, {
    size: o.size || 18, weight: '700', color, align: 'center',
  });
  if (o.sub) {
    text(ctx, o.sub, x + w / 2, y + h - 12, { size: 12, weight: '', color: o.filled ? '#111827' : PALETTE.muted, align: 'center' });
  }
  ctx.restore();
}

// --- car silhouettes (single source; render.js imports shapePoints) ------

// Local coords, nose pointing +x. Car body is ~40px long, ~20px wide.
export function shapePoints(shape) {
  switch (shape) {
    case 'wedge':
      return [[21, -7], [6, -10], [-13, -10], [-19, -5], [-19, 5], [-13, 10], [6, 10]];
    case 'dart':
      return [[23, 0], [8, -6], [-8, -9], [-18, -9], [-14, 0], [-18, 9], [-8, 9], [8, 6]];
    case 'long':
      return [[25, -6], [12, -8], [-14, -8], [-20, -4], [-20, 4], [-14, 8], [12, 8], [25, 6]];
    case 'box':
      return [[-19, -10], [19, -10], [19, 10], [-19, 10]];
    case 'round':
      return [[15, -9], [6, -11], [-8, -11], [-17, -6], [-17, 6], [-8, 11], [6, 11], [15, 9]];
    case 'wide':
      return [[-17, -13], [17, -13], [19, -8], [19, 8], [17, 13], [-17, 13]];
    default:
      return [[-19, -9], [19, -9], [19, 9], [-19, 9]];
  }
}

export function drawCarTop(ctx, def, cx, cy, scale, opts) {
  const o = opts || {};
  const s = scale || 1;
  const pts = shapePoints(def.shape);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fillStyle = def.color;
  ctx.fill();
  ctx.strokeStyle = def.dark;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Windshield + racing stripe.
  ctx.fillStyle = 'rgba(15,23,42,0.85)';
  ctx.fillRect(2, -7, 11, 14);
  ctx.fillStyle = 'rgba(248,250,252,0.8)';
  ctx.fillRect(-18, -2.5, 34, 5);
  // Wheels.
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-13, -11, 9, 4);
  ctx.fillRect(6, -11, 9, 4);
  ctx.fillRect(-13, 7, 9, 4);
  ctx.fillRect(6, 7, 9, 4);
  if (o.number !== undefined && o.number !== null) {
    ctx.fillStyle = '#ffffff';
    ctx.font = fontFor(11, '800');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(o.number), -7, 0);
  }
  ctx.restore();
}

function statBar(ctx, x, y, w, label, frac, color) {
  text(ctx, label, x, y + 9, { size: 10, weight: '700', color: PALETTE.muted });
  ctx.save();
  ctx.fillStyle = 'rgba(248,250,252,0.14)';
  ctx.fillRect(x + 34, y, w - 34, 7);
  ctx.fillStyle = color;
  ctx.fillRect(x + 34, y, Math.max(4, (w - 34) * Math.max(0, Math.min(1, frac))), 7);
  ctx.restore();
}

export function carCard(ctx, carDef, x, y, selected, opts) {
  const o = opts || {};
  const w = o.w || 196;
  const h = o.h || 168;
  ctx.save();
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = selected ? 'rgba(245,158,11,0.16)' : 'rgba(17,24,39,0.92)';
  ctx.fill();
  ctx.strokeStyle = selected ? PALETTE.accent : 'rgba(248,250,252,0.18)';
  ctx.lineWidth = selected ? 3 : 1.5;
  ctx.stroke();
  text(ctx, carDef.name, x + 12, y + 22, { size: 17, weight: '800' });
  text(ctx, (o.index !== undefined ? '#' + (o.index + 1) + '  ' : '') + carDef.shape.toUpperCase(), x + w - 12, y + 20, { size: 11, weight: '700', color: PALETTE.muted, align: 'right' });
  drawCarTop(ctx, carDef, x + w / 2, y + 58, 1.05, { number: (o.index !== undefined ? o.index + 1 : null) });
  const descLines = wrapText(ctx, carDef.desc || '', w - 24, 11);
  descLines.slice(0, 2).forEach((ln, i) => {
    text(ctx, ln, x + 12, y + 92 + i * 14, { size: 11, color: PALETTE.muted });
  });
  statBar(ctx, x + 12, y + 122, w - 24, 'SPD', (carDef.topSpeed || 600) / 660, carDef.color);
  statBar(ctx, x + 12, y + 136, w - 24, 'GRIP', carDef.grip || 0.8, carDef.color);
  statBar(ctx, x + 12, y + 150, w - 24, 'HDL', (carDef.handling || 1) / 1.2, carDef.color);
  ctx.restore();
}

export function trackCard(ctx, trackDef, x, y, selected, opts) {
  const o = opts || {};
  const w = o.w || 400;
  const h = o.h || 168;
  ctx.save();
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = selected ? 'rgba(245,158,11,0.16)' : 'rgba(17,24,39,0.92)';
  ctx.fill();
  ctx.strokeStyle = selected ? PALETTE.accent : 'rgba(248,250,252,0.18)';
  ctx.lineWidth = selected ? 3 : 1.5;
  ctx.stroke();
  // Mini track outline from the control points.
  const pts = trackDef.points || [];
  if (pts.length > 2) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      minX = Math.min(minX, pts[i][0]); maxX = Math.max(maxX, pts[i][0]);
      minY = Math.min(minY, pts[i][1]); maxY = Math.max(maxY, pts[i][1]);
    }
    const bw = Math.max(1, maxX - minX), bh = Math.max(1, maxY - minY);
    const sc = Math.min((w - 48) / bw, 62 / bh);
    const ox = x + (w - bw * sc) / 2;
    const oy = y + 66;
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= pts.length; i++) {
      const p = pts[i % pts.length];
      const px = ox + (p[0] - minX) * sc;
      const py = oy + (p[1] - minY) * sc;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = trackDef.accent || PALETTE.accent;
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.stroke();
    // Start marker.
    const sp = pts[0];
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(ox + (sp[0] - minX) * sc, oy + (sp[1] - minY) * sc, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  text(ctx, trackDef.name, x + 14, y + 24, { size: 18, weight: '800' });
  text(ctx, (trackDef.laps || 3) + ' LAPS', x + w - 14, y + 22, { size: 12, weight: '700', color: trackDef.accent || PALETTE.accent, align: 'right' });
  const descLines = wrapText(ctx, trackDef.desc || '', w - 28, 12);
  descLines.slice(0, 2).forEach((ln, i) => {
    text(ctx, ln, x + 14, y + 148 + i * 15, { size: 12, color: PALETTE.muted });
  });
  ctx.restore();
}

// --- best records ---------------------------------------------------------

export function readBest() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;
    return data;
  } catch (err) {
    return null;
  }
}

function bestLapText(best) {
  if (!best) return null;
  const t = (typeof best.bestLap === 'number' && best.bestLap > 0) ? best.bestLap
    : (typeof best.lap === 'number' && best.lap > 0) ? best.lap : 0;
  if (!t) return null;
  const trackName = best.trackName || best.track || '';
  const carName = best.carName || best.car || '';
  return { time: formatTime(t), track: trackName, car: carName };
}

function modeName(id) {
  try {
    const d = describeMode(id);
    if (typeof d === 'string') return d;
    if (d && typeof d === 'object' && d.name) return d.name;
  } catch (err) { /* fall through */ }
  const m = (MODES || []).find((mm) => mm.id === id);
  return m ? m.name : String(id || '');
}

function modeDesc(id) {
  try {
    const d = describeMode(id);
    if (typeof d === 'string') return d;
    if (d && typeof d === 'object' && d.desc) return d.desc;
  } catch (err) { /* fall through */ }
  const m = (MODES || []).find((mm) => mm.id === id);
  return m ? (m.desc || '') : '';
}

// Resolve a selection that may be an index or an id string.
function resolveIndex(list, value, fallback) {
  if (typeof value === 'number' && value >= 0 && value < list.length) return value;
  if (typeof value === 'string') {
    const i = list.findIndex((e) => e.id === value);
    if (i >= 0) return i;
  }
  return fallback;
}

function resolveSel(ui) {
  const u = ui || {};
  return {
    mode: resolveIndex(MODES, (u.modeIndex !== undefined ? u.modeIndex : u.mode), 1),
    track: resolveIndex(TRACKS, (u.trackIndex !== undefined ? u.trackIndex : u.track), 0),
    car: resolveIndex(CARS, (u.carIndex !== undefined ? u.carIndex : u.car), 0),
    reverse: !!u.reverse,
    focus: u.focus || 'go',
  };
}

// --- drawScreen adapter (used by main.js) ---------------------------------
// Dispatches on the ui screen name to the layout for that screen. The
// layouts record click zones on ui._zones for mouse hit-testing.
export function drawScreen(ctx, ui) {
  const u = ui || {};
  if (u.paused) { pauseLayout(ctx); return; }
  if (u.screen === 'select') { selectLayout(ctx, u); return; }
  if (u.screen === 'results') { resultsLayout(ctx, u.world || {}, u); return; }
  titleLayout(ctx, u);
}

// --- title screen ---------------------------------------------------------

export function titleLayout(ctx, ui) {
  const u = ui || {};
  ctx.save();
  // Translucent enough that the attract-mode race behind the title reads
  // through — the cover shot should show a racing game, not a black panel.
  ctx.fillStyle = 'rgba(4,8,16,0.58)';
  ctx.fillRect(0, 0, W, H);
  // Checkered flag strip across the top.
  for (let x = 0; x < W; x += 16) {
    ctx.fillStyle = ((x / 16) % 2 === 0) ? '#f8fafc' : '#0f172a';
    ctx.fillRect(x, 0, 16, 14);
  }
  ctx.fillStyle = PALETTE.accent;
  ctx.fillRect(0, 14, W, 3);

  const title = 'APEX DRIFT';
  ctx.font = fontFor(92, '900');
  const tw = ctx.measureText(title).width;
  const tx = (W - tw) / 2;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = PALETTE.text;
  ctx.fillText('APEX ', tx, 208);
  const apexW = ctx.measureText('APEX ').width;
  ctx.fillStyle = PALETTE.accent;
  ctx.fillText('DRIFT', tx + apexW, 208);
  ctx.fillStyle = PALETTE.accent;
  ctx.fillRect(tx, 224, tw, 4);

  text(ctx, 'Six cars. Three tracks. One champion.', W / 2, 262, { size: 22, color: PALETTE.muted, align: 'center' });

  // Best records panel.
  const best = bestLapText(u.best || readBest());
  panel(ctx, W / 2 - 300, 292, 600, 104, 'BEST LAP');
  if (best) {
    text(ctx, best.time, W / 2 - 284, 356, { size: 40, weight: '800', color: PALETTE.accent });
    const where = [best.track, best.car].filter(Boolean).join('  ·  ');
    if (where) text(ctx, where, W / 2 + 284, 352, { size: 16, color: PALETTE.text, align: 'right' });
  } else {
    text(ctx, 'No best lap yet — set one in Time Trial.', W / 2, 352, { size: 18, color: PALETTE.muted, align: 'center' });
  }

  // Controls grid. Panel is tall enough for all three rows: the third row
  // used to sit on the panel's bottom edge and render half-clipped.
  panel(ctx, W / 2 - 300, 416, 600, 128, 'CONTROLS');
  const controls = [
    ['W / UP', 'throttle'], ['S / DOWN', 'brake'], ['A / D', 'steer'],
    ['SPACE', 'drift'], ['P', 'pause'], ['M', 'mute'],
    ['R', 'restart'], ['ENTER', 'confirm'], ['ESC', 'back'],
  ];
  for (let i = 0; i < controls.length; i++) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const cx = W / 2 - 284 + col * 200;
    const cy = 466 + row * 26;
    text(ctx, controls[i][0], cx, cy, { size: 14, weight: '800', color: PALETTE.accent });
    text(ctx, controls[i][1], cx + 92, cy, { size: 14, color: PALETTE.text });
  }

  // Blinking call to action.
  const blink = (typeof Date !== 'undefined' ? Date.now() : 0) % 1000 < 650;
  if (blink) {
    text(ctx, 'PRESS ENTER OR CLICK TO RACE', W / 2, 596, { size: 26, weight: '800', color: PALETTE.accent, align: 'center' });
  }
  text(ctx, 'An original top-down racer — keyboard + mouse, no downloads.', W / 2, 668, { size: 13, color: PALETTE.muted, align: 'center' });

  u._zones = [{ kind: 'race', x: 0, y: 0, w: W, h: H }];
  ctx.restore();
}

// --- race setup screen ----------------------------------------------------

export function selectLayout(ctx, ui) {
  const u = ui || {};
  const sel = resolveSel(u);
  u.mode = sel.mode;
  u.track = sel.track;
  u.car = sel.car;
  u.reverse = sel.reverse;
  ctx.save();
  ctx.fillStyle = 'rgba(4,8,16,0.88)';
  ctx.fillRect(0, 0, W, H);

  text(ctx, 'CHOOSE YOUR RACE', 24, 44, { size: 30, weight: '900' });
  text(ctx, 'Arrows or mouse to pick · ENTER to race · ESC for title', W - 24, 40, { size: 14, color: PALETTE.muted, align: 'right' });

  const zones = [];
  const margin = 24;
  const gap = 16;
  const colW = (W - margin * 2 - gap * 2) / 3;

  // Modes.
  text(ctx, 'MODE', margin, 74, { size: 14, weight: '800', color: sel.focus === 'mode' ? PALETTE.accent : PALETTE.muted });
  for (let i = 0; i < MODES.length; i++) {
    const x = margin + i * (colW + gap);
    const y = 82;
    const m = MODES[i];
    const selected = sel.mode === i;
    ctx.save();
    rr(ctx, x, y, colW, 84, 10);
    ctx.fillStyle = selected ? 'rgba(245,158,11,0.16)' : 'rgba(17,24,39,0.92)';
    ctx.fill();
    ctx.strokeStyle = selected ? PALETTE.accent : 'rgba(248,250,252,0.18)';
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.stroke();
    text(ctx, m.name, x + 16, y + 32, { size: 20, weight: '800', color: selected ? PALETTE.accent : PALETTE.text });
    text(ctx, modeDesc(m.id), x + 16, y + 60, { size: 13, color: PALETTE.muted });
    ctx.restore();
    zones.push({ kind: 'mode', index: i, x, y, w: colW, h: 84 });
  }

  // Tracks.
  text(ctx, 'TRACK', margin, 194, { size: 14, weight: '800', color: sel.focus === 'track' ? PALETTE.accent : PALETTE.muted });
  for (let i = 0; i < TRACKS.length; i++) {
    const x = margin + i * (colW + gap);
    trackCard(ctx, TRACKS[i], x, 202, sel.track === i, { w: colW, h: 168 });
    zones.push({ kind: 'track', index: i, x, y: 202, w: colW, h: 168 });
  }

  // Cars.
  text(ctx, 'CAR', margin, 398, { size: 14, weight: '800', color: sel.focus === 'car' ? PALETTE.accent : PALETTE.muted });
  const carGap = 12;
  const carW = (W - margin * 2 - carGap * 5) / 6;
  for (let i = 0; i < CARS.length; i++) {
    const x = margin + i * (carW + carGap);
    carCard(ctx, CARS[i], x, 406, sel.car === i, { w: carW, h: 168, index: i });
    zones.push({ kind: 'car', index: i, x, y: 406, w: carW, h: 168 });
  }

  // Bottom row: reverse toggle + GO.
  const by = 596;
  button(ctx, margin, by, 300, 56, 'REVERSE: ' + (sel.reverse ? 'ON' : 'OFF'), sel.focus === 'reverse', { size: 17 });
  zones.push({ kind: 'reverse', index: 0, x: margin, y: by, w: 300, h: 56 });
  text(ctx, modeName(MODES[sel.mode].id) + '  ·  ' + TRACKS[sel.track].name + '  ·  ' + CARS[sel.car].name + (sel.reverse ? '  ·  REVERSED' : ''), W / 2, by + 34, { size: 15, color: PALETTE.text, align: 'center' });
  button(ctx, W - margin - 300, by, 300, 56, 'RACE!', sel.focus === 'go', { size: 22, filled: true });
  zones.push({ kind: 'go', index: 0, x: W - margin - 300, y: by, w: 300, h: 56 });
  text(ctx, 'ENTER: race    R: random car    ESC: title', W / 2, 686, { size: 13, color: PALETTE.muted, align: 'center' });

  u._zones = zones;
  ctx.restore();
}

// Hit-test a click against the zones recorded by the last selectLayout call
// (or titleLayout, which records one full-screen 'race' zone).
export function selectHit(ui, x, y) {
  const zones = (ui && ui._zones) || [];
  for (let i = zones.length - 1; i >= 0; i--) {
    const z = zones[i];
    if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) return z;
  }
  return null;
}

// --- results screen -------------------------------------------------------

function resultsOf(world) {
  if (!world) return [];
  const res = world.results;
  if (Array.isArray(res) && res.length > 0) {
    const leaderTime = (typeof res[0].totalTime === 'number' ? res[0].totalTime
      : typeof res[0].finishTime === 'number' ? res[0].finishTime
      : typeof res[0].time === 'number' ? res[0].time : 0);
    return res.map((r, i) => {
      const totalTime = (typeof r.totalTime === 'number' ? r.totalTime
        : typeof r.finishTime === 'number' ? r.finishTime
        : typeof r.time === 'number' ? r.time : 0);
      return {
        place: (typeof r.place === 'number' ? r.place : i + 1),
        name: r.name || (r.car && r.car.def && r.car.def.name) || (r.def && r.def.name) || ('Driver ' + (i + 1)),
        color: r.color || (r.car && r.car.def && r.car.def.color) || (r.def && r.def.color) || '#94a3b8',
        bestLap: (typeof r.bestLap === 'number' ? r.bestLap : 0),
        totalTime,
        // Gap to the winner from finish times; DNF rows (time 0) stay null.
        gap: (i === 0 || !totalTime || !leaderTime) ? null : totalTime - leaderTime,
        finished: r.finished !== false && !r.dnf,
      };
    });
  }
  const cars = Array.isArray(world.cars) ? world.cars.slice() : [];
  if (cars.length === 0) return [];
  cars.sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
    return (b.progress || 0) - (a.progress || 0);
  });
  const leader = cars[0];
  return cars.map((c, i) => ({
    place: i + 1,
    name: (c.def && c.def.name) || ('Driver ' + (i + 1)),
    color: (c.def && c.def.color) || '#94a3b8',
    bestLap: c.bestLap || 0,
    totalTime: c.finishTime || 0,
    gap: (i === 0) ? 0 : (c.finished && leader.finished ? (c.finishTime - leader.finishTime) : null),
    gapMeters: (i === 0) ? 0 : Math.max(0, Math.round((leader.progress || 0) - (c.progress || 0))),
    finished: !!c.finished,
  }));
}

export function resultsLayout(ctx, world, ui) {
  const u = ui || {};
  const w = world || {};
  const rows = resultsOf(w);
  const isGp = w.mode === 'gp';
  const standings = (isGp && Array.isArray(w.standings) && w.standings.length > 0) ? w.standings : null;
  ctx.save();
  ctx.fillStyle = 'rgba(4,8,16,0.84)';
  ctx.fillRect(0, 0, W, H);

  const title = w.mode === 'trial' ? 'TIME TRIAL — RESULTS' : 'RACE COMPLETE';
  text(ctx, title, W / 2, 66, { size: 40, weight: '900', align: 'center' });
  const sub = [modeName(w.mode || 'race'), (w.track && (w.track.name || (w.track.def && w.track.def.name))) || '', w.reverse ? 'REVERSED' : '']
    .filter(Boolean).join('  ·  ');
  if (sub) text(ctx, sub, W / 2, 96, { size: 16, color: PALETTE.muted, align: 'center' });

  // Race table.
  const tx = W / 2 - 400;
  const ty = 122;
  const rowH = 44;
  const tableH = 40 + rows.length * rowH + 16;
  panel(ctx, tx, ty, 800, tableH, 'RESULTS');
  text(ctx, 'PLACE', tx + 24, ty + 62, { size: 13, weight: '800', color: PALETTE.muted });
  text(ctx, 'DRIVER', tx + 120, ty + 62, { size: 13, weight: '800', color: PALETTE.muted });
  text(ctx, 'BEST LAP', tx + 480, ty + 62, { size: 13, weight: '800', color: PALETTE.muted });
  text(ctx, 'GAP', tx + 640, ty + 62, { size: 13, weight: '800', color: PALETTE.muted });
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const ry = ty + 78 + i * rowH;
    const highlight = (w.player && r.name === (w.player.def && w.player.def.name));
    if (highlight) {
      ctx.fillStyle = 'rgba(245,158,11,0.14)';
      ctx.fillRect(tx + 8, ry - 22, 784, rowH - 6);
    }
    const placeText = r.place === 1 ? '1st' : r.place === 2 ? '2nd' : r.place === 3 ? '3rd' : r.place + 'th';
    text(ctx, placeText, tx + 24, ry + 6, { size: 20, weight: '800', color: r.place === 1 ? PALETTE.accent : PALETTE.text });
    ctx.fillStyle = r.color;
    ctx.fillRect(tx + 120, ry - 14, 14, 14);
    text(ctx, r.name, tx + 144, ry + 6, { size: 18, weight: '700' });
    // 'YOU' tag at a fixed offset clear of the longest driver name.
    if (highlight) text(ctx, 'YOU', tx + 280, ry + 6, { size: 12, weight: '800', color: PALETTE.accent });
    text(ctx, r.bestLap > 0 ? formatTime(r.bestLap) : '—', tx + 480, ry + 6, { size: 18 });
    let gapText = '—';
    if (r.place === 1) gapText = r.totalTime > 0 ? formatTime(r.totalTime) : 'LEADER';
    else if (typeof r.gap === 'number') gapText = '+' + r.gap.toFixed(3) + 's';
    else if (typeof r.gapMeters === 'number') gapText = '+' + r.gapMeters + 'm';
    else if (!r.finished) gapText = 'DNF';
    text(ctx, gapText, tx + 640, ry + 6, { size: 18, color: PALETTE.muted });
  }

  // GP standings, when the world carries them.
  let fy = ty + tableH + 24;
  if (standings) {
    const sh = 40 + standings.length * 30 + 16;
    panel(ctx, tx, fy, 800, sh, 'CHAMPIONSHIP STANDINGS');
    for (let i = 0; i < standings.length; i++) {
      const s = standings[i];
      const sy = fy + 62 + i * 30;
      const sName = s.name || (s.car && s.car.def && s.car.def.name) || ('Driver ' + (i + 1));
      const sColor = s.color || (s.car && s.car.def && s.car.def.color) || '#94a3b8';
      const sPts = (typeof s.points === 'number') ? s.points : gpPointsFor(i + 1);
      text(ctx, (i + 1) + '.', tx + 24, sy, { size: 16, weight: '800' });
      ctx.fillStyle = sColor;
      ctx.fillRect(tx + 64, sy - 11, 12, 12);
      text(ctx, sName, tx + 88, sy, { size: 16 });
      text(ctx, sPts + ' pts', tx + 700, sy, { size: 16, weight: '700', color: PALETTE.accent, align: 'right' });
    }
    fy += sh + 24;
  }

  text(ctx, 'ENTER: next race      R: retry      ESC: title', W / 2, Math.min(H - 24, fy + 8), { size: 16, color: PALETTE.muted, align: 'center' });
  u._zones = [{ kind: 'next', x: 0, y: 0, w: W, h: H }];
  ctx.restore();
}

// --- pause screen ---------------------------------------------------------

export function pauseLayout(ctx) {
  ctx.save();
  ctx.fillStyle = 'rgba(4,8,16,0.66)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'PAUSED', W / 2, 300, { size: 64, weight: '900', align: 'center' });
  panel(ctx, W / 2 - 260, 330, 520, 120, 'PAUSED');
  text(ctx, 'P / ESC — resume', W / 2, 392, { size: 18, align: 'center' });
  text(ctx, 'R — restart race      M — mute', W / 2, 424, { size: 18, align: 'center' });
  ctx.restore();
}
