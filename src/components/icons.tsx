import type { ReactNode } from "react";

const dots = (y = 10.5) => [<circle key="l" cx="8.6" cy={y} r="1.15" fill="currentColor" stroke="none" />, <circle key="r" cx="15.4" cy={y} r="1.15" fill="currentColor" stroke="none" />];
const smile = <path d="M9 14.6q3 2.4 6 0" />;

const SHAPES: Record<string, ReactNode> = {
  idle: <>{dots()}{smile}</>,
  happy: <><path d="M7 11q1.6-2.2 3.2 0M13.8 11q1.6-2.2 3.2 0" /><path d="M8.6 13.8h6.8a3.4 3.4 0 0 1-6.8 0z" fill="currentColor" /></>,
  angry: <><path d="M7 8.4l3 1.5M17 8.4l-3 1.5" />{dots(11.4)}<path d="M9.2 16q2.8-2 5.6 0" /></>,
  confused: <><path d="M13.8 7.6q1.6-1 3.2.2" />{dots()}<path d="M9 15.2q1.5-1.4 3 0t3 0" /></>,
  sleepy: <><path d="M7 10.8h3.2M13.8 10.8H17" /><path d="M10.4 15h3.2" /></>,
  surprised: <>{dots(9.8)}<ellipse cx="12" cy="15" rx="1.6" ry="2" /></>,
  yawn: <><path d="M7 10q1.6 1.4 3.2 0M13.8 10q1.6 1.4 3.2 0" /><ellipse cx="12" cy="15" rx="2.3" ry="2.7" fill="currentColor" /></>,
  float: <>{dots(8.6)}<path d="M9.4 11.8q2.6 2 5.2 0" /><path d="M7 16.6h10M9.4 19h5.2" /></>,
  ignore: <><path d="M6.4 10.8h2.8M12 10.8h2.8" /><path d="M8 15h3.6" /></>,
  nap: <><path d="M7 10.6q1.6 1.5 3.2 0M13.8 10.6q1.6 1.5 3.2 0" />{smile}</>,
  pet: <path d="M12 19.5S4.8 15.2 4.8 9.9A3.7 3.7 0 0 1 12 8.6a3.7 3.7 0 0 1 7.2 1.3c0 5.3-7.2 9.6-7.2 9.6z" />,
  play: <><circle cx="12" cy="12" r="8" /><path d="M4.4 10q7.6 4.4 15.2 0M12 4q-4 8 0 16" /></>,
  customize: <><path d="M12 4a8 8 0 1 0 0 16c1.6 0 1.8-1.1 1.2-2-.8-1.3 0-2.6 1.6-2.6H17a3 3 0 0 0 3-3C20 7.6 16.4 4 12 4z" /><circle cx="8.4" cy="11" r="1" fill="currentColor" /><circle cx="12" cy="8.2" r="1" fill="currentColor" /><circle cx="15.8" cy="10" r="1" fill="currentColor" /></>,
  personality: <path d="M5 7h7M16 7h3M5 12h2M11 12h8M5 17h8M17 17h2M14 5v4M9 10v4M15 15v4" />,
  mic: <><rect x="9" y="3.6" width="6" height="10.4" rx="3" /><path d="M5.8 11.4a6.2 6.2 0 0 0 12.4 0M12 17.6v2.8" /></>,
  sound: <path d="M5 10v4h3l4 3.4V6.6L8 10zM15 9.4q2 2.6 0 5.2M17.4 7.2q3.6 4.8 0 9.6" />,
  muted: <path d="M5 10v4h3l4 3.4V6.6L8 10zM15.4 9.8l4.4 4.4M19.8 9.8l-4.4 4.4" />,
};
const FACES = new Set(["idle", "happy", "angry", "confused", "sleepy", "surprised", "yawn", "ignore", "nap"]);

export default function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {FACES.has(name) && <circle cx="12" cy="12" r="9" />}
      {SHAPES[name]}
    </svg>
  );
}
