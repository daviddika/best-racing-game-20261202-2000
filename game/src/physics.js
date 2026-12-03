// APEX DRIFT — physics.js
// Arcade car simulation: heading integration, drift/slip, off-track slowdown,
// lap detection, pairwise collision push-apart. Deterministic (no Math.random).
import { progressNear, startPose } from './tracks.js';

export function makeCar(carDef, track, gridSlot, totalCars) {
  const pose = startPose(track, gridSlot, totalCars || 6);
  const car = {
    def: carDef, s: pose.s, lat: pose.lat, speed: 0, angle: pose.angle,
    x: pose.x, y: pose.y, drift: 0, slip: 0, drifting: false, smoke: 0,
    offTrack: false, lap: 1, lapStart: 0, lastLap: 0, bestLap: 0,
    finished: false, finishTime: 0, progress: pose.s, place: gridSlot + 1,
    speedKmh: 0, _prevS: pose.s, _time: 0, _started: false,
    // Physics keeps its OWN lap count (_physLap, 1-based current lap) for
    // progress only. The world module owns car.lap / finished and overwrites
    // them every step, so physics must never write car.lap or car.finished.
    _physLap: 1, _physStarted: false,
    _laps: (track.def && track.def.laps) || track.laps || 3,
  };
  // progress counts distance from the start line; grid slots behind it start
  // slightly negative so the first crossing is lap 1, not lap 2.
  car.progress = car.s - track.length;
  return car;
}

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

export function stepCar(car, input, track, dt, opts) {
  const inp = input || {};
  const steer = clamp(inp.steer || 0, -1, 1);
  const throttle = clamp(inp.throttle || 0, 0, 1);
  const brake = clamp(inp.brake || 0, 0, 1);
  const wantDrift = !!inp.drift;
  const def = car.def;
  const rubber = (opts && opts.rubber) || 1;

  // --- longitudinal ---
  let top = def.topSpeed * rubber;
  if (car.offTrack) top *= 0.45;
  if (throttle > 0) car.speed += def.accel * throttle * dt * (1 - Math.max(0, car.speed) / (top * 1.15));
  if (brake > 0) car.speed -= def.brake * brake * dt;
  // Drag + rolling resistance; gentle reverse allowed only via brake at ~0.
  car.speed -= car.speed * 0.28 * dt;
  if (car.speed < 0) car.speed = Math.max(car.speed, -90);
  if (car.speed > top) car.speed = Math.max(top, car.speed - def.accel * 1.4 * dt);

  // --- steering / drift ---
  const spd = Math.abs(car.speed);
  const speedFactor = clamp(spd / 240, 0, 1); // little turn at standstill
  const highSpeedDamp = 1 - clamp(spd / def.topSpeed, 0, 1) * 0.45;
  const grip = clamp(def.grip, 0.3, 1);
  const hardSteer = Math.abs(steer) > 0.55 && spd > 200;
  const drifting = wantDrift && hardSteer;
  car.drifting = drifting;
  let turnRate = steer * def.handling * 2.35 * highSpeedDamp * speedFactor;
  if (drifting) {
    turnRate *= 1.55;
    car.drift = Math.min(1, car.drift + dt * 3);
    car.smoke = 0.28;
    // Slip builds while drifting, decays with grip otherwise.
    car.slip += steer * dt * 1.9 * (1 - grip * 0.5);
    car.slip = clamp(car.slip, -0.55, 0.55);
  } else {
    car.drift = Math.max(0, car.drift - dt * 4);
    car.slip *= Math.max(0, 1 - dt * (3 + grip * 5));
    if (Math.abs(car.slip) < 0.005) car.slip = 0;
  }
  if (car.smoke > 0) car.smoke -= dt;
  car.angle += turnRate * dt * (car.speed >= 0 ? 1 : -1);

  // --- integrate position along velocity direction (heading + slip) ---
  const velAngle = car.angle + car.slip;
  car.x += Math.cos(velAngle) * car.speed * dt;
  car.y += Math.sin(velAngle) * car.speed * dt;

  // --- track-relative state ---
  const prevS = car._prevS;
  const near = progressNear(track, car.x, car.y, car.s);
  car.s = near.s;
  car.lat = near.lat;
  car.offTrack = Math.abs(car.lat) > track.width;
  if (car.offTrack) car.speed *= Math.max(0, 1 - dt * 0.55); // rumble / scrub
  car._prevS = car.s;

  // --- lap detection: forward wrap near length -> near 0 ---
  // Cars start on the grid BEHIND the line, so the first wrap is the START
  // of lap 1, not a completed lap: arm the timer, do not record a lap time.
  // Uses the private _physLap counter (see makeCar): world.js owns car.lap.
  car._time += dt;
  if (prevS > track.length * 0.75 && car.s < track.length * 0.25 && car.speed > 0) {
    if (!car._physStarted) {
      car._physStarted = true;
      car.lapStart = car._time;
    } else {
      const lapTime = car._time - car.lapStart;
      car.lastLap = lapTime;
      if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
      car._physLap += 1;
      car.lapStart = car._time;
    }
  } else if (prevS < track.length * 0.25 && car.s > track.length * 0.75 && car.speed > 0) {
    // Crossed backwards — undo a lap, never below 1.
    if (car._physLap > 1) car._physLap -= 1;
  }
  car.progress = (car._physLap - 1) * track.length + car.s;
  car.speedKmh = Math.round(Math.abs(car.speed) * 0.32);
  return car;
}

// Simple pairwise push-apart (radius ~16px each) with a slight speed exchange.
export function collideCars(cars, dt) {
  void dt;
  const R = 32; // 2 * 16
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      if (a.finished && b.finished) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= R * R || d2 < 1e-6) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d, ny = dy / d;
      const overlap = (R - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      // Slight speed exchange along the contact normal.
      const rel = (b.speed - a.speed) * 0.12;
      a.speed += rel; b.speed -= rel;
    }
  }
  return cars;
}
