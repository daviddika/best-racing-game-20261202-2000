// storage.js — localStorage persistence for APEX DRIFT best times and
// settings. Everything is try/catch guarded: private mode, missing
// localStorage, or corrupt JSON all fall back to defaults, never throw.

import { BEST_KEY } from './config.js';

const SETTINGS_KEY = 'apex-drift.settings';

export function defaultBest() {
  return { bestLap: {}, trialBest: {}, gpWins: 0, racesWon: 0, racesRun: 0 };
}

export function defaultSettings() {
  return { muted: false, carIndex: 0, trackIndex: 0, reverse: false, mode: 'race' };
}

function readJson(key) {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (err) {
    return null;
  }
}

function writeJson(key, value) {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    return false;
  }
}

export function loadBest() {
  const best = defaultBest();
  const saved = readJson(BEST_KEY);
  if (saved && typeof saved === 'object') {
    if (saved.bestLap && typeof saved.bestLap === 'object') best.bestLap = saved.bestLap;
    if (saved.trialBest && typeof saved.trialBest === 'object') best.trialBest = saved.trialBest;
    if (typeof saved.gpWins === 'number') best.gpWins = saved.gpWins;
    if (typeof saved.racesWon === 'number') best.racesWon = saved.racesWon;
    if (typeof saved.racesRun === 'number') best.racesRun = saved.racesRun;
  }
  return best;
}

export function saveBest(best) {
  return writeJson(BEST_KEY, best || defaultBest());
}

// Record one finished race into the best-times table. Returns the (mutated)
// best object. trackId is the track def id; lapMs is the player's best lap
// in milliseconds (or seconds — stored as given, formatTime handles both).
export function recordResult(best, opts) {
  const b = best || defaultBest();
  if (!opts || !opts.trackId) return b;
  b.racesRun = (b.racesRun || 0) + 1;
  if (opts.won) b.racesWon = (b.racesWon || 0) + 1;
  if (opts.gpWon) b.gpWins = (b.gpWins || 0) + 1;
  if (typeof opts.bestLap === 'number' && isFinite(opts.bestLap)) {
    const table = opts.mode === 'trial' ? b.trialBest : b.bestLap;
    const prev = table[opts.trackId];
    if (prev === undefined || opts.bestLap < prev) table[opts.trackId] = opts.bestLap;
  }
  return b;
}

export function loadSettings() {
  const settings = defaultSettings();
  const saved = readJson(SETTINGS_KEY);
  if (saved && typeof saved === 'object') {
    if (typeof saved.muted === 'boolean') settings.muted = saved.muted;
    if (typeof saved.carIndex === 'number') settings.carIndex = saved.carIndex;
    if (typeof saved.trackIndex === 'number') settings.trackIndex = saved.trackIndex;
    if (typeof saved.reverse === 'boolean') settings.reverse = saved.reverse;
    if (typeof saved.mode === 'string') settings.mode = saved.mode;
  }
  return settings;
}

export function saveSettings(settings) {
  return writeJson(SETTINGS_KEY, settings || defaultSettings());
}
