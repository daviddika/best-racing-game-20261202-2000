// world.js — race simulation for APEX DRIFT (Builder B).
// Owns: world creation, fixed-step sim, countdown, lap counting, places,
// finishing / DNF, Grand Prix standings, reverse direction, trial mode.
// Depends on Builder A: config.js, tracks.js, physics.js, ai.js.
// Imports are written as './x.js'; the coordinator rewires them to the
// integrated layout. Functions called from Builder A (for integration):
//   config: FIELD, STEP, CARS, TRACKS, MODES, BEST_KEY (not used here)
//   tracks: buildTrack(def), pointAt(track,s), tangentAt(track,s),
//           angleAt(track,s), progressNear(track,x,y,hintS), startPose(track,slot,total)
//   physics: makeCar(carDef,track,slot,total), stepCar(car,input,track,dt),
//            collideCars(cars,dt)
//   ai: makeAI(carDef,track,slot,total,skill), stepAI(car,track,race,dt)
//   random (Builder C): mulberry32(seed)

import { CARS, TRACKS } from './config.js';
import { buildTrack, startPose } from './tracks.js';
import { makeCar, stepCar, collideCars } from './physics.js';
import { makeAI, stepAI } from './ai.js';
import { mulberry32 } from './random.js';
import { gpPointsFor } from './modes.js';

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

export const GP_POINTS = [10, 8, 6, 4, 2, 1];
export const FINISH_GRACE = 20; // seconds after the first finisher before DNF
export const COUNTDOWN_SECONDS = 3;

const TAU = Math.PI * 2;

function trackLength(track) {
  if (typeof track.length === 'number' && track.length > 0) return track.length;
  if (typeof track.totalLength === 'number' && track.totalLength > 0) return track.totalLength;
  if (typeof track.circumference === 'number' && track.circumference > 0) return track.circumference;
  return 1000;
}

function wrapS(s, len) {
  let v = s % len;
  if (v < 0) v += len;
  return v;
}

// Reverse a closed-loop track so cars run it backwards while Builder A's
// code (which always advances s forward) works unchanged. The first point
// stays fixed so the start/finish line does not move; the rest of the loop
// is walked in the opposite order.
function reverseTrack(track) {
  const rev = Object.assign({}, track);
  const keys = ['points', 'path', 'centerline', 'verts', 'vertices', 'outline', 'loop'];
  for (const key of keys) {
    const arr = track[key];
    if (Array.isArray(arr) && arr.length > 2 && arr[0] && typeof arr[0] === 'object') {
      const copy = arr.slice();
      const first = copy.shift();
      copy.reverse();
      copy.unshift(first);
      rev[key] = copy;
    }
  }
  if (Array.isArray(track.segments) && track.segments.length > 1) {
    rev.segments = track.segments.slice().reverse();
  }
  rev.reversed = true;
  rev.direction = -1;
  return rev;
}

function pickAiDefs(playerIndex, rng) {
  const pool = CARS.map((c, i) => i).filter((i) => i !== playerIndex);
  // Deterministic Fisher-Yates shuffle with the seeded rng.
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = pool[i];
    pool[i] = pool[j];
    pool[j] = t;
  }
  return pool.slice(0, 5).map((i) => CARS[i]);
}

