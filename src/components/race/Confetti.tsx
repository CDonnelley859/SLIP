import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";

const COLOURS = ["#ec5a8c", "#f5e8df", "#1fb880", "#fbd5e2"];

/** One burst of torn-up betting slips. */
export const Confetti = () => {
  const still = useReducedMotion();
  const [bits] = useState(() => Array.from({ length: 34 }, (_, i) => {
    const a = -Math.PI * (0.12 + 0.76 * Math.random());
    const d = 160 + Math.random() * 260;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: (Math.random() - 0.5) * 900, w: 8 + Math.random() * 12, c: COLOURS[i % 4], t: 1.7 + Math.random() };
  }));
  if (still) return null;
  return (
    <div aria-hidden="true" style={{ position: "fixed", inset: 0, overflow: "hidden", pointerEvents: "none", zIndex: 80 }}>
      {bits.map((b, i) => (
        <motion.span
          key={i}
          style={{ position: "absolute", left: "50%", top: "46%", width: b.w, height: b.w * 0.62, background: b.c, border: "2px solid #1a1410" }}
          initial={{ x: 0, y: 0, scale: 0 }}
          animate={{ x: b.x, y: [0, b.y, 620], rotate: b.r, scale: 1 }}
          transition={{ duration: b.t, times: [0, 0.34, 1], ease: ["easeOut", "easeIn"], x: { duration: b.t, ease: "easeOut" }, scale: { duration: 0.15 } }}
        />
      ))}
    </div>
  );
};
