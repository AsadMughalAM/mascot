import { MathUtils } from "three";
import { personality } from "./settings";

export const MOODS = ["idle", "happy", "angry", "confused", "sleepy", "surprised"] as const;
export const HABITS = ["yawn", "float", "ignore", "nap"] as const;
export type Mood = (typeof MOODS)[number] | "dizzy";
/** The last few are things he only does by himself or through a toy. */
export type Habit = (typeof HABITS)[number] | "glance" | "around" | "wiggle" | "dance";

/** Everything the face and body can express. Lids: 0 open, 1 closed. */
const IDLE = {
  lid: 0.08, lowerLid: 0, lidTilt: 0,
  browY: 0, browTilt: 0, browSkew: 0,
  pupil: 1, sparkle: 0, smile: 1, mouthOpen: 0, mouthWide: 1,
  ear: 0, tilt: 0, lean: 0, squash: 1, tail: 2.2, float: 0, sleep: 0,
  bounce: 0, stomp: 0, sway: 0, wiggle: 0,
};
export type Face = typeof IDLE;

const POSES: Record<Mood, Partial<Face>> = {
  idle: {},
  happy: { lid: 0.06, lowerLid: 0.42, browY: 0.06, pupil: 1.12, sparkle: 1, smile: 1.4, mouthOpen: 0.8, mouthWide: 1.25, ear: 0.12, squash: 1.02, tail: 11, bounce: 1 },
  angry: { lid: 0.42, lowerLid: 0.25, lidTilt: 0.42, browY: -0.05, browTilt: 0.5, pupil: 0.75, smile: -1.2, mouthWide: 0.85, ear: -0.5, lean: 0.14, squash: 0.95, tail: 9, stomp: 1 },
  confused: { lid: 0.12, lowerLid: 0.1, browY: 0.04, browSkew: 0.09, pupil: 0.85, smile: -0.35, mouthWide: 0.65, ear: -0.1, tilt: 0.28 },
  sleepy: { lid: 0.64, lowerLid: 0.1, browY: 0.02, browTilt: -0.15, smile: 0.4, ear: -0.25, tilt: 0.06, lean: 0.12, squash: 0.96, tail: 0.8, sway: 1 },
  surprised: { lid: 0, browY: 0.12, pupil: 0.62, smile: 0, mouthOpen: 0.75, mouthWide: 0.6, ear: 0.25, lean: -0.1, squash: 1.06, tail: 1 },
  dizzy: { lid: 0.3, lowerLid: 0.2, browSkew: 0.07, pupil: 0.55, smile: -0.4, mouthOpen: 0.3, mouthWide: 0.8, ear: -0.3, sway: 3.2, tail: 1 },
};
const ASLEEP: Partial<Face> = { lid: 1, lowerLid: 0.2, smile: 1.15, mouthWide: 0.85, browY: -0.02, browTilt: -0.12, ear: -0.4, tilt: 0.1, lean: 0.1, squash: 0.84, tail: 0.5, sleep: 1 };
const SECONDS: Record<Habit, number> = {
  yawn: 2.8, float: 6, ignore: 5, nap: 9, glance: 2.4, around: 3.6, wiggle: 1.8, dance: 7,
};

/** Decides what Barfi feels and does; the scene only draws the result. */
class Brain {
  face: Face = { ...IDLE };
  mood: Mood = "idle";
  habit: Habit | null = null;
  /** Tweened 0..1 by GSAP. `wink` is per eye. */
  blink = { value: 0 };
  wink = [{ value: 0 }, { value: 0 }];
  recoil = { value: 0 };
  crossed = { value: 0 };
  /** How hard his face is being pulled, 0..1. */
  strain = 0;
  /** Someone is talking to him. */
  attentive = false;
  /** How wide his own words open his mouth, 0..1; null when quiet. */
  talking: number | null = null;
  autoHabits = true;
  now = 0;

  private moodEnds = 0;
  private habitStarted = 0;
  private habitEnds = 0;
  private lastHabit: Habit | null = null;
  private nextHabit = 5;
  private lastInput = 0;
  private dozing = false;
  private affection = 0;
  private irritation = 0;
  private dizziness = 0;
  private lastX = 0;
  private swing = 0;
  private boops = 0;
  private lastBoop = -10;
  private leftAt: number | null = null;
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  snapshot = (): Mood | Habit => this.habit ?? this.mood;

  feel(mood: Mood, seconds = 5) {
    this.touch();
    this.habit = null;
    this.mood = mood;
    this.moodEnds = this.now + seconds;
    this.nextHabit = this.now + 5 - personality.get().energy * 2;
    this.changed();
  }