export function createWorld(opts = {}) {
  const mode = opts.mode || 'race';
  const trackIndex = ((opts.trackIndex || 0) % TRACKS.length + TRACKS.length) % TRACKS.length;
  const carIndex = ((opts.carIndex || 0) % CARS.length + CARS.length) % CARS.length;
  const reverse = !!opts.reverse;
  const seed = (opts.seed === undefined || opts.seed === null) ? 12345 : (opts.seed | 0);
  const rng = mulberry32(seed);
  const trackDef = TRACKS[trackIndex];
  const baseTrack = buildTrack(trackDef);
  const track = reverse ? reverseTrack(baseTrack) : baseTrack;
  const len = trackLength(track);
  const laps = mode === 'trial' ? 3 : (trackDef.laps || 3);
  const carCount = mode === 'trial' ? 1 : 6;

  const cars = [];
  const playerDef = CARS[carIndex];
  const aiDefs = mode === 'trial' ? [] : pickAiDefs(carIndex, rng);
  for (let slot = 0; slot < carCount; slot++) {
    const def = slot === 0 ? playerDef : aiDefs[slot - 1];
    const car = makeCar(def, track, slot, carCount);
    // Skill falls off down the grid so the field stays close but beatable.
    const skill = slot === 0 ? 1 : Math.max(0.55, 0.98 - slot * 0.06 - rng() * 0.05);
    // makeAI builds its own car object just to hold the AI state — transfer
    // the state onto the REAL car. stepAI reads car.skill / car._rng /
    // car._linePhase from the car it steers; without this the line phase is
    // undefined (NaN steering) and the AI drives straight off the road.
    const aiState = slot === 0 ? null : makeAI(def, track, slot, carCount, skill);
    car._ai = aiState;
    if (aiState) {
      car.skill = aiState.skill;
      car._rng = aiState._rng;
      car._noise = aiState._noise;
      car._linePhase = aiState._linePhase;
      car.isAI = true;
    }
    car._slot = slot;
    car._prevS = typeof car.s === 'number' ? car.s : 0;
    car._wPrevS = typeof car.s === 'number' ? car.s : 0;
    car._lapStart = 0;
    car._lap = 0;
    car._started = false;
    car.lap = 0;
    car.place = slot + 1;
    car.finished = false;
    car.finishTime = null;
    car.dnf = false;
    car.bestLap = null;
    car.lastLap = null;
    car._bumpCool = 0;
    cars.push(car);
  }

  // Fresh GP standings, or carry the ones passed in from the previous race.
  let standings = null;
  if (Array.isArray(opts.gpStandings) && opts.gpStandings.length) {
    standings = opts.gpStandings.map((s) => ({ carId: s.carId, name: s.name, points: s.points || 0 }));
  } else {
    standings = cars.map((c) => ({ carId: c.def.id, name: c.def.name, points: 0 }));
  }

  const world = {
    mode,
    trackIndex,
    carIndex,
    reverse,
    direction: reverse ? -1 : 1,
    seed,
    trackDef,
    track,
    trackLength: len,
    cars,
    player: cars[0],
    laps,
    countdown: COUNTDOWN_SECONDS,
    phase: PHASE_COUNTDOWN,
    raceTime: 0,
    results: [],
    standings,
    gpRaceIndex: opts.gpRaceIndex || 0,
    lapTimes: [],
    events: [],
    firstFinishTime: null,
    champion: null,
    finishedCount: 0,
    toJSON() {
      return {
        mode: world.mode,
        track: world.trackDef.id,
        reverse: world.reverse,
        phase: world.phase,
        raceTime: world.raceTime,
        countdown: world.countdown,
        laps: world.laps,
        cars: world.cars.map((c) => ({
          id: c.def.id, name: c.def.name, lap: c.lap, s: c.s,
          speedKmh: c.speedKmh, place: c.place, finished: c.finished,
          dnf: c.dnf, finishTime: c.finishTime, bestLap: c.bestLap,
        })),
        results: world.results,
        standings: world.standings,
      };
    },
  };
  return world;
}

function pushEvent(world, type, data) {
  world.events.push(Object.assign({ type, t: world.raceTime }, data || {}));
}

function detectLapCrossing(world, car) {
  const len = world.trackLength;
  // World keeps its OWN previous-s (_wPrevS): physics.js also maintains
  // car._prevS and overwrites it during stepCar, so sharing it would make
  // prev === s every step and no crossing would ever be seen.
  const prev = car._wPrevS;
  const s = typeof car.s === 'number' ? wrapS(car.s, len) : 0;
  let crossed = 0;
  if (prev > len * 0.7 && s < len * 0.3) crossed = 1; // forward over start line
  else if (prev < len * 0.3 && s > len * 0.7) crossed = -1; // backwards (should not happen)
  car._wPrevS = s;
  return crossed;
}

