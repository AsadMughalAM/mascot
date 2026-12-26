import gsap from "gsap";
import { MathUtils, Vector3 } from "three";
import { brain } from "./brain";
import { furUniforms } from "./fur";
import { personality } from "./settings";
import { sounds } from "./sounds";

const { clamp, damp } = MathUtils;

export type Part = "nose" | "eye" | "ear" | "tail" | "paw" | "cheek" | "head" | "belly" | "body";

export class Spring {
  value = 0;
  speed = 0;
  constructor(private stiffness: number, private damping: number) {}
  update(target: number, dt: number) {
    this.speed += ((target - this.value) * this.stiffness - this.speed * this.damping) * dt;
    this.value += this.speed * dt;
    return this.value;
  }
}

/** Soft parts that stretch: furthest reach, and how tightly the pull is focused. */
const STRETCHY: Partial<Record<Part, { reach: number; focus: number }>> = {
  cheek: { reach: 1.45, focus: 1.7 },
  tail: { reach: 1.1, focus: 2.6 },
  ear: { reach: 0.95, focus: 4 },
};

type Hold = {
  part: Part;
  side: number;
  start: Vector3;
  hand: Vector3;
  drag: Vector3;
  from: { x: number; y: number };
  seconds: number;
  moved: boolean;
  soothed: boolean;
};

/** Barfi's physical body: gravity, springs, and whatever a hand does to him. */
class Puppet {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  squash = new Spring(210, 11);
  tilt = new Spring(120, 9);
  yaw = new Spring(70, 11);
  nod = new Spring(70, 11);
  tailSwing = new Spring(90, 5);
  ears = [new Spring(260, 9), new Spring(260, 9)];
  /** Paw height, left then right. */
  paws = [0, 0];
  walking = 0;
  /** Where he likes to sit, and how far he can be carried before leaving the screen. */
  home = 0;
  range = 1.9;
  /** How far up the screen the view is shifted, in pixels, to clear a panel. */
  lift = 0;
  hold: Hold | null = null;
  /** Grabbed point, in body space. Glides over if grabbed again mid-wobble. */
  anchor = new Vector3();
  private grip = new Vector3();
  /** Pops the pillow in under him when he naps. */
  pillow = new Spring(80, 9);

  private pull = furUniforms.uPull.value;
  private pullSpeed = new Vector3();
  private pullTarget = new Vector3();
  private step = 0;
  private landedAt = -10;
  private lastEar = -10;
  private hops = 0;

  get carried() {
    return !!this.hold?.moved && (this.hold.part === "body" || this.hold.part === "belly");
  }

  grab(part: Part, anchor: Vector3, point: Vector3, centre: Vector3) {
    if (part === "nose") return this.boop();
    if (part === "eye") return this.pokeEye(anchor.x < 0 ? 0 : 1);
    brain.interrupt();
    this.hold = {
      part, side: anchor.x < 0 ? -1 : 1, start: point.clone(), hand: point.clone(), drag: new Vector3(),
      from: { x: this.x, y: this.y }, seconds: 0, moved: false, soothed: false,
    };
    const soft = STRETCHY[part];
    this.grip.copy(anchor);
    if (this.pull.length() < 0.05) this.anchor.copy(anchor);
    furUniforms.uFocus.value = soft?.focus ?? 4.5;
    // A press sinks in; soft parts then follow the hand instead.
    this.pullTarget.copy(centre).sub(point).setLength(soft ? 0.1 : part === "paw" ? 0 : 0.36);
    sounds.rustle(0.5);
  }

  drag(point: Vector3) {
    const { hold } = this;
    if (!hold) return;
    hold.hand.copy(point);
    hold.drag.copy(point).sub(hold.start);
    const distance = hold.drag.length();
    if (!hold.moved && distance > (STRETCHY[hold.part] ? 0.05 : 0.1)) {
      hold.moved = true;
      if (this.carried) brain.feel("surprised", 1);
    }
    if (!hold.moved) return;
    if (!STRETCHY[hold.part]) this.pullTarget.set(0, 0, 0);
    if (this.carried) brain.shaken(point.x * 0.5);
  }

  release() {
    const { hold } = this;
    if (!hold) return;
    this.hold = null;
    this.pullTarget.set(0, 0, 0);
    if (hold.soothed) return;
    if (!hold.moved) return this.tap(hold.part, hold.side);
    const strength = clamp(this.pull.length(), 0, 1);
    if (hold.part === "cheek") {
      sounds.boing(strength);
      brain.annoy(strength * 0.45, strength > 0.5 ? "surprised" : "happy", 1.2);
    } else if (hold.part === "tail") {
      sounds.boing(strength * 0.7);
      this.tailSwing.speed += hold.side * 9;
      brain.annoy(0.5, "surprised", 1);
    } else if (hold.part === "ear") {
      this.flickEar(hold.side < 0 ? 0 : 1, 9);
      brain.annoy(0.3, "confused", 1.4);
    } else if (hold.part === "head") {
      sounds.boing(0.4);
      if (hold.drag.y < -0.3) this.jump(3.2);
      if (brain.mood !== "dizzy") brain.annoy(0.2, "happy", 1.4);
    }
  }

