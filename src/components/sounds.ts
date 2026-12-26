import { brain } from "./brain";
import { look } from "./settings";

type Point = [at: number, value: number];
type Voice = { seconds: number; pitch: Point[]; mouth: Point[]; volume: number; breath?: number; rough?: number };

/** Times run 0..1 across the sound. Pitch and mouth (formant) are in Hz. */
const VOICES = {
  happy: { seconds: 0.5, pitch: [[0, 520], [0.35, 820], [1, 640]], mouth: [[0, 700], [0.35, 2300], [1, 1300]], volume: 0.3 },
  surprised: { seconds: 0.26, pitch: [[0, 620], [0.5, 1050], [1, 900]], mouth: [[0, 900], [0.4, 2500], [1, 1700]], volume: 0.3 },
  confused: { seconds: 0.55, pitch: [[0, 430], [0.45, 400], [1, 760]], mouth: [[0, 600], [0.5, 1100], [1, 2000]], volume: 0.26, rough: 0.35 },
  angry: { seconds: 0.85, pitch: [[0, 250], [0.3, 340], [1, 190]], mouth: [[0, 700], [0.3, 1500], [1, 800]], volume: 0.34, breath: 0.35, rough: 0.6 },
  sleepy: { seconds: 0.8, pitch: [[0, 470], [0.3, 520], [1, 330]], mouth: [[0, 600], [0.4, 1300], [1, 600]], volume: 0.17 },
  yawn: { seconds: 2, pitch: [[0, 380], [0.4, 640], [1, 250]], mouth: [[0, 600], [0.45, 1700], [1, 600]], volume: 0.22, breath: 0.2 },
  coo: { seconds: 0.75, pitch: [[0, 480], [0.3, 760], [1, 430]], mouth: [[0, 550], [0.35, 2300], [1, 750]], volume: 0.28 },
  dizzy: { seconds: 1.1, pitch: [[0, 520], [0.25, 380], [0.5, 500], [0.75, 340], [1, 300]], mouth: [[0, 900], [0.5, 1500], [1, 700]], volume: 0.22 },
  dance: { seconds: 0.4, pitch: [[0, 560], [0.5, 900], [1, 1000]], mouth: [[0, 900], [1, 2300]], volume: 0.24 },
  sneeze: { seconds: 0.62, pitch: [[0, 480], [0.6, 820], [0.68, 1100], [1, 420]], mouth: [[0, 900], [0.6, 1900], [1, 900]], volume: 0.3, breath: 0.25 },
} satisfies Record<string, Voice>;

const STORAGE_KEY = "barfi-muted";

/** Every sound is synthesised here, so there are no audio files to load. */
class Sounds {
  private context: AudioContext | null = null;
  private master!: GainNode;
  private meter!: AnalyserNode;
  private readings = new Float32Array(1024);
  private ducked = false;
  private noise!: AudioBuffer;
  private purring!: GainNode;
  private air!: GainNode;
  private gusts!: GainNode;
  private ambient = { on: false, night: false };
  private nextChime = 0;
  private speaking: GainNode | null = null;
  private lastState = "idle";
  private petted = false;
  private isMuted: boolean | null = null;
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  muted = () => (this.isMuted ??= localStorage.getItem(STORAGE_KEY) === "1");

  toggle() {
    this.isMuted = !this.muted();
    localStorage.setItem(STORAGE_KEY, this.isMuted ? "1" : "0");
    if (this.context) this.master.gain.setTargetAtTime(this.isMuted ? 0 : 0.8, this.context.currentTime, 0.02);
    this.listeners.forEach((listener) => listener());
  }

  /** Browsers only allow audio after a click or key press. Returns cleanup. */
  connect() {
    const unlock = () => {
      if (!this.context) this.build();
      void this.context?.resume();
    };
    const onVisibility = () => void (document.hidden ? this.context?.suspend() : this.context?.resume());
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
    document.addEventListener("visibilitychange", onVisibility);
    const unsubscribe = brain.subscribe(() => this.react());
    return () => {
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("keydown", unlock, true);
      document.removeEventListener("visibilitychange", onVisibility);
      unsubscribe();
      void this.context?.close();
      this.context = null;
      this.speaking = null;
    };
  }

  /** The one audio context. Call from a click the first time. */
  open() {
    if (!this.context) this.build();
    return this.context!;
  }

  /** Plays a ready-made sound as his voice, silencing any chirp in progress. */
  play(source: AudioBufferSourceNode) {
    const now = this.open().currentTime;
    this.speaking?.gain.cancelScheduledValues(now);
    this.speaking?.gain.setTargetAtTime(0, now, 0.02);
    source.connect(this.master);
  }

  /** How loud he and the room effects are right now. */
  level() {
    if (!this.context) return 0;
    this.meter.getFloatTimeDomainData(this.readings);
    return Math.sqrt(this.readings.reduce((sum, v) => sum + v * v, 0) / this.readings.length);
  }

