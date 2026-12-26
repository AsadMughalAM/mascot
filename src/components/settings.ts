import { createStore } from "./store";

export const FURS = { snow: "#ffffff", peach: "#ffd3b8", mint: "#c4eed8", lilac: "#dccbff", cocoa: "#b98d72" };
export const EYE_COLORS = { amber: "#8a4a1c", ocean: "#2f78b8", forest: "#4d8a3a", violet: "#7b4fb8" };
export const ACCESSORIES = ["none", "bow", "glasses"] as const;

export const look = createStore("barfi-look", {
  fur: "snow" as keyof typeof FURS,
  eyes: "amber" as keyof typeof EYE_COLORS,
  accessory: "none" as (typeof ACCESSORIES)[number],
  place: "studio" as "studio" | "room",
  night: false,
  wind: false,
  ambience: false,
});

/** 0..1 each; the behaviour scheduler in brain.ts reads these. */
export const personality = createStore("barfi-personality", {
  energy: 0.5,
  affection: 0.6,
  stubbornness: 0.4,
  sleepiness: 0.4,
});

type Triple = [number, number, number];
export type Light = { key: Triple; sky: Triple; ground: Triple; kicker: Triple };

/** How each place lights the fur. Matches the lights in studio.ts / room.ts. */
export const LIGHTS: Record<"studio" | "room", { day: Light; night: Light }> = {
  studio: {
    day: { key: [0.68, 0.645, 0.61], sky: [0.165, 0.182, 0.222], ground: [0.145, 0.1, 0.11], kicker: [0.24, 0.12, 0.14] },
    night: { key: [0.42, 0.47, 0.64], sky: [0.085, 0.1, 0.19], ground: [0.08, 0.055, 0.09], kicker: [0.36, 0.19, 0.13] },
  },
  room: {
    day: { key: [0.68, 0.61, 0.52], sky: [0.155, 0.17, 0.19], ground: [0.12, 0.08, 0.06], kicker: [0.15, 0.18, 0.25] },
    night: { key: [0.56, 0.4, 0.25], sky: [0.06, 0.07, 0.115], ground: [0.075, 0.045, 0.03], kicker: [0.1, 0.14, 0.26] },
  },
};
