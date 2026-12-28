import { useEffect, useRef, useState } from "react";
import type { MascotStage } from "./engine";
import type { PoseName } from "./poses";
import idle from "./stills/idle.webp";
import gallop from "./stills/gallop.webp";
import win from "./stills/win.webp";
import sleep from "./stills/sleep.webp";
import lost from "./stills/lost.webp";
import laugh from "./stills/laugh.webp";

const STILLS: Record<PoseName, string> = { idle, gallop, win, sleep, lost, laugh };
const ALT: Record<PoseName, string> = {
  idle: "SLIP's racehorse grinning in his jockey cap and goggles", gallop: "SLIP's racehorse at full gallop", win: "SLIP's racehorse rearing up to celebrate",
  sleep: "SLIP's racehorse fast asleep", lost: "SLIP's racehorse looking lost", laugh: "SLIP's racehorse laughing",
};

type Props = {
  pose?: PoseName;
  className?: string;
  /** Tapping him makes him laugh. Turn off where he sits inside a link or button. */
  interactive?: boolean;
  /** Hide from screen readers when nearby text already says it. */
  decorative?: boolean;
};

/** The SLIP horse. Fills its parent; shows a still until 3D is ready, and for good if motion is reduced or WebGL is missing. */
export default function Mascot({ pose = "idle", className, interactive = true, decorative = false }: Props) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), stage = useRef<MascotStage | null>(null);
  const poseNow = useRef(pose), giggle = useRef<number>();
  const [live, setLive] = useState(false);
  poseNow.current = pose;

  useEffect(() => { window.clearTimeout(giggle.current); stage.current?.setPose(pose); }, [pose]);

  useEffect(() => {
    const el = box.current!, cv = canvas.current!, quiet = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!quiet || !("IntersectionObserver" in window)) return;
    let dead = false, seen = false, loading = false;
    const sync = () => {
      const run = seen && !document.hidden && !quiet.matches, s = stage.current;
      if (quiet.matches) setLive(false);
      if (s) { if (run) { s.start(); setLive(true); } else s.stop(); return; }
      if (!run || loading) return;
      loading = true;
      import("./load").then((m) => m.createStage(cv, { pose: poseNow.current })).then((made) => {
        if (dead) return made.dispose();
        stage.current = made; made.setPose(poseNow.current); size(); made.step(0.016); sync();
      }).catch(() => { /* the still stays up */ });
    };
    const size = () => { const r = el.getBoundingClientRect(); if (r.width && r.height) stage.current?.resize(el.clientWidth, el.clientHeight, Math.min(2, window.devicePixelRatio || 1)); };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); }), ro = new ResizeObserver(size);
    const look = (e: PointerEvent) => { const r = el.getBoundingClientRect(), k = (v: number) => Math.max(-1, Math.min(1, v)); stage.current?.look.set(k((e.clientX - r.left - r.width / 2) / 500), k(-(e.clientY - r.top - r.height / 2) / 500)); };
    io.observe(el); ro.observe(el);
    document.addEventListener("visibilitychange", sync); quiet.addEventListener("change", sync); window.addEventListener("pointermove", look, { passive: true });
    return () => {
      dead = true; io.disconnect(); ro.disconnect(); window.clearTimeout(giggle.current);
      document.removeEventListener("visibilitychange", sync); quiet.removeEventListener("change", sync); window.removeEventListener("pointermove", look);
      stage.current?.dispose(); stage.current = null;
    };
  }, []);

  const tickle = () => {
    if (!interactive || !stage.current) return;
    stage.current.setPose("laugh"); window.clearTimeout(giggle.current);
    giggle.current = window.setTimeout(() => stage.current?.setPose(poseNow.current), 1600);
  };

  return (
    <div ref={box} className={className} onClick={tickle} role={decorative ? undefined : "img"} aria-label={decorative ? undefined : ALT[pose]} aria-hidden={decorative || undefined}
      style={{ position: "relative", width: "100%", height: "100%" }}>
      <img src={STILLS[pose]} alt="" draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", visibility: live ? "hidden" : "visible" }} />
      <canvas ref={canvas} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", visibility: live ? "visible" : "hidden" }} />
    </div>
  );
}
