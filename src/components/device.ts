/** Small touch screens: weak graphics chip, but a very sharp display. */
export const isPhone = () => Math.min(window.innerWidth, window.innerHeight) < 600 && matchMedia("(pointer: coarse)").matches;

/** Highest resolution worth drawing at, in pixels per CSS pixel. */
export const sharpest = () => Math.min(window.devicePixelRatio, isPhone() ? 2 : 1.5);
