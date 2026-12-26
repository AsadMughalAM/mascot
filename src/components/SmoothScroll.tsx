"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ReactLenis, useLenis, type LenisRef } from "lenis/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

/** Lenis runs on GSAP's ticker so scroll and animations share one clock. */
export default function SmoothScroll({ children }: { children: ReactNode }) {
  const lenisRef = useRef<LenisRef>(null);

  const settle = useRef<gsap.core.Tween>(null);

  // Scrolling turns Barfi round. Once it rests he finishes the turn, so he is
  // never left with his back to you.
  useLenis((lenis) => {
    ScrollTrigger.update();
    settle.current?.kill();
    if (lenis.progress < 0.002 || lenis.progress > 0.998) return;
    settle.current = gsap.delayedCall(0.6, () =>
      lenis.scrollTo(lenis.progress < 0.5 ? 0 : lenis.limit, { duration: 1.3 }),
    );
  });

  useEffect(() => {
    const update = (time: number) => lenisRef.current?.lenis?.raf(time * 1000);
    gsap.ticker.add(update);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(update);
      settle.current?.kill();
    };
  }, []);

  return (
    <ReactLenis root options={{ autoRaf: false }} ref={lenisRef}>
      {children}
    </ReactLenis>
  );
}