  /** Hushes wind and ambience, so the microphone hears people and not them. */
  duck(on: boolean) {
    this.ducked = on;
    const { wind, night, ambience } = look.get();
    this.setAmbience(ambience, night);
    this.setWind(wind ? 1 : 0);
  }

  petting(on: boolean) {
    if (this.petted === on) return;
    this.petted = on;
    this.updatePurr();
  }

  /** Soft pop for the nose; each tap in a row is higher. */
  boop(count = 1) {
    const lift = 1 + (count - 1) * 0.18;
    this.tone("sine", [[0, 950 * lift], [1, 260 * lift]], 0.09, 0.35);
  }

  squeak() {
    this.tone("sine", [[0, 620], [0.4, 1150], [1, 780]], 0.16, 0.16);
  }

  pat() {
    this.tone("sine", [[0, 520], [1, 700]], 0.12, 0.12);
  }

  footstep() {
    this.tone("sine", [[0, 190], [1, 90]], 0.07, 0.2);
    this.puff(900, 0.05, 0.05);
  }

  sneeze() {
    this.speak("sneeze");
    this.puff(3800, 0.28, 0.3, 0.42);
  }

  /** Fur brushing against a hand. */
  rustle(strength: number) {
    this.puff(1700, 0.16, 0.05 * strength);
  }

  /** One step of the little dance tune. */
  note(step: number) {
    const scale = [392, 440, 523.25, 587.33, 659.25, 784];
    const pick = scale[(step * 3 + (step % 4) * 2) % scale.length];
    this.tone("triangle", [[0, pick], [1, pick]], 0.22, 0.13);
    if (step % 2 === 0) this.tone("sine", [[0, 130], [1, 60]], 0.12, 0.25);
  }

  setAmbience(on: boolean, night: boolean) {
    this.ambient = { on, night };
    if (!this.context) return;
    this.air.gain.setTargetAtTime(on && !this.ducked ? (night ? 0.05 : 0.075) : 0, this.context.currentTime, 0.8);
  }

  setWind(strength: number) {
    if (this.context) this.gusts.gain.setTargetAtTime(this.ducked ? 0 : strength * 0.22, this.context.currentTime, 0.5);
  }

  /** Sparse chimes by day, crickets by night. Called every frame. */
  tick(now: number) {
    if (!this.context || !this.ambient.on || this.ducked || now < this.nextChime) return;
    if (this.ambient.night) {
      this.nextChime = now + 0.9 + Math.random() * 1.6;
      for (let i = 0; i < 3; i++) this.tone("sine", [[0, 4300], [1, 4200]], 0.035, 0.018, i * 0.06);
    } else {
      this.nextChime = now + 2.5 + Math.random() * 5;
      const pitch = [783.99, 880, 1046.5, 1174.66, 1318.51][Math.floor(Math.random() * 5)];
      this.tone("sine", [[0, pitch], [1, pitch]], 1.6, 0.035);
    }
  }

  /** Rubbery wobble when a cheek snaps back. */
  boing(strength: number) {
    const wobble: Point[] = [];
    for (let i = 0; i <= 14; i++) wobble.push([i / 14, 210 + 130 * strength * (i % 2 ? 1 : -1) * (1 - i / 14)]);
    this.tone("triangle", wobble, 0.65, 0.15 + strength * 0.3);
  }

  land(strength = 1) {
    this.tone("sine", [[0, 150], [1, 55]], 0.14, 0.4 * strength);
    this.puff(700, 0.12, 0.08 * strength);
  }

  private react() {
    const state = brain.snapshot();
    // Being startled again should be heard again; other moods speak once.
    const fresh = state !== this.lastState || state === "surprised";
    this.lastState = state;
    this.updatePurr();
    if (!fresh) return;
    if (state === "angry") this.hiss();
    if (state === "float") this.speak("coo");
    else if (state in VOICES) this.speak(state as keyof typeof VOICES);
  }

  private updatePurr() {
    if (!this.context) return;
    const level = this.lastState === "nap" ? 0.5 : this.petted && this.lastState !== "angry" ? 0.7 : 0;
    this.purring.gain.setTargetAtTime(level, this.context.currentTime, 0.25);
  }

  private build() {
    const context = new AudioContext();
    this.context = context;
    this.master = context.createGain();
    this.master.gain.value = this.muted() ? 0 : 0.8;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 12;
    this.meter = context.createAnalyser();
    this.meter.fftSize = 1024;
    this.master.connect(limiter).connect(this.meter).connect(context.destination);

    this.noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

    // Purr: low rumble chopped 25 times a second, swelling with each breath.
    this.purring = context.createGain();
    this.purring.gain.value = 0;
    const rumble = this.noiseSource(true);
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 320;
    const chop = context.createGain();
    chop.gain.value = 0.5;
    const breath = context.createGain();
    breath.gain.value = 0.65;
    this.wave(25, 0.5, chop.gain);
    this.wave(0.35, 0.35, breath.gain);
    rumble.connect(filter).connect(chop).connect(breath).connect(this.purring).connect(this.master);
    rumble.start();
    // Air: a soft bed for ambience, and gusts when the wind is up.
    this.air = context.createGain();
    this.gusts = context.createGain();
    this.air.gain.value = this.gusts.gain.value = 0;
    const breeze = this.noiseSource(true);
    const hush = context.createBiquadFilter();
    hush.type = "lowpass";
    hush.frequency.value = 420;
    const howl = context.createBiquadFilter();
    howl.type = "bandpass";
    howl.frequency.value = 520;
    howl.Q.value = 1.4;
    this.wave(0.17, 220, howl.frequency);
    breeze.connect(hush).connect(this.air).connect(this.master);
    breeze.connect(howl).connect(this.gusts).connect(this.master);
    breeze.start();
    const { wind, night, ambience } = look.get();
    this.setAmbience(ambience, night);
    this.setWind(wind ? 1 : 0);
    this.updatePurr();
  }

