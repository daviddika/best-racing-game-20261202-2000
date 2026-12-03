// APEX DRIFT — ai.js
// AI drivers: follow a racing line, brake for corners, rubber-band to the
// player so the field stays close. Deterministic: noise only via passed rng.
import { pointAt, tangentAt, angleAt } from './tracks.js';
import { makeCar } from './physics.js';

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// mulberry32 — small seeded RNG used when no rng is passed.
export function seededRng(seed) {
  let s = (seed >>> 0) || 1;
  return function () {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeAI(carDef, track, slot, total, skill) {
  const car = makeCar(carDef, track, slot, total || 6);
  car.skill = clamp(typeof skill === 'number' ? skill : 0.75, 0.55, 0.95);
  car.isAI = true;
  // Per-car noise seed, stable for the race.
  car._rng = seededRng(0x9e3779b9 ^ (slot * 2654435761) ^ (carDef.name.length * 97));
  car._noise = 0;
  car._linePhase = car._rng() * Math.PI * 2;
  return car;
}

export function stepAI(car, track, race, dt) {
  const rng = (typeof race === 'object' && race && typeof race.rng === 'function')
    ? race.rng : car._rng || seededRng(1);
  const skill = car.skill || 0.75;
  const len = track.length;

  // --- player progress for rubber-banding ---
  let playerProgress = null;
  if (race) {
    if (typeof race.playerProgress === 'number') playerProgress = race.playerProgress;
    else if (race.player && typeof race.player.progress === 'number') playerProgress = race.player.progress;
    else if (Array.isArray(race.cars)) {
      const p = race.cars.find((c) => !c.isAI);
      if (p) playerProgress = p.progress;
    }
  }

  // --- upcoming curvature: angle change over the next 220px ---
  const a0 = angleAt(track, car.s + 40);
  const a1 = angleAt(track, car.s + 140);
  const a2 = angleAt(track, car.s + 260);
  const curve1 = normAngle(a1 - a0);
  const curve2 = normAngle(a2 - a1);
  const curve = curve1 + curve2; // signed, rad over ~220px
  const absCurve = Math.abs(curve);
  // Corner factor: 1.0 on straights, down to ~0.42 in hairpins.
  const cornerFactor = clamp(1 - absCurve * 1.9, 0.42, 1);

  // --- racing line: cut toward the inside of the upcoming corner ---
  // Slowly-varying per-car line offset + apex cut toward corner inside.
  car._noise = car._noise * 0.98 + (rng() - 0.5) * 0.06;
  const baseLat = Math.sin((car.s / len) * Math.PI * 4 + car._linePhase) * track.width * 0.22;
  const apexLat = clamp(-Math.sign(curve) * absCurve * track.width * 1.1, -track.width * 0.5, track.width * 0.5);
  const latTarget = clamp(baseLat + apexLat + car._noise * 10, -track.width * 0.62, track.width * 0.62);

  // --- target point ahead (lookahead grows with speed) ---
  const look = 110 + Math.abs(car.speed) * 0.38;
  const sAhead = car.s + look;
  const centre = pointAt(track, sAhead);
  const tan = tangentAt(track, sAhead);
  const tx = centre.x + (-tan.y) * latTarget;
  const ty = centre.y + (tan.x) * latTarget;

  // --- steering toward the target point ---
  const desired = Math.atan2(ty - car.y, tx - car.x);
  const diff = normAngle(desired - car.angle);
  let steer = clamp(diff * 2.4, -1, 1);

  // --- target speed ---
  let targetSpeed = car.def.topSpeed * cornerFactor * (0.72 + skill * 0.28);
  // Rubber-band: catch up if far behind the player, ease off if far ahead.
  if (playerProgress !== null) {
    const gap = playerProgress - car.progress;
    if (gap > 400) targetSpeed *= 1.08;
    else if (gap < -400) targetSpeed *= 0.94;
    // Hard floor: never let the AI fall >1200px behind for long.
    if (gap > 1200) targetSpeed *= 1.08;
  }
  targetSpeed = Math.min(targetSpeed, car.def.topSpeed * 1.08);

  // --- throttle / brake / drift ---
  let throttle = 1, brake = 0, drift = false;
  if (car.speed > targetSpeed + 25) {
    throttle = 0;
    brake = clamp((car.speed - targetSpeed) / 160, 0.15, 1);
  } else if (car.speed > targetSpeed) {
    throttle = 0.35;
  }
  // Drift only on a genuinely tight corner at speed, and only for grippy
  // enough cars — keeps the slide visual without losing the racing line.
  if (absCurve > 0.28 && Math.abs(steer) > 0.6 && car.speed > 260 && car.def.grip < 0.88) {
    drift = true;
  }
  // If badly off-track, steer back toward the centre and lift off.
  if (Math.abs(car.lat) > track.width * 0.95) {
    const centreNow = pointAt(track, car.s + 60);
    const back = Math.atan2(centreNow.y - car.y, centreNow.x - car.x);
    steer = clamp(normAngle(back - car.angle) * 2.4, -1, 1);
    throttle = 0.5;
  }
  return { steer, throttle, brake, drift };
}
