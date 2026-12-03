// APEX DRIFT — tracks.js
// Catmull-Rom closed-loop centerline, resampled every ~8px.
// Pure functions; no Math.random.

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    y: 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  };
}

function wrap(v, n) { let r = v % n; return r < 0 ? r + n : r; }

export function buildTrack(def) {
  const ctrl = def.points;
  const n = ctrl.length;
  // Dense Catmull-Rom samples, then resample at ~8px arc length.
  const dense = [];
  const perSeg = 32;
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[wrap(i - 1, n)], p1 = ctrl[i], p2 = ctrl[wrap(i + 1, n)], p3 = ctrl[wrap(i + 2, n)];
    for (let j = 0; j < perSeg; j++) dense.push(catmullRom(p0, p1, p2, p3, j / perSeg));
  }
  // Cumulative lengths on dense polyline.
  const dcum = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    dcum.push(dcum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = dcum[dense.length];
  const step = 8;
  const count = Math.max(64, Math.round(total / step));
  const points = [];
  const cum = [0];
  let di = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / count) * total;
    while (di < dense.length - 1 && dcum[di + 1] < target) di++;
    const a = dense[di], b = dense[(di + 1) % dense.length];
    const segLen = Math.max(1e-6, dcum[di + 1] - dcum[di]);
    const f = Math.min(1, Math.max(0, (target - dcum[di]) / segLen));
    points.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
    if (k > 0) cum.push(cum[k - 1] + Math.hypot(points[k].x - points[k - 1].x, points[k].y - points[k - 1].y));
  }
  // True length: close the loop.
  const closing = Math.hypot(points[0].x - points[points.length - 1].x, points[0].y - points[points.length - 1].y);
  const length = cum[cum.length - 1] + closing;
  return { def, points, cum, length, width: def.width, name: def.name, laps: def.laps || 3, id: def.id };
}

function segIndex(track, s) {
  const n = track.points.length;
  // Binary search cum for s.
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (track.cum[mid] <= s) lo = mid; else hi = mid - 1;
  }
  return lo;
}

export function pointAt(track, s) {
  const len = track.length;
  s = wrap(s, len);
  const i = segIndex(track, s);
  const n = track.points.length;
  const a = track.points[i], b = track.points[(i + 1) % n];
  const segLen = Math.max(1e-6, (track.cum[(i + 1) % n] || len) - track.cum[i] + (i === n - 1 ? 0 : 0));
  // For the last segment the next cum wraps to length.
  const nextCum = i === n - 1 ? len : track.cum[i + 1];
  const f = Math.min(1, Math.max(0, (s - track.cum[i]) / Math.max(1e-6, nextCum - track.cum[i])));
  void segLen;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

export function tangentAt(track, s) {
  const a = pointAt(track, s - 4), b = pointAt(track, s + 4);
  const dx = b.x - a.x, dy = b.y - a.y, m = Math.hypot(dx, dy) || 1;
  return { x: dx / m, y: dy / m };
}

export function angleAt(track, s) {
  const t = tangentAt(track, s);
  return Math.atan2(t.y, t.x);
}

// Nearest centerline point. hintS focuses the search window first (fast path
// during gameplay); falls back to a full scan when the hint is stale.
export function progressNear(track, x, y, hintS) {
  const pts = track.points, n = pts.length;
  let bestS = 0, bestD2 = Infinity, bestI = 0;
  const consider = (i) => {
    const p = pts[i];
    const dx = x - p.x, dy = y - p.y, d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; bestS = track.cum[i]; bestI = i; }
  };
  if (typeof hintS === 'number' && Number.isFinite(hintS)) {
    const hintI = segIndex(track, wrap(hintS, track.length));
    // Search +-40 samples (~320px) around the hint.
    for (let k = -40; k <= 40; k++) consider(wrap(hintI + k, n));
    // If the best is still far, the hint was stale — full scan.
    if (bestD2 > 220 * 220) {
      bestD2 = Infinity;
      for (let i = 0; i < n; i++) consider(i);
    }
  } else {
    for (let i = 0; i < n; i++) consider(i);
  }
  // Refine with the neighbouring segment: project onto segment bestI -> bestI+1.
  const a = pts[bestI], b = pts[(bestI + 1) % n];
  const abx = b.x - a.x, aby = b.y - a.y;
  const ab2 = abx * abx + aby * aby || 1;
  let f = ((x - a.x) * abx + (y - a.y) * aby) / ab2;
  f = Math.min(1, Math.max(0, f));
  const px = a.x + abx * f, py = a.y + aby * f;
  const nextCum = bestI === n - 1 ? track.length : track.cum[bestI + 1];
  let s = track.cum[bestI] + (nextCum - track.cum[bestI]) * f;
  s = wrap(s, track.length);
  // Signed lateral offset: + = left of travel direction (cross of tangent).
  const t = tangentAt(track, s);
  const lat = (x - px) * (-t.y) + (y - py) * (t.x);
  return { s, lat };
}

export function startPose(track, gridSlot, totalCars) {
  const row = Math.floor(gridSlot / 2);
  const col = gridSlot % 2; // 0 = left, 1 = right
  const s = wrap(track.length - 90 - row * 52, track.length);
  const lat = col === 0 ? -track.width * 0.38 : track.width * 0.38;
  const c = pointAt(track, s);
  const t = tangentAt(track, s);
  const x = c.x + (-t.y) * lat;
  const y = c.y + (t.x) * lat;
  void totalCars;
  return { x, y, angle: Math.atan2(t.y, t.x), s, lat };
}
