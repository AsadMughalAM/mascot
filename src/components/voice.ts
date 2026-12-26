import { brain } from "./brain";
import { sounds } from "./sounds";
import { loudness, squeaky } from "./squeaky";

export type VoiceState =
  | "off" | "asking" | "listening" | "hearing" | "speaking"
  // Why it could not start.
  | "blocked" | "missing" | "unsupported" | "failed";

const LONGEST = 12;
/** Seconds: silence that ends a sentence, shortest sentence, and run-up kept from before it. */
const PAUSE = 0.65;
const SHORTEST = 0.22;
const RUN_UP = 0.28;

/**
 * Listens, then says it back in Barfi's voice. Once on it needs no more taps:
 * he hears when someone starts and stops talking. Sound stays in memory only.
 */
class VoiceBox {
  /** How loud the person is, 0..1. */
  level = 0;
  private state: VoiceState = "off";
  private attempt = 0;
  private stream: MediaStream | null = null;
  private nodes: AudioNode[] = [];
  private blocks: Float32Array[] = [];
  private floor = 0.004;
  private loud = 0;
  private voiced = 0;
  private silence = 0;
  private deafUntil = 0;
  private playing: { source: AudioBufferSourceNode; levels: Float32Array; started: number } | null = null;
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  snapshot = () => this.state;

  get on() {
    return this.state === "listening" || this.state === "hearing" || this.state === "speaking";
  }

  toggle() {
    if (this.on || this.state === "asking") this.stop();
    else void this.start();
  }

  stop(state: VoiceState = "off") {
    this.attempt++;
    this.playing?.source.stop();
    this.playing = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.nodes.forEach((node) => node.disconnect());
    this.nodes = [];
    this.level = 0;
    sounds.duck(false);
    this.become(state);
  }

  private async start() {
    const attempt = ++this.attempt;
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") return this.become("unsupported");
    const context = sounds.open();
    this.become("asking");
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      await context.audioWorklet.addModule("/mic.js");
      await context.resume();
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      if (attempt !== this.attempt) return;
      const name = error instanceof DOMException ? error.name : "";
      return this.become(name === "NotAllowedError" ? "blocked" : name === "NotFoundError" ? "missing" : "failed");
    }
    // Switched off again while the browser was still asking.
    if (attempt !== this.attempt) return stream.getTracks().forEach((track) => track.stop());

    this.stream = stream;
    stream.getAudioTracks()[0].onended = () => this.stop();
    const source = context.createMediaStreamSource(stream);
    const mic = new AudioWorkletNode(context, "mic");
    // Some browsers only run nodes that lead somewhere, so it leads to silence.
    const silent = context.createGain();
    silent.gain.value = 0;
    source.connect(mic).connect(silent).connect(context.destination);
    mic.port.onmessage = ({ data }: MessageEvent<Float32Array>) => this.hear(data, context);
    this.nodes = [source, mic, silent];
    this.floor = 0.004;
    this.forget();
    this.deafUntil = context.currentTime + 0.3;
    if (sounds.muted()) sounds.toggle();
    sounds.duck(true);
    this.become("listening");
  }

  private hear(block: Float32Array, context: AudioContext) {
    if (this.state !== "listening" && this.state !== "hearing") return;
    const seconds = block.length / context.sampleRate;
    const rms = Math.sqrt(block.reduce((sum, v) => sum + v * v, 0) / block.length);
    // Never answers himself: his own chirps and purrs don't count.
    if (context.currentTime < this.deafUntil || (this.state === "listening" && sounds.level() > 0.02)) {
      this.level = 0;
      return this.forget();
    }
    this.level = Math.min(1, rms * 9);
    this.blocks.push(block);

    if (this.state === "listening") {
      // Learns how noisy the room is, quickly downwards and slowly upwards.
      this.floor += (rms - this.floor) * (rms < this.floor ? 0.25 : 0.015);
      this.loud = rms > Math.max(0.012, this.floor * 3) ? this.loud + seconds : 0;
      if (this.loud < 0.06) {
        if (this.blocks.length * seconds > RUN_UP) this.blocks.shift();
        return;
      }
      this.voiced = this.loud;
      this.silence = 0;
      brain.interrupt();
      return this.become("hearing");
    }

    if (rms > Math.max(0.008, this.floor * 2)) {
      this.voiced += seconds;
      this.silence = 0;
    } else this.silence += seconds;
    const finished = this.silence > PAUSE || this.blocks.length * seconds > LONGEST;
    if (!finished) return;
    if (this.voiced < SHORTEST) {
      this.forget();
      return this.become("listening");
    }
    // Leave out most of the silence that told us they were done.
    const spare = Math.max(0, Math.floor((this.silence - 0.12) / seconds));
    this.answer(this.blocks.slice(0, this.blocks.length - spare), context);
  }

  private answer(blocks: Float32Array[], context: AudioContext) {
    const words = new Float32Array(blocks.length * blocks[0].length);
    blocks.forEach((block, i) => words.set(block, i * block.length));
    this.forget();
    this.level = 0;
    const voice = squeaky(words, context.sampleRate);
    const buffer = context.createBuffer(1, voice.length, context.sampleRate);
    buffer.copyToChannel(voice, 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    sounds.play(source);
    const started = context.currentTime + 0.12;
    source.start(started);
    this.playing = { source, levels: loudness(voice, context.sampleRate), started };
    source.onended = () => {
      if (this.playing?.source !== source) return;
      this.playing = null;
      this.deafUntil = context.currentTime + 0.3;
      this.become("listening");
    };
    this.become("speaking");
  }

  /** Called every frame, so his mouth follows what is being heard. */
  tick() {
    brain.attentive = this.state === "hearing";
    if (!this.playing) return void (brain.talking = null);
    const context = sounds.open();
    const at = context.currentTime - (context.outputLatency || 0) - this.playing.started;
    brain.talking = this.playing.levels[Math.floor(at * 60)] ?? 0;
  }

  private forget() {
    this.blocks = [];
    this.loud = this.voiced = this.silence = 0;
  }

  private become(state: VoiceState) {
    if (state === this.state) return;
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }
}

export const voice = new VoiceBox();
