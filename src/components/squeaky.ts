/** Where Barfi's voice sits, in Hz: a small child's. Raise it for squeakier. */
const VOICE = 330;
/** Limits on how far a voice is lifted; beyond this words turn to mush. */
const LEAST = 1.35;
const MOST = 2.6;
/** How much quicker than the speaker Barfi talks. */
const PACE = 1.12;

/** The speaker's usual pitch in Hz, or null if nothing sounds like a voice. */
export function pitchOf(input: Float32Array, rate: number) {
  // Averaged down to about 8 kHz: plenty for pitch, and far less work.
  const every = Math.max(1, Math.round(rate / 8000));
  const low = new Float32Array(Math.floor(input.length / every));
  for (let i = 0; i < low.length; i++) {
    for (let k = 0; k < every; k++) low[i] += input[i * every + k] / every;
  }
  const hz = rate / every;
  const size = Math.round(hz * 0.04);
  const shortest = Math.floor(hz / 450), longest = Math.ceil(hz / 65);
  const power = low.reduce((sum, v) => sum + v * v, 0) / Math.max(low.length, 1);
  const found: number[] = [];
  const scores = new Float32Array(longest + 1);
  for (let at = 0; at + size + longest < low.length; at += size) {
    let here = 0;
    for (let i = 0; i < size; i++) here += low[at + i] ** 2;
    if (here / size < power * 0.4) continue;
    let top = 0;
    for (let lag = shortest; lag <= longest; lag++) {
      let match = 0, there = 1e-9;
      for (let i = 0; i < size; i++) {
        match += low[at + i] * low[at + i + lag];
        there += low[at + i + lag] ** 2;
      }
      scores[lag] = match / Math.sqrt(here * there);
      top = Math.max(top, scores[lag]);
    }
    if (top < 0.6) continue;
    // The first strong peak is the pitch; later ones are its multiples.
    for (let lag = shortest + 1; lag < longest; lag++) {
      if (scores[lag] < top * 0.88 || scores[lag] < scores[lag - 1] || scores[lag] < scores[lag + 1]) continue;
      found.push(hz / lag);
      break;
    }
  }
  found.sort((a, b) => a - b);
  return found.length ? found[found.length >> 1] : null;
}

/**
 * Stretches speech without changing its pitch, by overlapping short slices
 * placed where their waveforms line up best (WSOLA).
 */
function stretch(input: Float32Array, factor: number, rate: number) {
  const size = Math.round(rate * 0.032) & ~1;
  const hop = size / 2;
  const reach = Math.round(rate * 0.009);
  const output = new Float32Array(Math.ceil(input.length * factor) + size);
  const window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  let from = 0;
  for (let out = 0; out + size < output.length; out += hop) {
    const ideal = Math.round(out / factor);
    if (ideal + size + reach >= input.length) break;
    if (out > 0) {
      // Carry on as seamlessly as possible from where the last slice left off.
      const next = from + hop;
      let best = -Infinity, chosen = ideal;
      for (let at = Math.max(0, ideal - reach); at <= ideal + reach; at += 3) {
        let match = 0, energy = 1e-6;
        for (let i = 0; i < hop; i += 6) {
          match += input[at + i] * (input[next + i] ?? 0);
          energy += input[at + i] ** 2;
        }
        const score = match / Math.sqrt(energy);
        if (score > best) [best, chosen] = [score, at];
      }
      from = chosen;
    }
    for (let i = 0; i < size; i++) output[out + i] += input[from + i] * window[i];
  }
  return output;
}

/** Turns anyone's words into Barfi's: always the same small voice, quick and even. */
export function squeaky(input: Float32Array, rate: number) {
  const speaker = pitchOf(input, rate) ?? 180;
  const lift = Math.min(MOST, Math.max(LEAST, VOICE / speaker));
  const slow = stretch(input, lift / PACE, rate);
  const voice = new Float32Array(Math.floor(slow.length / lift) - 1);
  let peak = 1e-4;
  for (let i = 0; i < voice.length; i++) {
    const at = i * lift, whole = Math.floor(at);
    voice[i] = slow[whole] + (slow[whole + 1] - slow[whole]) * (at - whole);
    peak = Math.max(peak, Math.abs(voice[i]));
  }
  const gain = Math.min(0.9 / peak, 14);
  const fade = Math.min(Math.round(rate * 0.012), voice.length >> 1);
  for (let i = 0; i < voice.length; i++) voice[i] *= gain * Math.min(1, i / fade, (voice.length - 1 - i) / fade);
  return voice;
}

/** Loudness over time, 0..1, for moving his mouth. */
export function loudness(voice: Float32Array, rate: number, perSecond = 60) {
  const step = Math.round(rate / perSecond);
  const levels = new Float32Array(Math.ceil(voice.length / step));
  let top = 1e-4;
  for (let k = 0; k < levels.length; k++) {
    let sum = 0;
    const end = Math.min(voice.length, (k + 1) * step);
    for (let i = k * step; i < end; i++) sum += voice[i] ** 2;
    levels[k] = Math.sqrt(sum / step);
    top = Math.max(top, levels[k]);
  }
  return levels.map((level) => Math.min(1, (level / top) * 1.25) ** 0.8);
}
