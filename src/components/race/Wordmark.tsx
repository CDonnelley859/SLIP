/** SLIP, dropped in a letter at a time. */
export const Wordmark = ({ text = "SLIP", size = 96, colour }: { text?: string; size?: number | string; colour?: string }) => (
  <h1 className="wordmark" aria-label={text} style={{ fontSize: size, "--wm": colour } as React.CSSProperties}>
    {[...text].map((ch, i) => (
      <span key={i} aria-hidden="true" style={{ "--i": i } as React.CSSProperties}>{ch}</span>
    ))}
  </h1>
);