function recordLap(world, car) {
  const lapTime = world.raceTime - car._lapStart;
  car._lapStart = world.raceTime;
  car.lastLap = lapTime;
  if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
  if (car === world.player) {
    world.lapTimes.push(lapTime);
    pushEvent(world, 'lap', { lap: car._lap, time: lapTime, best: car.bestLap });
    pushEvent(world, 'checkpoint', { lap: car._lap, time: lapTime });
  }
}

function finishCar(world, car, dnf) {
  if (car.finished) return;
  car.finished = true;
  car.dnf = !!dnf;
  car.finishTime = dnf ? null : world.raceTime;
  if (world.firstFinishTime === null) world.firstFinishTime = world.raceTime;
  world.finishedCount += 1;
  const place = world.results.length + 1;
  world.results.push({
    place,
    carId: car.def.id,
    name: car.def.name,
    color: car.def.color,
    time: car.finishTime,
    dnf: car.dnf,
    bestLap: car.bestLap,
    isPlayer: car === world.player,
  });
  pushEvent(world, dnf ? 'dnf' : 'finish', { carId: car.def.id, place, time: car.finishTime });
  if (car === world.player) pushEvent(world, 'fanfare', { place });
}

function updatePlaces(world) {
  const len = world.trackLength;
  const ranked = world.cars.slice().sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) return (a.finishTime || 1e9) - (b.finishTime || 1e9);
    if (a._lap !== b._lap) return b._lap - a._lap;
    const sa = typeof a.s === 'number' ? wrapS(a.s, len) : 0;
    const sb = typeof b.s === 'number' ? wrapS(b.s, len) : 0;
    return sb - sa;
  });
  ranked.forEach((car, i) => { car.place = i + 1; });
  return ranked;
}

function applyGpPoints(world) {
  for (const r of world.results) {
    const row = world.standings.find((s) => s.carId === r.carId);
    if (row) row.points += gpPointsFor(r.place);
  }
  world.standings.sort((a, b) => b.points - a.points);
  if (world.mode === 'gp' && world.gpRaceIndex >= 2) {
    world.champion = world.standings[0] ? world.standings[0].carId : null;
  }
}

function bumpEvents(world, dt) {
  // Cheap proximity bump detector (physics already resolves the contact):
  // a fast closing pair within one car length reads as a scrape.
  const cars = world.cars;
  for (let i = 0; i < cars.length; i++) {
    if (cars[i]._bumpCool > 0) cars[i]._bumpCool -= dt;
    for (let j = i + 1; j < cars.length; j++) {
      const dx = cars[i].x - cars[j].x;
      const dy = cars[i].y - cars[j].y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 34 * 34 && cars[i]._bumpCool <= 0 && cars[j]._bumpCool <= 0) {
        const closing = Math.abs((cars[i].speed || 0) - (cars[j].speed || 0));
        if (closing > 40) {
          pushEvent(world, 'crash', { a: cars[i].def.id, b: cars[j].def.id });
          cars[i]._bumpCool = 0.6;
          cars[j]._bumpCool = 0.6;
        }
      }
    }
  }
}

