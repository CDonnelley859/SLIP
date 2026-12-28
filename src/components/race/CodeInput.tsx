/** Join code shown on flap tiles, with one real text field on top so paste and autofill work. */
export const CodeInput = ({ value, onChange, length }: { value: string; onChange: (v: string) => void; length: 4 | 6 }) => (
  <div className="code" style={{ gridTemplateColumns: `repeat(${length}, 1fr)` }}>
    <input
      aria-label="Join code"
      value={value}
      onChange={e => onChange(e.target.value.replace(/\s/g, "").toUpperCase().slice(0, length))}
      autoComplete="off" autoCapitalize="characters" spellCheck={false}
    />
    {Array.from({ length }, (_, i) => (
      <span key={i} aria-hidden="true" className="code-tile display" data-on={!!value[i]} data-extra={i > 3 && !value[i]} data-next={i === Math.min(value.length, length - 1)}>
        <span key={value[i]}>{value[i] ?? ""}</span>
      </span>
    ))}
  </div>
);
