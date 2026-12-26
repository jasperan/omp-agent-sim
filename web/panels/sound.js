// Quiet sounds for the office, made here and off until someone asks for them: rain while it
// rains, the hum of the room, keys while an agent's output really arrives, and a chime when
// somebody new needs you.
const store = 'sound';
const levels = { rain: 0.05, hum: 0.012, key: 0.018, chime: 0.09 };
// Seconds between two key sounds at the least, however many agents write.
const keyGap = 0.07;

export function createSound(storage) {
  let on = storage[store] === 'on',
    audio,
    rain,
    hum,
    noise,
    lastKey = 0;
  const strokes = new Map();
  let needs; // Requests already heard, undefined until the first look.

  function build() {
    audio = new AudioContext();
    const out = audio.destination;
    noise = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0, last = 0; i < data.length; i++) {
      last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04;
      data[i] = last * 6;
    }
    const falling = new AudioBufferSourceNode(audio, { buffer: noise, loop: true }),
      soft = new BiquadFilterNode(audio, { type: 'highpass', frequency: 420 });
    rain = new GainNode(audio, { gain: 0 });
    falling.connect(soft).connect(rain).connect(out);
    falling.start();
    hum = new GainNode(audio, { gain: 0 });
    for (const [frequency, gain] of [[58, 1], [87, 0.5], [116.6, 0.25]]) {
      const tone = new OscillatorNode(audio, { frequency });
      tone.connect(new GainNode(audio, { gain })).connect(hum);
      tone.start();
    }
    hum.connect(out);
  }
  function key() {
    const now = audio.currentTime;
    if (now - lastKey < keyGap) return;
    lastKey = now;
    const tap = new AudioBufferSourceNode(audio, { buffer: noise }),
      band = new BiquadFilterNode(audio, { type: 'bandpass', frequency: 1500 + Math.random() * 1400, Q: 1.4 }),
      gain = new GainNode(audio, { gain: levels.key * (0.6 + 0.4 * Math.random()) * 8 });
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    tap.connect(band).connect(gain).connect(audio.destination);
    tap.start(now, Math.random() * 2, 0.05);
  }
  function chime() {
    for (const [i, frequency] of [659.3, 987.8].entries()) {
      const start = audio.currentTime + i * 0.16,
        tone = new OscillatorNode(audio, { type: 'triangle', frequency }),
        gain = new GainNode(audio, { gain: 0 });
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(levels.chime, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
      tone.connect(gain).connect(audio.destination);
      tone.start(start);
      tone.stop(start + 1);
    }
  }
  // Browsers only let a page make sound after the viewer has done something on it.
  function wake() {
    if (!on) return;
    if (!audio) build();
    if (audio.state === 'suspended') audio.resume();
  }
  addEventListener('pointerdown', wake, { passive: true });
  addEventListener('keydown', wake);
  const ready = () => on && audio?.state === 'running';

  return {
    get on() {
      return on;
    },
    toggle() {
      on = !on;
      try {
        storage[store] = on ? 'on' : 'off';
      } catch {
        // A read-only storage area still permits a choice for this page.
      }
      if (on) {
        wake();
        chime();
      } else audio?.suspend();
      return on;
    },
    // `wet` runs from 0 to 1. A paused office is as quiet as a page in the background.
    weather(wet, quiet) {
      if (!ready()) return;
      rain.gain.setTargetAtTime(quiet ? 0 : levels.rain * wet, audio.currentTime, 0.8);
      hum.gain.setTargetAtTime(quiet ? 0 : levels.hum, audio.currentTime, 0.8);
    },
    // `keyframe` only exists while output is being received, so nothing else can type.
    typing(actors) {
      if (!ready()) return;
      for (const { id, keyframe } of actors) {
        if (keyframe === undefined) strokes.delete(id);
        else if (strokes.get(id) !== keyframe) {
          strokes.set(id, keyframe);
          key();
        }
      }
    },
    // The keys of the requests open now. The first look after a `reset` is no news.
    requests(open, reset = false) {
      const fresh = needs && !reset && open.some((item) => !needs.has(item));
      needs = new Set(open);
      if (fresh && ready()) chime();
    },
  };
}