  /** Reaction to a light touch. Also used by the Pet panel. */
  tap(part: Part, side = 1) {
    if (part === "nose") return this.boop();
    if (part === "eye") return this.pokeEye(side < 0 ? 0 : 1);
    if (part === "ear") {
      this.flickEar(side < 0 ? 0 : 1, 12);
      return brain.annoy(0.15, "happy", 1.2);
    }
    if (part === "tail") {
      this.tailSwing.speed += 12;
      this.jump(2.2);
      return brain.annoy(0.3, "surprised", 1);
    }
    if (part === "paw") {
      gsap.fromTo(this.paws, { [side < 0 ? 0 : 1]: 0 }, { [side < 0 ? 0 : 1]: 0.42, duration: 0.22, yoyo: true, repeat: 3, ease: "sine.inOut" });
      return brain.annoy(0.1, "happy", 1.4);
    }
    if (part === "cheek") {
      this.tilt.speed += side * 1.6;
      return brain.annoy(0.15, "happy", 1.6);
    }
    if (part === "head") {
      this.squash.speed -= 2.6;
      sounds.pat();
      return brain.annoy(0.05, "happy", 2);
    }
    // Belly: jelly wobble.
    this.squash.speed -= 3.4;
    this.tilt.speed += side * 0.8;
    sounds.squeak();
    brain.annoy(0.32, "happy", 1.2);
  }

  /** Pokes a spot without a hand, for the Pet panel and keyboard users. */
  press(part: Part, anchor: [number, number, number]) {
    this.anchor.set(...anchor);
    this.grip.copy(this.anchor);
    furUniforms.uFocus.value = STRETCHY[part]?.focus ?? 4.5;
    this.pull.copy(this.anchor).setLength(part === "cheek" ? 0.55 : -0.3);
    this.tap(part, anchor[0] < 0 ? -1 : 1);
  }

  flickEar(index: number, power: number) {
    this.ears[index].speed += power;
  }

  hoverEar(index: number) {
    if (brain.now - this.lastEar < 0.6) return;
    this.lastEar = brain.now;
    this.flickEar(index, 8);
  }

  jump(power: number) {
    if (this.y > 0.02 || this.carried) return;
    this.vy = power * (0.85 + personality.get().energy * 0.3);
    this.squash.speed += power * 0.7;
  }

  /** Double click: three delighted jumps. */
  celebrate() {
    this.hold = null;
    this.hops = 2;
    brain.feel("happy", 3);
    this.jump(4.6);
  }

  private boop() {
    const count = brain.boop();
    sounds.boop(count);
    gsap.killTweensOf(brain.recoil);
    gsap
      .timeline()
      .to(brain.recoil, { value: 1, duration: 0.14, ease: "power3.out" })
      .to(brain.blink, { value: 1, duration: 0.08, yoyo: true, repeat: 1 }, "<")
      .to(brain.recoil, { value: 0, duration: 1.1, ease: "elastic.out(1, 0.5)" });
    this.squash.speed -= 1.6;
    if (count === 2) gsap.to(brain.crossed, { value: 1, duration: 0.2, yoyo: true, repeat: 1, repeatDelay: 0.8 });
    if (count === 3) gsap.delayedCall(0.45, () => this.sneeze());
  }

  sneeze() {
    sounds.sneeze();
    gsap
      .timeline()
      .to(brain.blink, { value: 1, duration: 0.12 })
      .to(brain.recoil, { value: -0.5, duration: 0.3, ease: "power1.in" }, "<")
      .call(() => {
        this.squash.speed -= 6;
        this.nod.speed += 7;
        this.tailSwing.speed += 10;
        this.ears.forEach((ear) => (ear.speed -= 10));
      })
      .to(brain.recoil, { value: 0.7, duration: 0.08 })
      .to(brain.blink, { value: 0, duration: 0.25 }, "+=0.2")
      .to(brain.recoil, { value: 0, duration: 0.9, ease: "elastic.out(1, 0.5)" }, "<");
  }

  /** One eye squeezes shut, both go cross-eyed. */
  private pokeEye(index: number) {
    brain.annoy(0.35, "confused", 1.5);
    sounds.squeak();
    gsap
      .timeline()
      .to(brain.wink[index], { value: 1, duration: 0.08 })
      .to(brain.crossed, { value: 1, duration: 0.18 }, "<")
      .to(brain.wink[index], { value: 0, duration: 0.2 }, "+=0.35")
      .to(brain.wink[1 - index], { value: 1, duration: 0.09, yoyo: true, repeat: 1 })
      .to(brain.crossed, { value: 0, duration: 0.3 });
  }

