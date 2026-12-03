// APEX DRIFT — input.js
// Keyboard + mouse input for the 1280x720 logical canvas.
// Keyboard: WASD / arrows to drive, Space = drift (handbrake), P pause,
// M mute, R restart, Enter/Space confirm, Esc back.
// Mouse: clicks tracked in logical canvas coordinates (after CSS scaling).
// Steering is smoothed toward the held direction on a real-time clock, so
// `input.steer` works whether or not the main loop calls `update()`.

import { FIELD } from './config.js';

const GAME_KEYS = [
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyP', 'KeyM', 'KeyR', 'Enter', 'Escape',
];

function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') return performance.now();
  return Date.now();
}

export function makeInput(canvas) {
  const down = new Set(); // codes currently held
  const queue = new Set(); // edge-triggered presses, consumed by pressed()
  let steerVal = 0;
  let lastT = nowMs();
  let attached = false;

  const mouse = {
    x: FIELD.width / 2,
    y: FIELD.height / 2,
    clicked: false,
    inside: false,
    consumeClick() {
      const c = mouse.clicked;
      mouse.clicked = false;
      return c;
    },
  };

  const isLeft = () => down.has('ArrowLeft') || down.has('KeyA');
  const isRight = () => down.has('ArrowRight') || down.has('KeyD');
  const isUp = () => down.has('ArrowUp') || down.has('KeyW');
  const isDownKey = () => down.has('ArrowDown') || down.has('KeyS');

  // Smooth the steering value toward the held direction. Time-based, so
  // repeated reads inside one frame advance it only by the elapsed time.
  function smoothSteer() {
    const t = nowMs();
    const dt = Math.min(0.05, Math.max(0, (t - lastT) / 1000));
    lastT = t;
    const target = (isRight() ? 1 : 0) - (isLeft() ? 1 : 0);
    steerVal += (target - steerVal) * Math.min(1, 10 * dt);
    if (Math.abs(target - steerVal) < 0.002) steerVal = target;
    return steerVal;
  }

  function toLogical(clientX, clientY) {
    if (!canvas || typeof canvas.getBoundingClientRect !== 'function') {
      return { x: FIELD.width / 2, y: FIELD.height / 2 };
    }
    const r = canvas.getBoundingClientRect();
    const w = r.width || FIELD.width;
    const h = r.height || FIELD.height;
    return {
      x: (clientX - r.left) * (FIELD.width / w),
      y: (clientY - r.top) * (FIELD.height / h),
    };
  }

  function onKeyDown(e) {
    if (!e || typeof e.code !== 'string') return;
    if (GAME_KEYS.indexOf(e.code) >= 0 && typeof e.preventDefault === 'function') e.preventDefault();
    if (!e.repeat) queue.add(e.code);
    down.add(e.code);
  }
  function onKeyUp(e) {
    if (e && typeof e.code === 'string') down.delete(e.code);
  }
  function onBlur() {
    down.clear();
  }
  function onMouseMove(e) {
    if (!e) return;
    const p = toLogical(e.clientX, e.clientY);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.inside = true;
  }
  function onMouseDown(e) {
    if (!e) return;
    const p = toLogical(e.clientX, e.clientY);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.clicked = true;
    queue.add('MouseClick');
  }
  function onMouseUp(e) {
    if (e) onMouseMove(e);
  }
  function onTouchStart(e) {
    if (!e || !e.touches || !e.touches[0]) return;
    const t = e.touches[0];
    const p = toLogical(t.clientX, t.clientY);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.clicked = true;
    queue.add('MouseClick');
    if (typeof e.preventDefault === 'function') e.preventDefault();
  }

  function attach() {
    if (attached) return;
    attached = true;
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onBlur);
    }
    if (canvas && typeof canvas.addEventListener === 'function') {
      canvas.addEventListener('mousemove', onMouseMove);
      canvas.addEventListener('mousedown', onMouseDown);
      canvas.addEventListener('mouseup', onMouseUp);
      canvas.addEventListener('touchstart', onTouchStart);
    }
  }

  function detach() {
    if (!attached) return;
    attached = false;
    if (typeof window !== 'undefined' && window.removeEventListener) {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    }
    if (canvas && typeof canvas.removeEventListener === 'function') {
      canvas.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('mousedown', onMouseDown);
      canvas.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('touchstart', onTouchStart);
    }
    down.clear();
    queue.clear();
    mouse.clicked = false;
  }

  const input = {
    mouse,
    attach,
    detach,
    destroy: detach,
    // Optional per-frame call from the main loop; steering smoothing is
    // time-based, so this is safe to call or to skip.
    update() {
      smoothSteer();
    },
    // Edge-triggered: true once per physical press, then consumed.
    pressed(code) {
      if (queue.has(code)) {
        queue.delete(code);
        return true;
      }
      return false;
    },
    // True if any key was pressed recently or is held, or the mouse clicked.
    anyKey() {
      return queue.size > 0 || down.size > 0 || mouse.clicked;
    },
    // Enter or Space, edge-triggered.
    confirmPressed() {
      return input.pressed('Enter') || input.pressed('Space');
    },
    clearPressed() {
      queue.clear();
      mouse.clicked = false;
    },
    isDown(code) {
      return down.has(code);
    },
  };

  Object.defineProperties(input, {
    steer: { get: smoothSteer, enumerable: true },
    throttle: { get: () => (isUp() ? 1 : 0), enumerable: true },
    brake: { get: () => (isDownKey() ? 1 : 0), enumerable: true },
    drift: { get: () => down.has('Space'), enumerable: true },
    up: { get: isUp, enumerable: true },
    down: { get: isDownKey, enumerable: true },
    left: { get: isLeft, enumerable: true },
    right: { get: isRight, enumerable: true },
  });

  attach();
  return input;
}
