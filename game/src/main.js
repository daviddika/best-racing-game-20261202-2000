// main.js — APEX DRIFT bootstrap and UI state machine (Builder B).
// Owns: canvas + resize, rAF loop with a fixed STEP accumulator, screen
// flow (title -> select -> play -> pause -> results), pause/mute/restart,
// countdown->race->results flow, best-times recording, ?shot= frozen frames.
// Depends on Builder A (config/tracks/physics/ai via world.js) and Builder C:
//   input.js  -> makeInput() {steer,throttle,brake,drift,pressed(key),anyKey(),consumeConfirm()}
//   render.js -> drawWorld(ctx, world, view), SCREEN_TITLE/SELECT/PLAY/PAUSE/RESULTS
//   screens.js-> drawScreen(ctx, ui)
//   shots.js  -> stageShot(name, world)
//   random.js -> mulberry32(seed)
// Imports are written as './x.js'; the coordinator rewires them at integration.

import { FIELD, STEP, CARS, TRACKS, FONT, PALETTE } from './config.js';
import { createWorld, stepWorld, resetWorld, nextTrack, fastForward,
  PHASE_COUNTDOWN, PHASE_RACING, PHASE_FINISHED } from './world.js';
import { describeMode, formatTime, formatSpeed, formatPlace } from './modes.js';
import { makeAudio } from './audio.js';
import { loadBest, saveBest, recordResult, loadSettings, saveSettings } from './storage.js';
import { makeInput } from './input.js';
import { drawWorld, drawHUD, viewFor } from './render.js';
import { drawScreen, selectHit } from './screens.js';
import { stageShot } from './shots.js';
import { mulberry32 } from './random.js';

const W = FIELD.width;
const H = FIELD.height;

function val(x) { return typeof x === 'function' ? x() : x; }
function pressed(input, key) {
  try { return input && typeof input.pressed === 'function' ? !!input.pressed(key) : false; }
  catch (err) { return false; }
}
function readDriveInput(input) {
  if (!input) return { steer: 0, throttle: 0, brake: 0, drift: false };
  const steer = Number(val(input.steer)) || 0;
  const throttle = val(input.throttle);
  const brake = val(input.brake);
  return {
    steer: Math.max(-1, Math.min(1, steer)),
    throttle: throttle ? 1 : 0,
    brake: brake ? 1 : 0,
    drift: !!val(input.drift),
  };
}

