import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { MascotSlot } from "@/components/race/MascotSlot";

// Shown on invite-link pages when the visitor has no display name yet.
export const HandlePrompt = ({ title = "What do they call you?" }: { title?: string }) => {
  const { setHandle } = useAuth();
  const [value, setValue] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (value.trim()) setHandle(value.trim());
  };

  return (
    <div className="turf page-centre">
      <MascotSlot pose="idle" size={170} />
      <form onSubmit={submit} className="board drop-in" style={{ width: "100%", maxWidth: 360, padding: 20, display: "flex", flexDirection: "column", gap: 18 }}>
        <h1 className="display" style={{ fontSize: 24, lineHeight: 1.05 }}>{title}</h1>
        <input autoFocus aria-label="Your name" value={value} onChange={e => setValue(e.target.value)} placeholder="Your name" maxLength={30} className="field" />
        <button type="submit" disabled={!value.trim()} className="btn-retro btn-hot">Join group</button>
      </form>
    </div>
  );
};
