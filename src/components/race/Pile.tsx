import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { animate, motionValue, useAnimate, useReducedMotion } from "framer-motion";

const TILT = [1.6, -2.1, 2.4, -1.4];

export type PileHandle = {
  /** Go to a slip. */
  show: (index: number, smooth?: boolean) => void;
  /** The pile jumps, as when a slip lands on it. */
  jolt: () => void;
  /** Straighten up the slip that is now on top, after the one above it has gone. */
  settle: () => void;
};

/**
 * Slips in a pile. It is an ordinary swipeable row, but the slips still to come
 * are held underneath the top one, so swiping lifts the top slip off the rest.
 */
export const Pile = forwardRef<PileHandle, { slips: { key: string; node: ReactNode }[]; onTop: (index: number) => void }>(({ slips, onTop }, ref) => {
  const box = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const fan = useRef(motionValue(1)).current;      // how far the pile spreads
  const lag = useRef(motionValue(0)).current;      // 1 = the top slip still lies as it did underneath
  const top = useRef(-1);

  const place = useCallback(() => {
    const el = box.current;
    if (!el || !el.clientWidth) return;
    const width = el.clientWidth;
    const at = el.scrollLeft / width;
    const now = Math.max(0, Math.min(slips.length - 1, Math.round(at)));
    const inners = [...el.children].map(s => s.firstElementChild as HTMLElement);
    // Height of the slip on top, easing from one to the next during a swipe
    const from = Math.max(0, Math.floor(at + 0.001));
    const height = inners[from]?.offsetHeight ?? 0;
    const cover = height + ((inners[from + 1]?.offsetHeight ?? height) - height) * Math.max(0, at - from);
    inners.forEach((slip, i) => {
      const away = i - at;
      if (away <= -0.001) {
        slip.style.transform = `translateY(${-away * 8}px) rotate(${away * 6}deg)`;
        slip.style.clipPath = "";
      } else {
        const under = Math.min(away + lag.get(), 2);
        const e = Math.min(under, 1);
        slip.style.transform = `translate(${-away * width}px, ${under * 7 * fan.get()}px) rotate(${TILT[i % TILT.length] * e * fan.get()}deg) scale(${1 - 0.02 * under})`;
        // A longer slip underneath only shows its edges, not its last few races
        const extra = (slip.offsetHeight - cover) * e;
        slip.style.clipPath = extra > 0 ? `inset(-30px -30px ${extra + 18 * e}px -30px)` : "";
      }
      slip.style.visibility = Math.abs(away) > 2.4 ? "hidden" : "";
      slip.toggleAttribute("inert", i !== now);
    });
    if (now !== top.current) { top.current = now; onTop(now); }
  }, [slips.length, onTop, fan, lag]);

  useLayoutEffect(place);
  useEffect(() => {
    const stops = [fan.on("change", place), lag.on("change", place)];
    const sizes = new ResizeObserver(place);
    if (box.current) { sizes.observe(box.current); [...box.current.children].forEach(s => sizes.observe(s.firstElementChild!)); }
    return () => { stops.forEach(f => f()); sizes.disconnect(); };
  }, [place, fan, lag]);

  useImperativeHandle(ref, () => ({
    show: (i, smooth = true) => box.current?.scrollTo({ left: i * box.current.clientWidth, behavior: smooth && !still ? "smooth" : "instant" as ScrollBehavior }),
    jolt: () => { if (!still) animate(fan, [0.2, 2.4, 1], { duration: 0.55, times: [0, 0.35, 1], ease: ["easeOut", "easeInOut"] }); },
    settle: () => { if (!still) animate(lag, [1, 0], { type: "spring", stiffness: 320, damping: 24 }); },
  }), [still, fan, lag]);

  return (
    <div ref={box} className="pile" onScroll={place}>
      {slips.map((s, i) => (
        <div key={s.key} className="pile-slide" style={{ zIndex: slips.length - i }}>
          <div className="pile-slip">{s.node}</div>
        </div>
      ))}
    </div>
  );
});
Pile.displayName = "Pile";

/** Paper with something on the back. It turns right over when `back` changes. */
export const TurnOver = ({ back, children }: { back: boolean; children: (back: boolean) => ReactNode }) => {
  const [side, setSide] = useState(back);
  const [ref, run] = useAnimate<HTMLDivElement>();
  const still = useReducedMotion();
  useEffect(() => {
    if (back === side) return;
    if (still) { setSide(back); return; }
    let live = true;
    (async () => {
      const way = back ? 1 : -1;
      await run(ref.current, { rotateY: 90 * way, scale: 1.04 }, { duration: 0.17, ease: "easeIn" });
      if (!live) return;
      flushSync(() => setSide(back));
      run(ref.current, { rotateY: [-90 * way, 0], scale: 1 }, { type: "spring", stiffness: 210, damping: 19 });
    })();
    return () => { live = false; };
  }, [back]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div style={{ perspective: 1200 }}><div ref={ref}>{children(side)}</div></div>;
};
