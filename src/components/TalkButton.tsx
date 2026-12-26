"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import Icon from "./icons";
import { voice, type VoiceState } from "./voice";

const LABEL: Partial<Record<VoiceState, string>> = {
  asking: "Allow the mic", listening: "Say something", hearing: "I'm listening", speaking: "My turn",
};
const PROBLEM: Partial<Record<VoiceState, string>> = {
  blocked: "Barfi can't hear you. Allow the microphone for this site in your browser settings, then try again.",
  missing: "No microphone found. Connect one and try again.",
  unsupported: "This browser can't use the microphone here. Try Chrome or Safari.",
  failed: "The microphone didn't start. Close other apps using it and try again.",
};

/** Turns the microphone on; Barfi then repeats whatever he hears. */
export default function TalkButton({ className }: { className: string }) {
  const state = useSyncExternalStore(voice.subscribe, voice.snapshot, () => "off" as const);
  const button = useRef<HTMLButtonElement>(null);
  const live = state === "listening" || state === "hearing" || state === "speaking";

  useEffect(() => {
    // Never keep listening from a hidden tab.
    const onHide = () => document.hidden && voice.stop();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      voice.stop();
    };
  }, []);

  useEffect(() => {
    if (!live) return;
    let frame = 0, shown = 0;
    const draw = () => {
      shown += (voice.level - shown) * 0.3;
      button.current?.style.setProperty("--level", shown.toFixed(3));
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [live]);

  return (
    <div className="relative">
      <button
        ref={button}
        type="button"
        aria-pressed={live}
        aria-label={live ? "Stop talking to Barfi" : "Talk to Barfi"}
        onClick={() => voice.toggle()}
        className={`flex h-12 items-center gap-2 rounded-full pl-3.5 pr-4.5 text-sm font-bold ${live ? "bead talk" : "glass"} ${className}`}
      >
        <Icon name="mic" />
        {LABEL[state] ?? "Talk to me"}
      </button>
      <p role="status" className={PROBLEM[state] ? "glass panel absolute! right-0 top-full mt-3 w-64 rounded-2xl p-4 text-sm font-semibold leading-snug" : "sr-only"}>
        {PROBLEM[state]}
      </p>
    </div>
  );
}
