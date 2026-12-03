// modes.js — race modes, points, and display formatting for APEX DRIFT.

export const GP_POINTS_TABLE = [10, 8, 6, 4, 2, 1];

const MODE_INFO = {
  gp: {
    id: 'gp',
    name: 'Grand Prix',
    desc: 'Three races, six cars, one champion. Points 10-8-6-4-2-1 per race.',
    lapsLabel: '3 races · laps per track',
  },
  race: {
    id: 'race',
    name: 'Quick Race',
    desc: 'One race against five AI rivals. First across the line wins.',
    lapsLabel: 'Laps per track',
  },
  trial: {
    id: 'trial',
    name: 'Time Trial',
    desc: 'Just you and the clock. Three laps — chase your best lap.',
    lapsLabel: '3 laps · solo',
  },
};

export function describeMode(modeId) {
  return MODE_INFO[modeId] || MODE_INFO.race;
}

export function gpPointsFor(place) {
  if (!place || place < 1) return 0;
  return GP_POINTS_TABLE[place - 1] || 0;
}

// Accepts milliseconds (>= 1000) or seconds (< 1000). Lap and race times in
// this game are seconds under 600 or milliseconds over 10000, so the split
// at 1000 is unambiguous in practice. Returns "M:SS.mmm".
export function formatTime(msOrSec) {
  if (msOrSec === null || msOrSec === undefined || !isFinite(msOrSec)) return '--:--.---';
  const totalMs = msOrSec >= 1000 ? msOrSec : msOrSec * 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  const ms = Math.floor(totalMs % 1000);
  const ss = String(seconds).padStart(2, '0');
  const mmm = String(ms).padStart(3, '0');
  return minutes + ':' + ss + '.' + mmm;
}

export function formatSpeed(kmh) {
  if (kmh === null || kmh === undefined || !isFinite(kmh)) return '0 km/h';
  return Math.max(0, Math.round(kmh)) + ' km/h';
}

export function formatPlace(place) {
  if (!place) return '--';
  if (place === 1) return '1st';
  if (place === 2) return '2nd';
  if (place === 3) return '3rd';
  return place + 'th';
}
