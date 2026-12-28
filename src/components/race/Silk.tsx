import { useId } from "react";

const INK = "#1a1410";
const PAIRS: [string, string][] = [
  ["#ec5a8c", "#f5e8df"], ["#1fb880", "#1a1410"], ["#f5e8df", "#1fb880"], ["#1a1410", "#ec5a8c"],
  ["#fbd5e2", "#b8265a"], ["#1f4d3a", "#f5e8df"], ["#ec5a8c", "#1f4d3a"], ["#f5e8df", "#1a1410"],
  ["#1fb880", "#ec5a8c"], ["#b8265a", "#fbd5e2"],
];

const pattern = (kind: number, b: string) => {
  switch (kind % 8) {
    case 0: return <><rect x="12" y="16" width="24" height="6" fill={b} /><rect x="12" y="28" width="24" height="6" fill={b} /></>;
    case 1: return <path d="M12 10h12v32H12z" fill={b} />;
    case 2: return <path d="M24 12l8 14-8 14-8-14z" fill={b} />;
    case 3: return <><path d="M15 8h5v36h-5zM28 8h5v36h-5z" fill={b} /></>;
    case 4: return <path d="M12 8l24 24v10L12 18z" fill={b} />;
    case 5: return <>{[[18, 18], [30, 18], [24, 25], [18, 32], [30, 32]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="3.2" fill={b} />)}</>;
    case 6: return <path d="M12 12h12v14H12zM24 26h12v16H24z" fill={b} />;
    default: return <path d="M12 16l12 9 12-9v8l-12 9-12-9z" fill={b} />;
  }
};

/** Jockey silks. The same seed always gives the same shirt. */
export const Silk = ({ seed, size = 44 }: { seed: number | string; size?: number }) => {
  const clip = useId();
  const n = typeof seed === "number" ? seed : [...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const [a, b] = PAIRS[n % PAIRS.length];
  return (
    <svg width={size} height={size} viewBox="0 1 48 48" aria-hidden="true" style={{ display: "block", flexShrink: 0 }}>
      <clipPath id={clip}><path d="M16 8q8 5 16 0l4 3v31H12V11z" /></clipPath>
      <path d="M16 8q8 5 16 0l12 9q1 7-2 13l-6-1v13H12V29l-6 1q-3-6-2-13z" fill="none" stroke="#f5e8df" strokeWidth="6" strokeLinejoin="round" />
      <path d="M14 9L4 17q-1 7 2 13l7-2zM34 9l10 8q1 7-2 13l-7-2z" fill={b === INK && a === INK ? "#f5e8df" : b} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <g clipPath={`url(#${clip})`}><rect width="48" height="48" fill={a} />{pattern(n, b)}</g>
      <path d="M16 8q8 5 16 0l4 3v31H12V11z" fill="none" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
    </svg>
  );
};
