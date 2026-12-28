import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/firebase";
import { syncRunners } from "@/lib/racingApi";
import { seedVirtualTrack } from "@/lib/virtualTrack";
import {
  doc, getDoc, getDocs, collection, query, where, setDoc, writeBatch,
} from "firebase/firestore";
import { toast } from "sonner";
import { Clock, Empty, Loading, Stamp, timeLeft } from "@/components/race/Bits";
import { PageHead } from "@/components/race/PageHead";
import { motion } from "framer-motion";

type Horse = { id: string; number: number; name: string; jockey: string | null; trainer: string | null; owner: string | null; form: string | null; lbs: number | null; odds: string | null };

function formatWeight(lbs: number): string {
  const st = Math.floor(lbs / 14);
  const lb = lbs % 14;
  return `${st}-${lb}`;
}
type Race = { id: string; raceNumber: number; name: string | null; offTime: string; status: string; horses: Horse[] };

const Gallop = () => {
  const { id } = useParams();
  const { userId } = useAuth();
  const navigate = useNavigate();
  const [card, setCard] = useState<any>(null);
  const [megaSlipId, setMegaSlipId] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(true);
  const [races, setRaces] = useState<Race[]>([]);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  // Live clock so isLocked updates in real time as races start
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
      const scrumDoc = await getDoc(doc(db, "scrums", id));
      if (!scrumDoc.exists()) { setLoadError("Group not found."); return; }
      const scrum = scrumDoc.data();
      setMegaSlipId(scrum.megaSlipId ?? null);

      let [cardDoc, racesSnap] = await Promise.all([
        getDoc(doc(db, "cards", scrum.cardId)),
        getDocs(query(collection(db, "races"), where("cardId", "==", scrum.cardId))),
      ]);
      setCard(cardDoc.data());
      setShowDetails(scrum.showDetails ?? false);

      // Detect virtual cards by ID prefix — don't rely on the card doc existing yet
      const isVirtual = scrum.cardId?.startsWith("blotto-park-") || cardDoc.data()?.isVirtual;
      if (isVirtual && (!cardDoc.exists() || racesSnap.empty)) {
        try { await seedVirtualTrack(); } catch { }
        let [freshCard, freshRaces] = await Promise.all([
          getDoc(doc(db, "cards", scrum.cardId)),
          getDocs(query(collection(db, "races"), where("cardId", "==", scrum.cardId))),
        ]);
        cardDoc = freshCard;
        racesSnap = freshRaces;
        setCard(cardDoc.data());
      }

      async function loadRaces(): Promise<Race[]> {
        const horseSnaps = await Promise.all(
          racesSnap.docs.map(raceDoc =>
            getDocs(query(collection(db, "horses"), where("raceId", "==", raceDoc.id)))
          )
        );
        const raceList: Race[] = racesSnap.docs.map((raceDoc, i) => {
          const r = raceDoc.data();
          const horses: Horse[] = horseSnaps[i].docs.filter(h => !h.data().withdrawn).map(h => ({
            id: h.id,
            number: h.data().number,
            name: h.data().name,
            jockey: h.data().jockey ?? null,
            trainer: h.data().trainer ?? null,
            owner: h.data().owner ?? null,
            form: h.data().form ?? null,
            lbs: h.data().lbs ?? null,
            odds: h.data().odds ?? null,
          })).sort((a, b) => a.number - b.number);
          return {
            id: raceDoc.id,
            raceNumber: r.raceNumber,
            name: r.name ?? null,
            offTime: r.offTime,
            status: r.status ?? "upcoming",
            horses,
          };
        });
        const sorted = raceList.sort((a, b) => a.raceNumber - b.raceNumber);
        setRaces(sorted);
        return sorted;
      }

      // Skip live sync for the virtual test track
      if (!cardDoc.data()?.isVirtual) {
        try { await syncRunners(scrum.cardId); } catch { }
      }
      const loadedRaces = await loadRaces();

      const nowTs = Date.now();
      const firstOpen = loadedRaces.findIndex(r => new Date(r.offTime).getTime() > nowTs);
      if (firstOpen > 0) setCurrentIdx(firstOpen);

      const picksSnap = await getDocs(
        query(collection(db, "picks"), where("scrumId", "==", id), where("userId", "==", userId))
      );
      const map: Record<string, string> = {};
      picksSnap.docs.forEach(p => { map[p.data().raceId] = p.data().horseId; });

      // Auto-pick races that have started but not yet finished (status !== "settled").
      // A settled race is already done — assigning a random pick after the fact isn't fair.
      const nowTs2 = Date.now();
      const missedRaces = loadedRaces.filter(
        r => new Date(r.offTime).getTime() <= nowTs2
          && r.status !== "settled"
          && !map[r.id]
          && r.horses.length > 0
      );
      if (missedRaces.length > 0) {
        const autoBatch = writeBatch(db);
        missedRaces.forEach(r => {
          const horse = r.horses[Math.floor(Math.random() * r.horses.length)];
          map[r.id] = horse.id;
          autoBatch.set(doc(db, "picks", `${id}_${userId}_${r.id}`), {
            scrumId: id, raceId: r.id, horseId: horse.id, userId,
            points: null, horseName: horse.name, raceNumber: r.raceNumber,
            autoPicked: true,
          });
        });
        await autoBatch.commit();
        toast(`${missedRaces.length} race${missedRaces.length > 1 ? "s" : ""} auto-picked for you`, { icon: "🎲" });
      }

      setPicks(map);
      // Open on the first race that still needs a pick
      const firstToPick = loadedRaces.findIndex(r => new Date(r.offTime).getTime() > nowTs && !map[r.id]);
      if (firstToPick !== -1) setCurrentIdx(firstToPick);
      } catch (err: any) {
        setLoadError(err?.message ?? "Something went wrong loading the card.");
      }
    })();
  }, [id]);

  const slideDir = useRef<"forward" | "back">("forward");
  // A new race starts at its header, even if the last pick was far down the list
  useEffect(() => { window.scrollTo(0, 0); }, [currentIdx]);
  // A first pick moves on by itself once the stamp has landed. Moving by hand cancels it.
  const advance = useRef<number | null>(null);
  useEffect(() => () => { window.clearTimeout(advance.current ?? undefined); advance.current = null; }, [currentIdx]);
  function goNext() { slideDir.current = "forward"; setCurrentIdx(i => Math.min(races.length - 1, i + 1)); }
  function goTo(i: number) { slideDir.current = i > currentIdx ? "forward" : "back"; setCurrentIdx(i); }
  function goPrev() { slideDir.current = "back";    setCurrentIdx(i => Math.max(0, i - 1)); }

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const mainRef = useRef<HTMLElement>(null);

  // Attach a non-passive touchmove so we can preventDefault on horizontal swipes,
  // stopping the page from wobbling while the user swipes between races.
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    const onMove = (e: TouchEvent) => {
      if (touchStartX.current === null || touchStartY.current === null) return;
      const dx = Math.abs(e.touches[0].clientX - touchStartX.current);
      const dy = Math.abs(e.touches[0].clientY - touchStartY.current);
      if (dx > dy) e.preventDefault();
    };
    el.addEventListener("touchmove", onMove, { passive: false });
    return () => el.removeEventListener("touchmove", onMove);
  }, []);

  function onTouchStart(e: React.TouchEvent) {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  }
  function onTouchEnd(e: React.TouchEvent) {
    if (touchStartX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    touchStartY.current = null;
    if (Math.abs(dx) < 50) return;
    if (dx < 0) { slideDir.current = "forward"; setCurrentIdx(i => Math.min(races.length - 1, i + 1)); }
    else { slideDir.current = "back"; setCurrentIdx(i => Math.max(0, i - 1)); }
  }

  const currentRace = races[currentIdx];
  const isLastRace = currentIdx === races.length - 1;
  const raceIsLocked = (r: Race) => new Date(r.offTime).getTime() <= now;
  const pickableRaces = races.filter(r => !raceIsLocked(r));
  const allPicked = pickableRaces.length > 0 && pickableRaces.every(r => picks[r.id]);
  const currentPick = currentRace ? picks[currentRace.id] : undefined;
  const isLocked = currentRace ? raceIsLocked(currentRace) : false;

  function jumpToNextOpen() {
    // Find the next open race after currentIdx, wrapping to any open race if none after
    const after = races.findIndex((r, i) => i > currentIdx && !raceIsLocked(r));
    if (after !== -1) { setCurrentIdx(after); return; }
    const any = races.findIndex(r => !raceIsLocked(r));
    if (any !== -1) setCurrentIdx(any);
  }

  async function handlePick(raceId: string, horseId: string, horseName: string, raceNumber: number) {
    if (navigator.vibrate) navigator.vibrate(40);
    const previous = picks[raceId];
    if (!previous || advance.current !== null) {
      window.clearTimeout(advance.current ?? undefined);
      const needsPick = (r: Race) => r.id !== raceId && !raceIsLocked(r) && !picks[r.id];
      const later = races.findIndex((r, i) => i > currentIdx && needsPick(r));
      const next = later !== -1 ? later : races.findIndex(needsPick);
      advance.current = next === -1 ? null : window.setTimeout(() => goTo(next), 800);
    }
    setPicks(p => ({ ...p, [raceId]: horseId }));
    try {
      await setDoc(doc(db, "picks", `${id}_${userId}_${raceId}`), {
        scrumId: id, raceId, horseId, userId, points: null,
        horseName, raceNumber,
      });
    } catch {
      // Roll back the optimistic update so the UI never shows an unsaved pick
      setPicks(p => {
        const next = { ...p };
        if (previous) next[raceId] = previous; else delete next[raceId];
        return next;
      });
      toast.error(`Couldn't save your pick for race ${raceNumber}. Try again.`);
    }
  }

  async function handleSubmit() {
    if (!allPicked && pickableRaces.length > 0) {
      const firstMissing = races.findIndex(r => !raceIsLocked(r) && !picks[r.id]);
      toast.error(`Pick a horse in race ${races[firstMissing]?.raceNumber ?? ""} first`);
      if (firstMissing !== -1) { slideDir.current = "forward"; setCurrentIdx(firstMissing); }
      return;
    }
    setSubmitting(true);
    try {
      const batch = writeBatch(db);
      // Build a quick lookup so we can embed horseName + raceNumber in each pick
      const raceMap = Object.fromEntries(races.map(r => [r.id, r]));
      Object.entries(picks).forEach(([raceId, horseId]) => {
        const race = raceMap[raceId];
        // Locked races are already saved (and may be scored) — rewriting them
        // would reset points to null and lose the result.
        if (!race || raceIsLocked(race) || race.status === "settled") return;
        const horse = race?.horses.find(h => h.id === horseId);
        batch.set(doc(db, "picks", `${id}_${userId}_${raceId}`), {
          scrumId: id, raceId, horseId, userId, points: null,
          horseName: horse?.name ?? null,
          raceNumber: race?.raceNumber ?? null,
        });
      });
      await batch.commit();
      if (megaSlipId) {
        navigate(`/mega/${megaSlipId}/hub`);
      } else {
        navigate(`/scrum/${id}/slip`, { state: { printOnLoad: true } });
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (!currentRace) return loadError ? (
    <div className="turf page-centre">
      <Empty title="Couldn't load the card" pose="lost">{loadError}</Empty>
      <button className="btn-retro btn-paper" style={{ width: "auto" }} onClick={() => navigate(-1)}>Go back</button>
    </div>
  ) : <Loading label="Loading the card" />;

  const offTime = currentRace.offTime
    ? new Date(currentRace.offTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : "—";
  const left = currentRace.offTime ? timeLeft(currentRace.offTime, now) : null;

  return (
    <div className="turf" style={{ display: "flex", flexDirection: "column", touchAction: "pan-y", overflowX: "clip" }}>
      <PageHead
        title={card?.trackName ?? "—"}
        back={megaSlipId ? "Hub" : "Pen"}
        onBack={() => megaSlipId ? navigate(`/mega/${megaSlipId}/hub`) : navigate(`/scrum/${id}/lobby`)}
        right={<span className="meta" aria-label={`${Object.keys(picks).length} of ${races.length} picked`}>{Object.keys(picks).length}/{races.length}</span>}
      />

      <main ref={mainRef} className="page" style={{ flex: 1, paddingBottom: 28, gap: 16 }} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {/* ── RACE NUMBERS ── */}
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(races.length, 8)}, 1fr)`, gap: 6 }}>
          {races.map((r, i) => {
            const locked = raceIsLocked(r);
            const active = i === currentIdx;
            const picked = !!picks[r.id];
            return (
              <button
                key={r.id}
                onClick={() => goTo(i)}
                aria-label={`Race ${r.raceNumber}${locked ? " (locked)" : ""}${picked ? ", picked" : ""}`}
                aria-current={active ? "true" : undefined}
                className="display pressable"
                style={{
                  height: 46, fontSize: 19, border: "3px solid var(--ink)", position: "relative", padding: 0,
                  background: active ? "var(--cream)" : picked ? "var(--pink)" : "var(--green-deep)",
                  color: active || picked ? "var(--ink)" : "var(--cream)",
                  boxShadow: active ? "0 5px 0 var(--ink)" : "none", translate: active ? "0 -4px" : undefined,
                  textDecoration: locked ? "line-through" : "none",
                }}
              >
                {r.raceNumber}
                {picked && active && <span aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 6, background: "var(--pink)" }} />}
              </button>
            );
          })}
        </div>

        <div key={currentIdx} className={slideDir.current === "forward" ? "animate-slide-forward" : "animate-slide-back"} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* ── RACE CARD HEADER ── */}
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div className="display" style={{ fontSize: 68, lineHeight: 0.85, textShadow: "4px 4px 0 var(--ink)" }}>R{currentRace.raceNumber}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h1 className="display" style={{ fontSize: 19, lineHeight: 1.02, textWrap: "balance" }}>{currentRace.name ?? `Race ${currentRace.raceNumber}`}</h1>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
                <span className="meta">OFF {offTime}</span>
                {left ? <Clock value={left} size={15} /> : <span className="tag tag-hot">Locked</span>}
              </div>
            </div>
          </div>

          {isLocked && (
            <div className="board" style={{ padding: "12px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <span>They're off. Picking is closed for this race.</span>
              {pickableRaces.length > 0 && <button onClick={jumpToNextOpen} className="btn-retro btn-hot btn-small" style={{ flexShrink: 0 }}>Next open</button>}
            </div>
          )}

          {/* ── RUNNERS ── */}
          {currentRace.horses.length === 0 && !isLocked && Array.from({ length: 6 }, (_, i) => <div key={i} className="shimmer" style={{ height: 76 }} />)}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {currentRace.horses.map((h, i) => {
              const selected = currentPick === h.id;
              const details = showDetails ? [
                h.jockey && `J ${h.jockey}`, h.trainer && `T ${h.trainer}`, h.lbs && `WT ${formatWeight(h.lbs)}`,
              ].filter(Boolean) : [];
              return (
                <div key={h.id} className="drop-in" style={{ "--i": i } as React.CSSProperties}>
                  <motion.button
                    type="button"
                    disabled={isLocked}
                    aria-pressed={selected}
                    onClick={() => !isLocked && handlePick(currentRace.id, h.id, h.name, currentRace.raceNumber)}
                    whileTap={isLocked ? undefined : { scaleX: 1.02, scaleY: 0.92 }}
                    animate={{ x: selected ? 8 : 0 }}
                    transition={{ type: "spring", stiffness: 520, damping: 14 }}
                    style={{
                      width: "calc(100% - 8px)", minHeight: 76, display: "flex", alignItems: "center", gap: 12, padding: "9px 12px 9px 0", textAlign: "left",
                      border: "3px solid var(--ink)",
                      background: selected ? "var(--cream)" : "var(--green-deep)",
                      color: selected ? "var(--ink)" : "var(--cream)",
                      boxShadow: selected ? "6px 6px 0 var(--pink)" : "4px 4px 0 rgba(26,20,16,0.55)",
                      cursor: isLocked ? "not-allowed" : "pointer", opacity: isLocked && !selected ? 0.6 : 1,
                    }}
                  >
                    <span className="display" style={{ alignSelf: "stretch", display: "grid", placeItems: "center", width: 40, margin: "-9px 0", fontSize: 24, background: selected ? "var(--pink)" : "var(--cream)", color: "var(--ink)", borderRight: "3px solid var(--ink)" }}>{h.number}</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span className="display" style={{ display: "block", fontSize: 18, lineHeight: 1.05, overflowWrap: "anywhere" }}>{h.name}</span>
                      {details.length > 0 && (
                        <span className="meta" style={{ display: "flex", flexWrap: "wrap", columnGap: 10, marginTop: 4, fontSize: 11, lineHeight: 1.35 }}>
                          {details.map(d => <span key={d as string} style={{ whiteSpace: "nowrap" }}>{d}</span>)}
                        </span>
                      )}
                    </span>
                    <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6, flexShrink: 0 }}>
                      {selected && <Stamp kind="INKED" delay={60} />}
                      {showDetails && h.odds && <span className="meta" style={{ fontWeight: 700, fontSize: 14 }}>{h.odds}</span>}
                    </span>
                  </motion.button>
                </div>
              );
            })}
          </div>
        </div>
      </main>

      {/* ── FOOTER ── */}
      <div style={{ position: "sticky", bottom: 0, zIndex: 40, background: "var(--green-deep)", borderTop: "3px solid var(--ink)" }}>
        <div style={{ maxWidth: 480, margin: "0 auto", padding: "12px 20px calc(14px + env(safe-area-inset-bottom))", display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 74 }}>
          <button onClick={goPrev} disabled={currentIdx === 0} className="label link link-back" style={{ visibility: currentIdx === 0 ? "hidden" : undefined }}>← Prev</button>
          {isLastRace || allPicked ? (
            <button onClick={handleSubmit} disabled={submitting} className={`btn-retro btn-hot ${allPicked ? "nudge" : ""}`} style={{ width: "auto", padding: "11px 20px" }}>
              {submitting ? "Printing…" : "Print slip"}
            </button>
          ) : (
            <button key={currentPick ? "go" : "wait"} onClick={goNext} className={`btn-retro ${currentPick ? "btn-hot nudge" : "btn-paper"}`} style={{ width: "auto", padding: "11px 20px" }}>Next race</button>
          )}
        </div>
      </div>
    </div>
  );
};

export default Gallop;