function boot() {
  const canvas = document.getElementById('game');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  canvas.width = W;
  canvas.height = H;

  const settings = loadSettings();
  const best = loadBest();
  const audio = makeAudio();
  audio.setMuted(!!settings.muted);
  const input = makeInput(canvas);

  const ui = {
    screen: 'title',
    mode: settings.mode || 'race',
    trackIndex: settings.trackIndex || 0,
    carIndex: settings.carIndex || 0,
    reverse: !!settings.reverse,
    gpStandings: null,
    gpRaceIndex: 0,
    results: null,
    best,
    settings,
    seed: 20261203,
  };
  let world = null;
  let frozen = false; // ?shot= mode: render one frozen frame, never advance
  let acc = 0;
  let last = performance.now();
  let lastBeepN = 0;

  function resize() {
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    canvas.style.width = Math.floor(W * scale) + 'px';
    canvas.style.height = Math.floor(H * scale) + 'px';
  }
  window.addEventListener('resize', resize);
  resize();

  function saveUiSettings() {
    settings.mode = ui.mode;
    settings.trackIndex = ui.trackIndex;
    settings.carIndex = ui.carIndex;
    settings.reverse = ui.reverse;
    settings.muted = audio.muted;
    saveSettings(settings);
  }

  function startRace(opts) {
    const o = Object.assign({
      mode: ui.mode, trackIndex: ui.trackIndex, carIndex: ui.carIndex,
      reverse: ui.reverse, seed: ui.seed, gpStandings: ui.gpStandings,
      gpRaceIndex: ui.gpRaceIndex,
    }, opts || {});
    world = createWorld(o);
    window.__world = world;
    ui.screen = 'play';
    ui.results = null;
    lastBeepN = 0;
    audio.resume();
    saveUiSettings();
  }

  function finishRace() {
    const p = world.player;
    const won = p.place === 1 && !p.dnf;
    const gpWon = ui.mode === 'gp' && world.champion === p.def.id;
    recordResult(best, {
      trackId: world.trackDef.id, mode: ui.mode,
      bestLap: p.bestLap, won, gpWon,
    });
    saveBest(best);
    ui.results = {
      mode: ui.mode, track: world.trackDef, reverse: world.reverse,
      results: world.results, standings: world.standings,
      champion: world.champion, playerPlace: p.place,
      playerBestLap: p.bestLap, lapTimes: world.lapTimes.slice(),
      raceTime: world.raceTime, nextTrack: nextTrack(world),
    };
    ui.screen = 'results';
    audio.engineOff();
    if (won) audio.fanfare();
  }

  function drainEvents() {
    if (!world || !world.events.length) return;
    const evs = world.events.splice(0, world.events.length);
    for (const e of evs) {
      if (e.type === 'count') audio.beep(false);
      else if (e.type === 'go') audio.beep(true);
      else if (e.type === 'lap' || e.type === 'checkpoint') audio.checkpoint();
      else if (e.type === 'crash') audio.crash();
      else if (e.type === 'fanfare') audio.fanfare();
    }
  }

  function drawFrame() {
    ctx.clearRect(0, 0, W, H);
    if (ui.screen === 'play' || ui.screen === 'pause') {
      // The camera follows the player (viewFor smooths it); a hand-made
      // view object without camX/camY/zoom would leave the world drawn in
      // raw world coordinates with the player off-screen.
      const view = world ? viewFor(world) : { width: W, height: H, w: W, h: H, scale: 1, time: performance.now() / 1000 };
      if (world) drawWorld(ctx, world, view);
      if (world) drawHUD(ctx, world);
      if (ui.screen === 'pause') {
        drawScreen(ctx, Object.assign({}, ui, { world, paused: true }));
      }
    } else if (world) {
      // Title / select / results with a staged world behind them (the
      // screenshot pipeline): draw the race first so the cover shot shows
      // a racing game through the translucent screen overlay.
      drawWorld(ctx, world, viewFor(world));
      drawScreen(ctx, Object.assign({}, ui, { world }));
    } else {
      drawScreen(ctx, Object.assign({}, ui, { world }));
    }
  }

  function handleGlobalKeys() {
    if (pressed(input, 'KeyM')) {
      audio.toggle();
      saveUiSettings();
    }
    if (ui.screen === 'play' || ui.screen === 'pause') {
      if (pressed(input, 'KeyP') || pressed(input, 'Escape')) {
        if (ui.screen === 'play') { ui.screen = 'pause'; audio.engineOff(); }
        else ui.screen = 'play';
        audio.click();
      }
      if (pressed(input, 'KeyR')) { startRace(); }
    }
  }

  function confirmed() {
    // Enter/Space, or a mouse click anywhere (title/results use full-screen
    // click zones; select uses selectHit below).
    if (input.confirmPressed && input.confirmPressed()) return true;
    if (input.pressed && input.pressed('MouseClick')) return true;
    return false;
  }

  function handleTitle() {
    if (confirmed()) {
      audio.resume(); audio.click();
      ui.screen = 'select';
    }
  }

  function handleSelect() {
    const nTracks = TRACKS.length;
    const nCars = CARS.length;
    const modes = ['gp', 'race', 'trial'];
    if (pressed(input, 'ArrowLeft')) { ui.trackIndex = (ui.trackIndex + nTracks - 1) % nTracks; audio.click(); }
    if (pressed(input, 'ArrowRight')) { ui.trackIndex = (ui.trackIndex + 1) % nTracks; audio.click(); }
    if (pressed(input, 'ArrowUp')) { ui.carIndex = (ui.carIndex + nCars - 1) % nCars; audio.click(); }
    if (pressed(input, 'ArrowDown')) { ui.carIndex = (ui.carIndex + 1) % nCars; audio.click(); }
    if (pressed(input, 'Digit1')) { ui.mode = modes[0]; audio.click(); }
    if (pressed(input, 'Digit2')) { ui.mode = modes[1]; audio.click(); }
    if (pressed(input, 'Digit3')) { ui.mode = modes[2]; audio.click(); }
    if (pressed(input, 'KeyR')) { ui.reverse = !ui.reverse; audio.click(); }
    if (pressed(input, 'Escape')) { ui.screen = 'title'; audio.click(); }
    // Mouse: click a mode/track/car/reverse/go zone recorded by selectLayout.
    if (input.mouse && input.mouse.clicked) {
      const zone = selectHit(ui, input.mouse.x, input.mouse.y);
      input.mouse.consumeClick();
      if (zone) {
        audio.click();
        if (zone.kind === 'mode') ui.mode = ['gp', 'race', 'trial'][zone.index] || ui.mode;
        else if (zone.kind === 'track') ui.trackIndex = zone.index;
        else if (zone.kind === 'car') ui.carIndex = zone.index;
        else if (zone.kind === 'reverse') ui.reverse = !ui.reverse;
        else if (zone.kind === 'go') {
          audio.resume();
          ui.gpStandings = null;
          ui.gpRaceIndex = 0;
          startRace();
          return;
        }
      }
    }
    if (confirmed()) {
      audio.resume(); audio.click();
      ui.gpStandings = null;
      ui.gpRaceIndex = 0;
      startRace();
    }
  }

  function handleResults() {
    if (pressed(input, 'KeyR')) { startRace(); return; }
    if (pressed(input, 'Escape')) { ui.screen = 'title'; audio.click(); return; }
    if (confirmed()) {
      audio.click();
      if (ui.results && ui.results.nextTrack >= 0) {
        ui.gpRaceIndex += 1;
        ui.gpStandings = ui.results.standings;
        ui.trackIndex = ui.results.nextTrack;
        startRace();
      } else {
        ui.gpStandings = null;
        ui.gpRaceIndex = 0;
        ui.screen = 'title';
      }
    }
  }

  function update(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!frozen) {
      handleGlobalKeys();
      if (ui.screen === 'title') handleTitle();
      else if (ui.screen === 'select') handleSelect();
      else if (ui.screen === 'results') handleResults();
      if (ui.screen === 'play' && world) {
        acc += dt;
        let steps = 0;
        while (acc >= STEP && steps < 5) {
          stepWorld(world, readDriveInput(input), STEP);
          drainEvents();
          acc -= STEP;
          steps += 1;
          if (world.phase === PHASE_FINISHED) { acc = 0; finishRace(); break; }
        }
        if (steps >= 5) acc = 0;
        if (world.phase === PHASE_RACING) {
          const top = (world.player.def.topSpeed || 200);
          audio.engine(Math.max(0, Math.min(1, (world.player.speedKmh || 0) / top)), !!world.player.drifting);
        } else if (world.phase === PHASE_COUNTDOWN) {
          const n = Math.ceil(world.countdown);
          if (n !== lastBeepN && n >= 1 && n <= 3) { lastBeepN = n; }
        }
      }
    }
    drawFrame();
  }

  function loop(now) {
    update(now);
    requestAnimationFrame(loop);
  }

  // ?shot=<name>&seed=<n> — frozen frame for the screenshot pipeline.
  function handleShotParam() {
    let params = null;
    try { params = new URLSearchParams(window.location.search); } catch (err) { return false; }
    const shot = params.get('shot');
    if (!shot) return false;
    const seed = parseInt(params.get('seed') || '20261203', 10) || 20261203;
    ui.seed = seed;
    frozen = true;
    try {
      if (shot === 'select') {
        ui.screen = 'select';
      } else if (shot === 'trial') {
        // Time-trial action frame: solo car, 14s in.
        ui.mode = 'trial';
        startRace({ seed });
        fastForward(world, 14, { steer: 0, throttle: 1, brake: 0, drift: false });
        ui.screen = 'play';
      } else if (shot === 'start' || shot === 'title' || shot === 'play' ||
          shot === 'track2' || shot === 'end' || shot === 'results' || shot === 'finish') {
        // Staged scenes from shots.js: each builds a fresh deterministic
        // world and drives it forward with the autopilot, then returns the
        // world and the screen to show. Adopt both — the staged world IS
        // the frame.
        const name = shot === 'title' ? 'start' : shot === 'results' || shot === 'finish' ? 'end' : shot;
        let staged = null;
        try { staged = stageShot(name, world); } catch (err) { staged = null; }
        if (staged && staged.world) {
          world = staged.world;
          window.__world = world;
          if (staged.screen === 'title') ui.screen = 'title';
          else if (staged.screen === 'results') {
            if (world.phase !== PHASE_FINISHED) world.phase = PHASE_FINISHED;
            finishRace();
            ui.screen = 'results';
          } else ui.screen = 'play';
        } else if (!world) {
          startRace({ seed });
        }
      } else {
        // Unknown shot name: mid-race action frame.
        ui.mode = params.get('mode') || 'race';
        if (params.get('track')) ui.trackIndex = parseInt(params.get('track'), 10) || 0;
        startRace({ seed });
        fastForward(world, 11, { steer: 0.12, throttle: 1, brake: 0, drift: false });
        ui.screen = 'play';
      }
      if (world) window.__world = world;
    } catch (err) {
      // A failed shot setup must still leave a renderable frame behind.
      if (!world) startRace({ seed });
    }
    drawFrame();
    window.__shotReady = true;
    return true;
  }

  window.addEventListener('pointerdown', () => audio.resume(), { once: true });
  window.addEventListener('keydown', () => audio.resume(), { once: true });

  handleShotParam();
  window.__shotReady = window.__shotReady || false;
  requestAnimationFrame(loop);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}

export { boot };