  private speak(name: keyof typeof VOICES) {
    const { context } = this;
    if (!context) return;
    const voice: Voice = VOICES[name];
    const now = context.currentTime;
    const end = now + voice.seconds;
    // One mouth, one voice: fade whatever he was saying.
    this.speaking?.gain.cancelScheduledValues(now);
    this.speaking?.gain.setTargetAtTime(0, now, 0.02);

    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(voice.volume, now + voice.seconds * 0.18);
    envelope.gain.setValueAtTime(voice.volume, now + voice.seconds * 0.5);
    envelope.gain.linearRampToValueAtTime(0, end);
    envelope.connect(this.master);
    this.speaking = envelope;

    const throat = context.createGain();
    const vary = 0.94 + Math.random() * 0.12;
    const cords = context.createOscillator();
    cords.type = "sawtooth";
    this.follow(cords.frequency, voice.pitch.map(([at, hz]) => [at, hz * 1.25 * vary]), now, voice.seconds);
    this.wave(6, 9, cords.frequency, end);
    cords.connect(throat);
    cords.start(now);
    cords.stop(end);
    if (voice.breath) {
      const air = this.noiseSource();
      const amount = context.createGain();
      amount.gain.value = voice.breath;
      air.connect(amount).connect(throat);
      air.start(now);
      air.stop(end);
    }
    if (voice.rough) {
      throat.gain.value = 1 - voice.rough / 2;
      this.wave(32, voice.rough / 2, throat.gain, end);
    }

    const formant = context.createBiquadFilter();
    formant.type = "bandpass";
    formant.Q.value = 2.5;
    this.follow(formant.frequency, voice.mouth, now, voice.seconds);
    const chest = context.createBiquadFilter();
    chest.type = "lowpass";
    chest.frequency.value = 900;
    const chestLevel = context.createGain();
    chestLevel.gain.value = 0.45;
    throat.connect(formant).connect(envelope);
    throat.connect(chest).connect(chestLevel).connect(envelope);
  }

  private hiss() {
    this.puff(3200, 0.6, 0.13);
  }

  /** Short burst of filtered noise. */
  private puff(hz: number, seconds: number, volume: number, delay = 0) {
    const { context } = this;
    if (!context) return;
    const now = context.currentTime + delay;
    const air = this.noiseSource();
    const filter = context.createBiquadFilter();
    filter.type = hz > 3000 ? "highpass" : "bandpass";
    filter.frequency.value = hz;
    const level = context.createGain();
    level.gain.setValueAtTime(0, now);
    level.gain.linearRampToValueAtTime(volume, now + Math.min(0.06, seconds * 0.2));
    level.gain.exponentialRampToValueAtTime(0.0005, now + seconds);
    air.connect(filter).connect(level).connect(this.master);
    air.start(now, Math.random());
    air.stop(now + seconds);
  }

  private tone(type: OscillatorType, pitch: Point[], seconds: number, volume: number, delay = 0) {
    const { context } = this;
    if (!context) return;
    const now = context.currentTime + delay;
    const oscillator = context.createOscillator();
    oscillator.type = type;
    this.follow(oscillator.frequency, pitch, now, seconds);
    const level = context.createGain();
    level.gain.setValueAtTime(0, now);
    level.gain.linearRampToValueAtTime(volume, now + 0.006);
    level.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    oscillator.connect(level).connect(this.master);
    oscillator.start(now);
    oscillator.stop(now + seconds);
  }

  private follow(param: AudioParam, points: Point[], start: number, seconds: number) {
    param.setValueAtTime(points[0][1], start);
    for (const [at, value] of points.slice(1)) param.linearRampToValueAtTime(value, start + at * seconds);
  }

  private wave(hz: number, depth: number, target: AudioParam, end?: number) {
    const oscillator = this.context!.createOscillator();
    oscillator.frequency.value = hz;
    const amount = this.context!.createGain();
    amount.gain.value = depth;
    oscillator.connect(amount).connect(target);
    oscillator.start();
    if (end) oscillator.stop(end);
  }

  private noiseSource(loop = false) {
    const source = this.context!.createBufferSource();
    source.buffer = this.noise;
    source.loop = loop;
    return source;
  }
}

export const sounds = new Sounds();
