// Procedural WebAudio for Turbo Tide Karts: a puttering kart engine whose
// pitch tracks speed, tyre squeal while drifting, and little jingles for
// pickups, turbos, spins and the finish. Everything is synthesised; the
// context only starts after a user gesture, and M mutes the lot.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let skidGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    // Engine: sawtooth through a lowpass, pitch set every frame.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 70;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 900;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(master);
    engineOsc.start();

    // Skid: looped filtered noise, gain follows drift.
    const noiseLen = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLen; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1400;
    band.Q.value = 2.2;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    noise.connect(band).connect(skidGain).connect(master);
    noise.start();
    return true;
  }

  function tone(freq, dur, { type = 'sine', gain = 0.22, slide = 0, delay = 0 } = {}) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  return {
    unlock() { ensure(); },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() { return muted; },
    /** Call each frame with the player's state. */
    update(speedPct, drifting, boosting, racing) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const rpm = 65 + speedPct * 235 + (boosting ? 45 : 0);
      engineOsc.frequency.setTargetAtTime(rpm, t, 0.05);
      engineGain.gain.setTargetAtTime(racing ? 0.055 + speedPct * 0.05 : 0, t, 0.09);
      skidGain.gain.setTargetAtTime(drifting ? 0.11 : 0, t, 0.06);
    },
    handleEvents(events) {
      if (!ctx) return;
      for (const ev of events) {
        if (ev.type === 'pickup' && ev.kart === 0) {
          tone(880, 0.12, { type: 'triangle', gain: 0.2 });
          tone(1318, 0.18, { type: 'triangle', gain: 0.2, delay: 0.07 });
        } else if (ev.type === 'item' && ev.kart === 0) {
          if (ev.item === 'boost') tone(320, 0.5, { type: 'sawtooth', gain: 0.12, slide: 720 });
          else if (ev.item === 'shield') tone(620, 0.35, { type: 'sine', gain: 0.18, slide: 240 });
          else if (ev.item === 'seeker') tone(1200, 0.3, { type: 'square', gain: 0.08, slide: -500 });
          else tone(240, 0.25, { type: 'triangle', gain: 0.16, slide: -120 });
        } else if (ev.type === 'miniturbo' && ev.kart === 0) {
          tone(420, 0.4, { type: 'sawtooth', gain: 0.1, slide: 640 });
        } else if (ev.type === 'spin' && ev.kart === 0) {
          tone(700, 0.55, { type: 'square', gain: 0.1, slide: -560 });
        } else if (ev.type === 'wall' && ev.kart === 0) {
          tone(120, 0.18, { type: 'triangle', gain: 0.25, slide: -50 });
        } else if (ev.type === 'bump' && ev.kart === 0) {
          tone(180, 0.12, { type: 'triangle', gain: 0.18 });
        } else if (ev.type === 'go') {
          tone(1046, 0.5, { type: 'triangle', gain: 0.24 });
        } else if (ev.type === 'lap') {
          tone(784, 0.14, { type: 'triangle', gain: 0.18 });
          tone(1046, 0.2, { type: 'triangle', gain: 0.18, delay: 0.1 });
        } else if (ev.type === 'finish' && ev.kart === 0) {
          [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, { type: 'triangle', gain: 0.22, delay: i * 0.13 }));
        }
      }
    },
    countdownBeep(final) {
      tone(final ? 1046 : 587, final ? 0.45 : 0.16, { type: 'triangle', gain: 0.2 });
    },
  };
}