  start(habit: Habit) {
    this.mood = "idle";
    this.habit = this.lastHabit = habit;
    this.habitStarted = this.now;
    this.habitEnds = this.now + SECONDS[habit];
    this.changed();
  }

  /** Being handled: drop whatever he was up to. */
  interrupt() {
    this.touch();
    this.habit = null;
    this.nextHabit = this.now + 4;
    this.changed();
  }

  /** Cursor moved. x is -1..1. Rapid side-to-side shaking is confusing. */
  see(x: number) {
    if (this.leftAt !== null) {
      const away = this.now - this.leftAt;
      this.leftAt = null;
      if (away > 1.5 && !this.dozing) this.feel("happy", 2);
    }
    this.countSwing(x, 0.3, () => this.feel("confused", 3.5));
    if (this.dozing) this.feel("surprised", 1.1);
    else this.lastInput = this.now;
  }

  /** Carried from side to side. */
  shaken(x: number) {
    this.countSwing(x, 0.25, () => this.feel("dizzy", 3.6));
  }

  leave() {
    this.leftAt = this.now;
  }

  get abandoned() {
    return this.leftAt !== null;
  }

  pet() {
    this.affection += 0.03 + personality.get().affection * 0.035;
    if (this.affection > 1 && this.mood !== "angry") {
      this.affection = 0.6;
      this.feel("happy", 2.5);
    }
  }

  /** Nose tap. Returns how many in a row, which decides how silly it gets. */
  boop() {
    this.boops = this.now - this.lastBoop < 3.5 ? this.boops + 1 : 1;
    this.lastBoop = this.now;
    if (this.boops >= 4) this.feel("angry", 4);
    else this.feel(this.boops === 2 ? "confused" : "surprised", 1.2);
    return this.boops;
  }

  /** Poked, pulled or tapped. Too much too fast and he loses patience. */
  annoy(amount: number, reaction: Mood, seconds: number) {
    this.irritation += amount * (0.6 + personality.get().stubbornness);
    if (this.irritation > 1.2) {
      this.irritation = 0;
      this.feel("angry", 4);
    } else if (this.mood !== "angry") this.feel(reaction, seconds);
    else this.touch();
  }

  spun() {
    if (this.mood !== "dizzy") this.feel("dizzy", 2.6);
  }

  get watching() {
    return this.habit !== "ignore" && this.habit !== "nap" && !this.dozing;
  }

  /** Where he looks in screen space (-1..1), given where the cursor is. */
  gaze(x: number, y: number): [number, number] {
    const t = this.now - this.habitStarted;
    if (this.attentive || this.talking !== null) return [Math.sin(this.now * 1.6) * 0.08, -0.05];
    if (this.habit === "nap" || this.dozing) return [0, 0];
    if (this.habit === "ignore") {
      // Turns away, sneaks a look to check you noticed, turns away again.
      if (t > 2.3 && t < 3.1) return [x, y];
      return [x > 0 ? -1 : 1, -0.5];
    }
    if (this.habit === "glance") return [0, -0.05];
    if (this.habit === "around") return [Math.sin(t * 1.8) * 1.1, -0.35 + Math.cos(t * 2.6) * 0.3];
    if (this.mood === "confused") return [x * 0.4 + Math.sin(this.now * 2.4) * 0.5, y * 0.4 - 0.3];
    if (this.abandoned) return [x * 1.5, y * 1.5];
    return [x, y];
  }

  update(dt: number) {
    this.now += dt;
    this.affection = Math.max(0, this.affection - dt * 0.25);
    this.irritation = Math.max(0, this.irritation - dt * 0.12);
    this.dizziness = Math.max(0, this.dizziness - dt * 0.6);

    if (this.mood !== "idle" && this.now > this.moodEnds) {
      this.mood = "idle";
      this.nextHabit = this.now + this.pause();
      this.changed();
    }
    if (this.habit && this.now > this.habitEnds && !this.dozing) {
      this.habit = null;
      this.nextHabit = this.now + this.pause();
      this.changed();
    }
    this.getBored();

    const target = this.pose();
    const speed = this.mood === "surprised" || this.strain > 0.02 ? 18 : 8;
    for (const key of Object.keys(IDLE) as (keyof Face)[]) {
      this.face[key] = MathUtils.damp(this.face[key], target[key], speed, dt);
    }
    // Lips have to keep up with syllables.
    if (this.talking !== null) this.face.mouthOpen = MathUtils.damp(this.face.mouthOpen, this.talking * 1.15, 32, dt);
  }

