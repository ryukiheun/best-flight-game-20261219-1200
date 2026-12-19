// All sound is synthesised with WebAudio — no audio files. A puttering prop
// engine and wind that follow the flight, chimes for rings, a splash, a thud.
// Created lazily on the first user gesture, as browsers require.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    // Prop engine: two detuned saws through a lowpass, amplitude-chopped.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 72;
    const engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.frequency.value = 36;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 520;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain).connect(master);
    engineOsc.start();
    engineOsc2.start();
    engineOsc.userData = engineOsc2;

    // Wind: looped filtered noise.
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 640;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter).connect(windGain).connect(master);
    noise.start();
    return true;
  }

  function tone(freq, start, duration, type = 'sine', volume = 0.22) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = ctx.currentTime + start;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }

  function noiseBurst(duration, filterFreq, volume) {
    if (!ctx) return;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(master);
    source.start();
  }

  return {
    unlock() { ensure(); },
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 0.5;
    },
    isMuted: () => muted,
    /** Engine pitch/volume and wind follow throttle and airspeed. */
    updateFlight(throttle, speed, flying) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const rpm = 58 + throttle * 74 + speed * 0.22;
      engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
      engineOsc.userData.frequency.setTargetAtTime(rpm / 2, t, 0.08);
      engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.075 : 0, t, 0.12);
      windGain.gain.setTargetAtTime(flying ? Math.min(0.16, speed / 700) : 0, t, 0.15);
    },
    ring(centre) {
      if (!ensure()) return;
      tone(880, 0, 0.35, 'sine', 0.2);
      tone(1318, 0.07, 0.4, 'sine', 0.18);
      if (centre) { tone(1760, 0.14, 0.55, 'sine', 0.2); tone(2637, 0.21, 0.6, 'triangle', 0.14); }
    },
    /** Rising glissando as the thermal takes her. */
    thermal() {
      if (!ensure()) return;
      [392, 523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.5, 'sine', 0.13));
    },
    /** Soft hiss of spray off the floats. */
    skim() { if (ensure()) noiseBurst(0.5, 2400, 0.12); },
    splash() { if (ensure()) noiseBurst(0.7, 900, 0.4); },
    touchdown() { if (ensure()) { noiseBurst(0.25, 500, 0.3); tone(196, 0, 0.3, 'triangle', 0.16); } },
    crash() { if (ensure()) { noiseBurst(0.9, 320, 0.55); tone(65, 0, 0.8, 'sine', 0.4); } },
    finish() {
      if (!ensure()) return;
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.13, 0.6, 'triangle', 0.2));
    },
    click() { if (ensure()) tone(660, 0, 0.09, 'triangle', 0.12); },
    stall() { if (ensure()) tone(1180, 0, 0.12, 'square', 0.05); },
  };
}