  update(dt: number) {
    // Small fixed steps keep the stiff springs stable at low frame rates.
    const steps = Math.ceil(dt / 0.004);
    const soft = this.hold?.moved && STRETCHY[this.hold.part];
    if (soft) {
      // Measured from where the skin is now, so it stays under the finger even
      // as he turns. Plush resistance: the further, the harder.
      this.pullTarget.copy(this.hold!.hand).sub(furUniforms.uPullAt.value);
      const distance = this.pullTarget.length();
      this.pullTarget.setLength(soft.reach * (1 - Math.exp(-distance / soft.reach)));
    }
    for (let i = 0; i < steps; i++) this.integrate(dt / steps);
    const { hold } = this;
    if (hold) {
      hold.seconds += dt;
      if (!hold.moved && !hold.soothed && hold.seconds > 0.75) {
        hold.soothed = true;
        this.pullTarget.multiplyScalar(0.4);
        brain.feel("sleepy", 6);
      }
    }
    const facial = hold?.part === "cheek" || (!hold && furUniforms.uFocus.value < 2);
    brain.strain = facial ? clamp((this.pull.length() - 0.06) / 1.05, 0, 1) : 0;
  }

  private integrate(dt: number) {
    const { hold, pull, pullSpeed, pullTarget } = this;
    const { face } = brain;
    this.anchor.lerp(this.grip, 1 - Math.exp(-22 * dt));
    this.pillow.update(face.sleep > 0.4 ? 1 : 0, dt);

    // Plush surface: follows the hand closely, wobbles when let go.
    const stiffness = hold ? 520 : 190;
    const drag = hold ? 44 : 9.5;
    pullSpeed.x += ((pullTarget.x - pull.x) * stiffness - pullSpeed.x * drag) * dt;
    pullSpeed.y += ((pullTarget.y - pull.y) * stiffness - pullSpeed.y * drag) * dt;
    pullSpeed.z += ((pullTarget.z - pull.z) * stiffness - pullSpeed.z * drag) * dt;
    pull.addScaledVector(pullSpeed, dt);

    if (this.carried && hold) {
      const tx = clamp(hold.from.x + hold.drag.x, -this.range, this.range);
      const ty = clamp(hold.from.y + hold.drag.y, 0, 0.55);
      this.vx = (tx - this.x) * 13;
      this.vy = (ty - this.y) * 13;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.landedAt = brain.now;
      this.walking = 0;
    } else {
      this.vx = damp(this.vx, 0, 6, dt);
      this.vy -= 17 * dt;
      this.y += this.vy * dt;
      if (this.y <= 0) {
        if (this.vy < -1.2) this.land(-this.vy);
        this.y = 0;
        this.vy = 0;
      }
      this.walkHome(dt);
    }

    // Head pressed or lifted by hand; stretched by speed in the air.
    const pressed = hold?.part === "head" && hold.moved ? clamp(hold.drag.y * 0.42, -0.42, 0.24) : 0;
    const airborne = clamp(Math.abs(this.vy) * 0.018, 0, 0.12);
    const hanging = this.carried ? 0.07 : 0;
    this.squash.update(face.squash - 1 + pressed + airborne + hanging, dt);
    const pushed = hold?.part === "head" && hold.moved ? clamp(-hold.drag.x * 0.3, -0.45, 0.45) : 0;
    const hang = this.carried ? clamp(-this.vx * 0.09, -0.5, 0.5) : 0;
    // Leans into a pulled cheek.
    const led = hold?.part === "cheek" && hold.moved ? -pull.x * 0.12 : 0;
    this.tilt.update(-face.tilt + pushed + hang + led, dt);
    this.tailSwing.update(0, dt);
    this.ears.forEach((ear) => ear.update(clamp(-this.vy * 0.06, -0.4, 0.4), dt));
  }

  private land(impact: number) {
    this.landedAt = brain.now;
    this.squash.speed -= impact * 0.95;
    sounds.land(clamp(impact / 6, 0.2, 1));
    if (this.hops > 0) {
      this.hops--;
      gsap.delayedCall(0.09, () => this.jump(4.2));
    }
  }

  private walkHome(dt: number) {
    const away = Math.abs(this.home - this.x);
    const ready = !this.hold && this.y === 0 && brain.now - this.landedAt > 0.9 && brain.face.sleep < 0.1;
    if (away > 0.02 && ready && brain.mood !== "dizzy") {
      this.walking = Math.sign(this.home - this.x);
      this.x += this.walking * Math.min(away, 0.95 * dt);
      const before = Math.floor(this.step / Math.PI);
      this.step += dt * 11;
      if (Math.floor(this.step / Math.PI) !== before) sounds.footstep();
      this.paws[0] = Math.max(0, Math.sin(this.step)) * 0.2;
      this.paws[1] = Math.max(0, -Math.sin(this.step)) * 0.2;
    } else if (this.walking) {
      this.walking = 0;
      this.paws[0] = this.paws[1] = 0;
    }
  }
}

export const puppet = new Puppet();