  private pose() {
    const target: Face = { ...IDLE, ...POSES[this.mood] };
    const time = this.now - this.habitStarted;
    if (this.habit === "nap") Object.assign(target, ASLEEP);
    if (this.habit === "float") Object.assign(target, { float: 1, lowerLid: 0.3, tail: 3.5 });
    if (this.habit === "glance") Object.assign(target, { tilt: 0.16, pupil: 1.18, sparkle: 1, browY: 0.04 });
    if (this.habit === "wiggle") Object.assign(target, { wiggle: 1, tail: 14, lowerLid: 0.3 });
    if (this.habit === "dance") {
      Object.assign(target, { ...POSES.happy, mouthOpen: 0.4, wiggle: 0.8, tilt: Math.sin(time * 6.28) * 0.2 });
    }
    if (this.habit === "yawn") {
      const wide = Math.sqrt(Math.max(0, Math.sin(Math.PI * MathUtils.clamp(time / SECONDS.yawn, 0, 1))));
      Object.assign(target, { lid: 0.1 + wide * 0.85, lowerLid: wide * 0.3, mouthOpen: wide * 1.5, browY: wide * 0.1, lean: -wide * 0.2, ear: -wide * 0.3 });
    }
    if (this.attentive) {
      // All ears.
      Object.assign(target, { lid: 0, lowerLid: 0, browY: 0.1, pupil: 1.22, sparkle: 0.6, smile: 1.1, mouthOpen: 0, ear: 0.4, tilt: 0.16, lean: 0.06, tail: 4 });
    } else if (this.talking !== null) {
      Object.assign(target, {
        lid: 0.04, lowerLid: 0.22, browY: 0.03 + this.talking * 0.08, sparkle: 0.8, smile: 1.25, mouthOpen: this.talking * 1.15, mouthWide: 1.05,
        ear: 0.12, tilt: Math.sin(this.now * 3.1) * 0.08, lean: this.talking * 0.05, squash: 1 + this.talking * 0.045, tail: 9,
      });
    }
    if (this.mood === "sleepy") target.lid += Math.max(0, Math.sin(this.now * 1.1)) ** 6 * 0.36;
    if (this.strain > 0.02) {
      const { lerp } = MathUtils;
      target.lid = lerp(target.lid, 0.22, this.strain);
      target.lowerLid = lerp(target.lowerLid, 0.5, this.strain);
      target.browTilt = lerp(target.browTilt, -0.4, this.strain);
      target.mouthWide = 1 + this.strain * 0.5;
      target.mouthOpen = Math.max(target.mouthOpen, (this.strain - 0.45) * 0.8);
    }
    return target;
  }

  private getBored() {
    if (this.strain > 0.02 || this.attentive || this.talking !== null) return this.touch();
    const { sleepiness } = personality.get();
    const patience = 1.4 - sleepiness;
    const quiet = this.now - this.lastInput;
    if (quiet > 22 * patience) {
      if (this.dozing) return;
      this.start("nap");
      this.dozing = true;
    } else if (quiet > 14 * patience && this.mood === "idle") {
      this.habit = null;
      this.mood = "sleepy";
      this.moodEnds = Infinity;
      this.changed();
    } else if (quiet < 1 && this.mood === "sleepy" && this.moodEnds === Infinity) {
      this.moodEnds = this.now;
    } else if (this.autoHabits && this.mood === "idle" && !this.habit && this.now > this.nextHabit) {
      this.start(this.choose());
    }
  }

  /** Weighted by personality, and never the same thing twice running. */
  private choose(): Habit {
    const { energy, affection, stubbornness, sleepiness } = personality.get();
    const weights: [Habit, number][] = [
      ["glance", 0.4 + affection], ["around", 0.7], ["wiggle", 0.2 + energy * 1.2], ["float", 0.15 + energy * 0.5],
      ["ignore", stubbornness], ["yawn", 0.1 + sleepiness * 0.8], ["nap", sleepiness * 0.25],
    ];
    const options = weights.filter(([habit]) => habit !== this.lastHabit);
    let roll = Math.random() * options.reduce((sum, [, weight]) => sum + weight, 0);
    return (options.find(([, weight]) => (roll -= weight) <= 0) ?? options[0])[0];
  }

  private pause() {
    return 2 + Math.random() * (6 - personality.get().energy * 4);
  }

  private countSwing(x: number, least: number, overwhelmed: () => void) {
    const dx = x - this.lastX;
    this.lastX = x;
    if (dx * this.swing < 0) {
      if (Math.abs(this.swing) > least) this.dizziness += 0.4;
      this.swing = 0;
    }
    this.swing += dx;
    if (this.dizziness < 1.3) return;
    this.dizziness = 0;
    overwhelmed();
  }

  private touch() {
    this.lastInput = this.now;
    this.dozing = false;
  }

  private changed() {
    this.listeners.forEach((listener) => listener());
  }
}

export const brain = new Brain();
