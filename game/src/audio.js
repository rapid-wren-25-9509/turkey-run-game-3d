// Synthesized sound effects with WebAudio: no audio files, everything is built
// from oscillators and filtered noise. The context is created lazily on the
// first user gesture (browsers block audio before one) and stays silent until then.

export function createAudio() {
  let ctx = null;
  let master = null;
  let wind = null;
  let windGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      // A soft wind loop whose gain follows the running speed.
      const length = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        last = last * 0.94 + white * 0.06; // brown-ish, low rumble
        data[i] = last * 3;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      source.connect(filter).connect(windGain).connect(master);
      source.start();
      wind = source;
      return true;
    } catch {
      return false;
    }
  }

  function tone({ type = 'sine', from = 440, to = null, at = 0, dur = 0.15, vol = 0.3 }) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t0);
    if (to !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise({ at = 0, dur = 0.2, vol = 0.3, freq = 1200, type = 'bandpass' }) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + at;
    const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    source.connect(filter).connect(gain).connect(master);
    source.start(t0);
  }

  return {
    /** Call on any user gesture so later sounds are allowed to play. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    /** Wind follows speed 0..1. */
    setWind(amount) {
      if (!ensure()) return;
      windGain.gain.setTargetAtTime(0.02 + amount * 0.1, ctx.currentTime, 0.2);
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    click() {
      tone({ type: 'square', from: 660, to: 520, dur: 0.06, vol: 0.12 });
    },
    jump() {
      noise({ dur: 0.18, vol: 0.16, freq: 900, type: 'highpass' });
      tone({ type: 'sine', from: 300, to: 640, dur: 0.16, vol: 0.14 });
    },
    land() {
      noise({ dur: 0.08, vol: 0.12, freq: 300, type: 'lowpass' });
    },
    corn() {
      // A quick happy gobble: two rising chirps.
      tone({ type: 'triangle', from: 520, to: 780, dur: 0.09, vol: 0.22 });
      tone({ type: 'triangle', from: 660, to: 990, at: 0.08, dur: 0.1, vol: 0.2 });
    },
    pie() {
      tone({ type: 'triangle', from: 440, to: 660, dur: 0.1, vol: 0.22 });
      tone({ type: 'triangle', from: 554, to: 830, at: 0.09, dur: 0.1, vol: 0.22 });
      tone({ type: 'triangle', from: 659, to: 990, at: 0.18, dur: 0.16, vol: 0.24 });
    },
    hit() {
      noise({ dur: 0.25, vol: 0.4, freq: 500, type: 'lowpass' });
      tone({ type: 'sawtooth', from: 180, to: 60, dur: 0.3, vol: 0.3 });
    },
    lunge() {
      tone({ type: 'sawtooth', from: 220, to: 440, dur: 0.22, vol: 0.16 });
      noise({ dur: 0.2, vol: 0.14, freq: 2000, type: 'highpass' });
    },
    dodge() {
      tone({ type: 'sine', from: 880, to: 1320, dur: 0.08, vol: 0.1 });
    },
    win() {
      // A little harvest fanfare.
      const notes = [523, 659, 784, 1047];
      notes.forEach((n, i) => tone({ type: 'triangle', from: n, dur: 0.22, vol: 0.24, at: i * 0.13 }));
      tone({ type: 'triangle', from: 1319, dur: 0.5, vol: 0.24, at: 0.55 });
    },
    caught() {
      // A descending sad slide.
      tone({ type: 'sawtooth', from: 392, to: 98, dur: 0.9, vol: 0.22 });
      tone({ type: 'sawtooth', from: 311, to: 82, at: 0.1, dur: 0.9, vol: 0.16 });
    },
  };
}
