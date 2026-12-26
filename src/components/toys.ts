import { Vector3 } from "three";
import { brain } from "./brain";
import { puppet } from "./puppet";
import { sounds } from "./sounds";

export type Toy = "ball" | null;
export const BALL_RADIUS = 0.3;
const GROUND = -1.56 + BALL_RADIUS;

/** Barfi's ball. He watches it whenever it is out. */
class Toys {
  toy: Toy = null;
  position = new Vector3();
  velocity = new Vector3();
  spin = 0;
  private age = 0;
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  snapshot = () => this.toy;

  throwBall() {
    if (this.toy === "ball") return this.putAway();
    this.toy = "ball";
    this.age = 0;
    this.position.set(2.4, 1.6, 1.75);
    this.velocity.set(-2.4, 1, 0);
    brain.interrupt();
    this.listeners.forEach((listener) => listener());
  }

  putAway() {
    this.toy = null;
    this.listeners.forEach((listener) => listener());
  }

  /** Ball tapped by hand at world x. */
  hit(x: number) {
    this.velocity.set((this.position.x - x) * 9 + (Math.random() - 0.5), 4.6, 0);
    this.age = Math.min(this.age, 8);
    sounds.boop(1);
  }

  update(dt: number) {
    if (!this.toy) return;
    this.age += dt;
    const { position, velocity } = this;
    velocity.y -= 9 * dt;
    position.addScaledVector(velocity, dt);
    this.spin -= (velocity.x * dt) / BALL_RADIUS;
    if (position.y < GROUND) {
      if (velocity.y < -1) sounds.footstep();
      position.y = GROUND;
      velocity.y = Math.abs(velocity.y) > 0.8 ? -velocity.y * 0.68 : 0;
      velocity.x *= 0.9;
    }
    if (Math.abs(position.x) > 2.2) {
      position.x = Math.sign(position.x) * 2.2;
      velocity.x *= -0.8;
    }
    // Once it settles he can't resist knocking it back into play.
    if (velocity.y === 0 && Math.abs(velocity.x) < 0.5 && puppet.y === 0 && !puppet.hold) {
      puppet.jump(3.2);
      velocity.set((position.x > puppet.x ? 1 : -1) * (1 + Math.random() * 1.4), 4 + Math.random() * 1.4, 0);
      sounds.boop(1);
      if (brain.mood === "idle") brain.feel("happy", 1.6);
    }
    if (this.age > 24) this.putAway();
  }
}

export const toys = new Toys();