export function stepWorld(world, input, dt) {
  if (!world || world.phase === PHASE_FINISHED) return world;
  const step = dt > 0 ? dt : 1 / 60;

  if (world.phase === PHASE_COUNTDOWN) {
    const before = Math.ceil(world.countdown);
    world.countdown -= step;
    const after = Math.ceil(world.countdown);
    if (after < before && after >= 1) pushEvent(world, 'count', { n: after });
    if (world.countdown <= 0) {
      world.countdown = 0;
      world.phase = PHASE_RACING;
      world.raceTime = 0;
      for (const car of world.cars) {
        car._lapStart = 0;
        car._prevS = typeof car.s === 'number' ? car.s : 0;
        car._wPrevS = typeof car.s === 'number' ? car.s : 0;
      }
      pushEvent(world, 'go', {});
    }
    return world;
  }

  // Racing.
  world.raceTime += step;
  const race = { time: world.raceTime, laps: world.laps, mode: world.mode, results: world.results, playerProgress: world.player.progress, player: world.player, cars: world.cars };
  for (const car of world.cars) {
    if (car.finished) continue;
    let carInput;
    if (car === world.player) {
      carInput = {
        steer: input && typeof input.steer === 'number' ? input.steer : 0,
        throttle: input ? (input.throttle ? 1 : 0) : 0,
        brake: input ? (input.brake ? 1 : 0) : 0,
        drift: input ? !!input.drift : false,
      };
    } else if (car._ai) {
      carInput = stepAI(car, world.track, race, step) || { steer: 0, throttle: 1, brake: 0, drift: false };
    } else {
      carInput = { steer: 0, throttle: 1, brake: 0, drift: false };
    }
    stepCar(car, carInput, world.track, step);
  }
  if (world.cars.length > 1) collideCars(world.cars, step);
  bumpEvents(world, step);

  for (const car of world.cars) {
    if (car.finished) continue;
    const crossed = detectLapCrossing(world, car);
    if (crossed > 0) {
      if (!car._started) {
        // First wrap is the start line at the beginning of lap 1, not a
        // completed lap: arm the lap timer, record nothing.
        car._started = true;
        car._lapStart = world.raceTime;
        car.lap = 0;
      } else {
        car._lap += 1;
        car.lap = car._lap;
        recordLap(world, car);
        if (car._lap >= world.laps) finishCar(world, car, false);
      }
    } else if (crossed < 0) {
      car._lap = Math.max(0, car._lap - 1);
      car.lap = car._lap;
    } else {
      car.lap = car._lap;
    }
  }
  updatePlaces(world);

  // Finish the race: once the player is done, give the stragglers the grace
  // period, then DNF anyone still out. In trial mode the player is the field.
  const playerDone = world.player.finished;
  const allDone = world.cars.every((c) => c.finished);
  if (playerDone && allDone) {
    world.phase = PHASE_FINISHED;
    applyGpPoints(world);
    return world;
  }
  if (world.firstFinishTime !== null && world.raceTime - world.firstFinishTime >= FINISH_GRACE) {
    for (const car of world.cars) {
      if (!car.finished) finishCar(world, car, true);
    }
    updatePlaces(world);
    world.phase = PHASE_FINISHED;
    applyGpPoints(world);
    return world;
  }
  // Safety: nobody can be stuck forever — a 15-minute cap ends the race.
  if (world.raceTime > 900) {
    for (const car of world.cars) {
      if (!car.finished) finishCar(world, car, true);
    }
    updatePlaces(world);
    world.phase = PHASE_FINISHED;
    applyGpPoints(world);
  }
  return world;
}

export function resetWorld(world, opts = {}) {
  const merged = {
    mode: world.mode,
    trackIndex: world.trackIndex,
    carIndex: world.carIndex,
    reverse: world.reverse,
    seed: world.seed,
    gpStandings: world.standings,
    gpRaceIndex: world.gpRaceIndex,
  };
  Object.assign(merged, opts);
  const fresh = createWorld(merged);
  for (const key of Object.keys(world)) delete world[key];
  Object.assign(world, fresh);
  return world;
}

// Grand Prix helpers.
export function nextTrack(world) {
  if (!world || world.mode !== 'gp') return -1;
  if (world.gpRaceIndex >= 2) return -1;
  return (world.trackIndex + 1) % TRACKS.length;
}

export function gpChampion(world) {
  if (!world || !world.standings.length) return null;
  const top = world.standings.slice().sort((a, b) => b.points - a.points)[0];
  return top || null;
}

// Debug helper used by the shot pipeline: advance a world without rendering.
export function fastForward(world, seconds, playerInput) {
  const step = 1 / 60;
  const input = playerInput || { steer: 0, throttle: 1, brake: 0, drift: false };
  let remaining = seconds;
  while (remaining > 0 && world.phase !== PHASE_FINISHED) {
    stepWorld(world, input, step);
    remaining -= step;
  }
  return world;
}

export { startPose };
