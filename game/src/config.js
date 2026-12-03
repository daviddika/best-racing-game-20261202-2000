// APEX DRIFT — config.js
// Static game data: field, palette, cars, tracks, modes. No imports, no side effects.

export const FIELD = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export const PALETTE = {
  backdrop: '#0b1020',
  grass: '#1d5c33',
  grassAlt: '#1a5230',
  asphalt: '#2e3440',
  kerbA: '#e5484d',
  kerbB: '#f5f5f5',
  line: '#f8fafc',
  text: '#f8fafc',
  muted: '#94a3b8',
  panel: '#111827',
  accent: '#f59e0b',
};

export const CARS = [
  { id: 'comet',  name: 'Comet',  color: '#ef4444', dark: '#7f1d1d', topSpeed: 640, accel: 420, brake: 620, grip: 0.82, handling: 1.05, shape: 'wedge', desc: 'Balanced all-rounder with a sharp nose.' },
  { id: 'vortex', name: 'Vortex', color: '#3b82f6', dark: '#1e3a8a', topSpeed: 610, accel: 400, brake: 640, grip: 0.92, handling: 1.15, shape: 'dart',  desc: 'High grip, carves corners cleanly.' },
  { id: 'falcon', name: 'Falcon', color: '#f59e0b', dark: '#78350f', topSpeed: 635, accel: 380, brake: 580, grip: 0.74, handling: 0.98, shape: 'long',  desc: 'Long-nose speedster, loves straights.' },
  { id: 'badger', name: 'Badger', color: '#22c55e', dark: '#14532d', topSpeed: 560, accel: 420, brake: 660, grip: 0.88, handling: 1.10, shape: 'box',   desc: 'Sturdy, punchy out of slow corners.' },
  { id: 'nova',   name: 'Nova',   color: '#a855f7', dark: '#581c87', topSpeed: 625, accel: 410, brake: 600, grip: 0.78, handling: 1.02, shape: 'round', desc: 'Drifty and playful, easy to slide.' },
  { id: 'titan',  name: 'Titan',  color: '#94a3b8', dark: '#334155', topSpeed: 590, accel: 360, brake: 560, grip: 0.86, handling: 0.92, shape: 'wide',  desc: 'Wide and stable, hard to push around.' },
];

export const TRACKS = [
  {
    id: 'sunset-oval', name: 'Sunset Oval', desc: 'Fast flowing oval with one kink — flat out, then brake late.',
    laps: 3, width: 72, surface: 'asphalt', accent: '#f59e0b',
    points: [
      [500, 380], [1100, 300], [1700, 330], [2150, 480], [2380, 820],
      [2200, 1180], [1750, 1380], [1150, 1420], [620, 1320], [280, 1050], [240, 700], [330, 480],
    ],
  },
  {
    id: 'harbor-switchbacks', name: 'Harbor Switchbacks', desc: 'Tight S-curves and hairpins — handling beats horsepower.',
    laps: 3, width: 68, surface: 'asphalt', accent: '#38bdf8',
    points: [
      [420, 400], [900, 320], [1350, 480], [1250, 760], [1700, 820], [2150, 640],
      [2350, 950], [2050, 1250], [1550, 1150], [1650, 1450], [1150, 1480], [850, 1220],
      [450, 1380], [300, 1050], [650, 850], [350, 650],
    ],
  },
  {
    id: 'summit-ridge', name: 'Summit Ridge', desc: 'Long straights, sweeping bends and one big hairpin.',
    laps: 3, width: 74, surface: 'asphalt', accent: '#a78bfa',
    points: [
      [350, 550], [1000, 380], [1750, 360], [2280, 520], [2380, 900],
      [2050, 1180], [1500, 1050], [1350, 1380], [900, 1450], [520, 1250], [300, 950],
    ],
  },
];

export const MODES = [
  { id: 'gp', name: 'Grand Prix', desc: 'Three tracks, points across every race.' },
  { id: 'race', name: 'Single Race', desc: 'One track, one race, six cars.' },
  { id: 'trial', name: 'Time Trial', desc: 'Just you and the clock — chase your best lap.' },
];

export const BEST_KEY = 'apex-drift.best';
