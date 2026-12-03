// APEX DRIFT — shots.js
// Screenshot staging: builds a fresh world (seed 1, deterministic) and steps
// the simulation forward with a simple autopilot driving the player car, so
// main.js can render a real frame of the game's own code for ?shot=.
//   ?shot=start  — title screen over ~2s of attract-mode sim (track 0)
//   ?shot=play   — mid-race, lap 2, track 0, field close
//   ?shot=track2 — mid-race, lap 2, on track 1, Harbor Switchbacks
//   ?shot=end    — race finished on track 0, results screen
// Any other name behaves like start. Returns { screen, world, best, shot }.

import { STEP, TRACKS, CARS } from './config.js';
import { pointAt, tangentAt, angleAt } from './tracks.js';
import { createWorld, stepWorld, PHASE_FINISHED } from './world.js';
import { SCREEN_TITLE, SCREEN_PLAY, SCREEN_RESULTS } from './render.js';

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Autopilot: follow a racing line (cut toward the inside of the upcoming
// corner), brake before sharp corners, drift only on genuinely tight bends.
// Mirrors the AI racing-line approach so the player drives competitively
// and the field stays close. No randomness.
export function autopilotInput(world, car) {
  const track = world.track;

  // Upcoming curvature: angle change over the next ~220px.
  const a0 = angleAt(track, car.s + 40);
  const a1 = angleAt(track, car.s + 140);
  const a2 = angleAt(track, car.s + 260);
  const curve = normAngle(a1 - a0) + normAngle(a2 - a1);
  const absCurve = Math.abs(curve);
  // Corner factor: 1.0 on straights, down to ~0.42 in hairpins.
  const cornerFactor = clamp(1 - absCurve * 1.9, 0.42, 1);
  // Racing line: cut toward the inside of the upcoming corner.
  const latTarget = clamp(-Math.sign(curve) * absCurve * track.width * 1.1, -track.width * 0.5, track.width * 0.5);

  // Target point ahead (lookahead grows with speed), on the racing line.
  const look = 110 + Math.abs(car.speed || 0) * 0.38;
  const centre = pointAt(track, car.s + look);
  const tan = tangentAt(track, car.s + look);
  const tx = centre.x + (-tan.y) * latTarget;
  const ty = centre.y + (tan.x) * latTarget;
  const desired = Math.atan2(ty - car.y, tx - car.x);
  const diff = normAngle(desired - car.angle);
  let steer = clamp(diff * 2.4, -1, 1);

  const targetSpeed = car.def.topSpeed * cornerFactor;
  let throttle = 1;
  let brake = 0;
  if (car.speed > targetSpeed + 25) {
    throttle = 0;
    brake = clamp((car.speed - targetSpeed) / 160, 0.15, 1);
  } else if (car.speed > targetSpeed) {
    throttle = 0.35;
  }

  let drift = false;
  if (absCurve > 0.28 && Math.abs(steer) > 0.6 && car.speed > 260 && car.def.grip < 0.88) {
    drift = true;
  }

  // Off the road: steer back toward the centre and lift off.
  if (Math.abs(car.lat) > track.width * 0.95) {
    const centreNow = pointAt(track, car.s + 60);
    const back = Math.atan2(centreNow.y - car.y, centreNow.x - car.x);
    steer = clamp(normAngle(back - car.angle) * 2.4, -1, 1);
    throttle = 0.5;
    brake = 0;
  }

  return { steer, throttle, brake, drift };
}

function buildShotWorld(trackIndex) {
  const trackDef = TRACKS[trackIndex] || TRACKS[0];
  return createWorld({
    mode: 'race',
    trackIndex: TRACKS.indexOf(trackDef),
    carIndex: 0,
    seed: 1,
    reverse: false,
  });
}

function stepAutopilot(world, steps, pace) {
  const player = world.player || world.cars[0];
  for (let i = 0; i < steps; i++) {
    const input = autopilotInput(world, player);
    // pace < 1: the staged player drives slightly below full pace so the
    // mid-race shots show rivals nearby instead of an empty track.
    if (pace && pace < 1) input.throttle = Math.min(input.throttle, pace);
    stepWorld(world, input, STEP);
  }
}

function isFinished(world) {
  const player = world.player || world.cars[0];
  return world.phase === PHASE_FINISHED || world.phase === 'finished' || !!(player && player.finished);
}

export function stageShot(name, worldArg) {
  void worldArg; // always build a fresh deterministic world
  const shot = String(name || 'start');

  if (shot === 'play' || shot === 'track2') {
    const trackIndex = shot === 'track2' ? 1 : 0;
    const world = buildShotWorld(trackIndex);
    const player = world.player || world.cars[0];
    const len = world.track.length;
    // Drive to just past the start/finish line on lap 2: the frame then
    // shows the checkered line, the grandstand and (at paced speed) rivals
    // close by, instead of a lone car mid-lap. Cap at 45s as a fallback.
    let steps = 0;
    while (steps < 2700) {
      const input = autopilotInput(world, player);
      input.throttle = Math.min(input.throttle, 0.9);
      stepWorld(world, input, STEP);
      steps++;
      if (steps > 420 && player.lap === 1 && player.s > 80 && player.s < 700) break;
      if (player.lap > 1) break;
      if (isFinished(world)) break;
    }
    return { screen: SCREEN_PLAY, world, best: player.bestLap || 0, shot };
  }

  if (shot === 'end') {
    const world = buildShotWorld(0);
    const player = world.player || world.cars[0];
    let steps = 0;
    // Drive until the WHOLE race is over (phase finished), not just until
    // the player crosses the line — otherwise the results table would hold
    // only the player and the other five drivers would be missing.
    while (world.phase !== PHASE_FINISHED && steps < 15000) {
      stepWorld(world, autopilotInput(world, player), STEP);
      steps++;
    }
    return { screen: SCREEN_RESULTS, world, best: player.bestLap || 0, shot };
  }

  // 'start' and anything else: ~2s of attract-mode sim, title screen.
  const world = buildShotWorld(0);
  stepAutopilot(world, 120);
  const player = world.player || world.cars[0];
  return { screen: SCREEN_TITLE, world, best: player.bestLap || 0, shot: 'start' };
}
