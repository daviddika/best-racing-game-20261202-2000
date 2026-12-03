// audio.js — synthesized WebAudio sound for APEX DRIFT. No audio files,
// no network. Everything is oscillators / filtered noise, created lazily on
// the first user gesture so browsers never block it. Every method is safe
// to call before init and when AudioContext is unavailable: it no-ops.

export function makeAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineFilter = null;
  let engineGain = null;
  let noiseBuf = null;
  let driftSrc = null;
  let driftGain = null;
  let driftFilter = null;
  let started = false;

  const audio = {
    enabled: true,
    muted: false,

    ensure() {
      if (ctx || typeof window === 'undefined') return !!ctx;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = audio.muted ? 0 : 0.5;
        master.connect(ctx.destination);
        // Shared 1s white-noise buffer for drift / crash sounds.
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        // Engine: two detuned saws through a lowpass, pitch follows speed.
        engineOsc = ctx.createOscillator();
        engineOsc.type = 'sawtooth';
        engineOsc.frequency.value = 55;
        engineOsc2 = ctx.createOscillator();
        engineOsc2.type = 'square';
        engineOsc2.frequency.value = 28;
        engineFilter = ctx.createBiquadFilter();
        engineFilter.type = 'lowpass';
        engineFilter.frequency.value = 600;
        engineGain = ctx.createGain();
        engineGain.gain.value = 0;
        engineOsc.connect(engineFilter);
        engineOsc2.connect(engineFilter);
        engineFilter.connect(engineGain);
        engineGain.connect(master);
        engineOsc.start();
        engineOsc2.start();
        // Drift: looped noise through a bandpass, gain follows drifting.
        driftSrc = ctx.createBufferSource();
        driftSrc.buffer = noiseBuf;
        driftSrc.loop = true;
        driftFilter = ctx.createBiquadFilter();
        driftFilter.type = 'bandpass';
        driftFilter.frequency.value = 900;
        driftFilter.Q.value = 0.8;
        driftGain = ctx.createGain();
        driftGain.gain.value = 0;
        driftSrc.connect(driftFilter);
        driftFilter.connect(driftGain);
        driftGain.connect(master);
        driftSrc.start();
        started = true;
        return true;
      } catch (err) {
        ctx = null;
        return false;
      }
    },

    resume() {
      if (!audio.ensure()) return;
      try {
        if (ctx.state === 'suspended') ctx.resume();
      } catch (err) { /* audio stays silent */ }
    },

    toggle() {
      audio.muted = !audio.muted;
      if (master && ctx) {
        try { master.gain.setTargetAtTime(audio.muted ? 0 : 0.5, ctx.currentTime, 0.02); } catch (err) {}
      }
      return audio.muted;
    },

    setMuted(m) {
      audio.muted = !!m;
      if (master && ctx) {
        try { master.gain.setTargetAtTime(audio.muted ? 0 : 0.5, ctx.currentTime, 0.02); } catch (err) {}
      }
    },

    // speed01: 0..1 of top speed. Call every frame while racing.
    engine(speed01, drifting) {
      if (!audio.enabled || audio.muted) {
        if (engineGain && ctx) {
          try { engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05); } catch (err) {}
        }
        return;
      }
      if (!audio.ensure()) return;
      try {
        const s = Math.max(0, Math.min(1, speed01 || 0));
        const t = ctx.currentTime;
        const freq = 55 + s * 165 + (drifting ? 22 : 0);
        engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
        engineOsc2.frequency.setTargetAtTime(freq * 0.5, t, 0.06);
        engineFilter.frequency.setTargetAtTime(500 + s * 1800, t, 0.08);
        engineGain.gain.setTargetAtTime(0.05 + s * 0.075, t, 0.08);
        driftGain.gain.setTargetAtTime(drifting ? 0.11 : 0, t, drifting ? 0.03 : 0.12);
        driftFilter.frequency.setTargetAtTime(700 + s * 900, t, 0.08);
      } catch (err) { /* keep racing silently */ }
    },

    engineOff() {
      if (!ctx || !engineGain) return;
      try {
        const t = ctx.currentTime;
        engineGain.gain.setTargetAtTime(0, t, 0.08);
        driftGain.gain.setTargetAtTime(0, t, 0.05);
      } catch (err) {}
    },

    tone(freq, dur, type, vol, when) {
      if (!audio.enabled || audio.muted || !audio.ensure()) return;
      try {
        const t = ctx.currentTime + (when || 0);
        const osc = ctx.createOscillator();
        osc.type = type || 'sine';
        osc.frequency.value = freq;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(vol || 0.2, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + dur + 0.05);
      } catch (err) {}
    },

    noiseBurst(dur, vol, filterFreq) {
      if (!audio.enabled || audio.muted || !audio.ensure()) return;
      try {
        const t = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.value = filterFreq || 800;
        const g = ctx.createGain();
        g.gain.setValueAtTime(vol || 0.25, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        src.connect(filt);
        filt.connect(g);
        g.connect(master);
        src.start(t);
        src.stop(t + dur + 0.05);
      } catch (err) {}
    },

    // Countdown beep; final=true is the higher GO beep.
    beep(final) {
      audio.tone(final ? 880 : 440, final ? 0.35 : 0.16, 'square', 0.16);
    },

    click() {
      audio.tone(660, 0.07, 'triangle', 0.14);
    },

    checkpoint() {
      audio.tone(523, 0.1, 'sine', 0.18);
      audio.tone(784, 0.14, 'sine', 0.18, 0.09);
    },

    crash() {
      audio.noiseBurst(0.22, 0.3, 500);
      audio.tone(90, 0.18, 'sawtooth', 0.16);
    },

    fanfare() {
      const notes = [523, 659, 784, 1047];
      notes.forEach((f, i) => audio.tone(f, 0.22, 'triangle', 0.2, i * 0.13));
      audio.tone(1319, 0.4, 'triangle', 0.18, notes.length * 0.13);
    },
  };
  return audio;
}
