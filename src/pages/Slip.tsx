import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useLocation } from "react-router-dom";
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/firebase";
import { syncResults } from "@/lib/racingApi";
import { settleVirtualRaces } from "@/lib/virtualTrack";
import { registerPush, unregisterPush, isPushRegistered } from "@/lib/notifications";
import {
  doc, getDoc, getDocs, collection, query, where, onSnapshot, updateDoc,
} from "firebase/firestore";
import { toast } from "sonner";
import { Confetti } from "@/components/race/Confetti";
import { CountUp, Empty, TicketSkeleton, fitType } from "@/components/race/Bits";
import { recall } from "@/hooks/useKept";
import { PageHead } from "@/components/race/PageHead";
import { PickLines } from "@/components/race/PickLines";

type LineStatus = "WIN" | "PLACE" | "SHOW" | "OUT" | "RUNNING" | "PENDING";
type Line = {
  raceNumber: number; horseName: string; horseNumber: number;
  offTime: string | null;
  status: LineStatus; points: number;
  podium: {
    first: { number: number; name: string } | null;
    second: { number: number; name: string } | null;
    third: { number: number; name: string } | null;
  };
};

function getStatus(raceStatus: string, horseId: string, winners: any): LineStatus {
  if (raceStatus === "upcoming") return "PENDING";
  if (raceStatus === "live") return "RUNNING";
  if (!winners) return "OUT";
  if (winners.first === horseId) return "WIN";
  if (winners.second === horseId) return "PLACE";
  if (winners.third === horseId) return "SHOW";
  return "OUT";
}

function pointsFor(status: LineStatus): number {
  if (status === "WIN") return 5;
  if (status === "PLACE") return 3;
  if (status === "SHOW") return 1;
  return 0;
}

// ── Main component ──

const Slip = () => {
  const { id } = useParams();
  const { userId } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const printOnLoad = !!(location.state as any)?.printOnLoad && !(typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const [scrum, setScrum] = useState<any>(null);
  const [card, setCard] = useState<any>(null);
  const [players, setPlayers] = useState<{ userId: string; handle: string }[]>([]);
  const [playerIdx, setPlayerIdx] = useState(0);
  const [lines, setLines] = useState<Line[]>([]);
  const [rank, setRank] = useState<{ position: number; total: number } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [notifEnabled, setNotifEnabled] = useState(false);
  const [notifLoading, setNotifLoading] = useState(false);
  const [slideDir, setSlideDir] = useState<"forward" | "back">("forward");
  const [slideKey, setSlideKey] = useState(0);
  const [ready, setReady] = useState(false);
  const [sending, setSending] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [printing, setPrinting] = useState(printOnLoad); // blank until animation if coming from Gallop

  const paper = useRef<HTMLDivElement>(null);
  const printer = useRef<HTMLDivElement>(null);
  const [feeding, setFeeding] = useState(false);
  const calm = useReducedMotion();
  const paperY = useMotionValue(0);
  const paperTilt = useMotionValue(0);
  const paperScale = useMotionValue(1);

  // Printing: the paper comes up out of the printer a line at a time, then gets torn off
  useLayoutEffect(() => {
    if (!ready || !printing || !paper.current || !printer.current) return;
    if (calm) { setPrinting(false); return; }
    const top = paper.current.getBoundingClientRect().top;
    const travel = printer.current.getBoundingClientRect().top - top + 11;
    const bottomOf = (el: Element) => el.getBoundingClientRect().bottom - top;
    const stops = [...paper.current.querySelectorAll(".ticket-top, [data-line]")].map(bottomOf).filter(b => b < travel - 20);
    paperY.set(travel);

    let live = true;
    (async () => {
      await new Promise(done => setTimeout(done, 380)); // the footer is still turning into the printer
      if (!live) return;
      setFeeding(true);
      for (const [i, out] of [...stops, travel].entries()) {
        await animate(paperY, travel - out, { duration: i === 0 ? 0.5 : 0.17, ease: i === 0 ? [0.3, 0, 0.3, 1] : [0.4, 0, 0.2, 1] });
        await new Promise(done => setTimeout(done, 70));
        if (!live) return;
      }
      setFeeding(false);
      navigator.vibrate?.([12, 40, 20]);
      animate(paperTilt, [0, -1.6, 0], { duration: 0.5, times: [0, 0.3, 1], ease: ["easeOut", [0.3, 1.6, 0.5, 1]] });
      animate(paperY, [0, -16, 0], { duration: 0.5, times: [0, 0.3, 1], ease: ["easeOut", [0.3, 1.6, 0.5, 1]] });
      setPrinting(false);
    })();
    return () => { live = false; };
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const touchStartX = useRef<number | null>(null);
  // Always-current ref so onSnapshot/interval don't capture a stale viewUserId
  const viewUserIdRef = useRef<string>("");
  // Generation counter — incremented before each buildLines call so out-of-order
  // responses from rapid player swipes are silently discarded
  const buildGenRef = useRef(0);

  const currentPlayer = players[playerIdx];
  const viewUserId = currentPlayer?.userId ?? userId;
  const isOwnSlip = viewUserId === userId;

  // Keep the ref in sync with the derived value
  useEffect(() => { viewUserIdRef.current = viewUserId ?? ""; }, [viewUserId]);



  async function buildLines(forUserId: string) {
    if (!id) return;
    const gen = ++buildGenRef.current;
    const [picksSnap, allPicksSnap] = await Promise.all([
      getDocs(query(collection(db, "picks"), where("scrumId", "==", id), where("userId", "==", forUserId))),
      getDocs(query(collection(db, "picks"), where("scrumId", "==", id))),
    ]);

    const pickData = picksSnap.docs.map(p => p.data());
    const [raceDocs, horseDocs] = await Promise.all([
      Promise.all(pickData.map(p => getDoc(doc(db, "races", p.raceId)))),
      Promise.all(pickData.map(p => getDoc(doc(db, "horses", p.horseId)))),
    ]);

    const winnerIdSet = new Set<string>();
    raceDocs.forEach(rd => {
      const w = rd.data()?.winners;
      if (w?.first) winnerIdSet.add(w.first);
      if (w?.second) winnerIdSet.add(w.second);
      if (w?.third) winnerIdSet.add(w.third);
    });
    const winnerIdArr = [...winnerIdSet];
    const winnerDocs = await Promise.all(winnerIdArr.map(wid => getDoc(doc(db, "horses", wid))));
    const winnerMap: Record<string, { number: number; name: string }> = {};
    winnerDocs.forEach((d, i) => {
      if (d.exists()) winnerMap[winnerIdArr[i]] = { number: d.data().number, name: d.data().name };
    });

    const built: Line[] = pickData.map((pick, i) => {
      const raceExists = raceDocs[i].exists();
      const horseExists = horseDocs[i].exists();
      const race = raceDocs[i].data();
      const horse = horseDocs[i].data();
      const winners = race?.winners;

      let status: LineStatus;
      if (!raceExists) {
        // Race doc deleted (yesterday's virtual race wiped by daily reset).
        // Reconstruct status from the points written to the pick at settle time.
        if (pick.settled) {
          const pts = pick.points ?? 0;
          if (pts === 5) status = "WIN";
          else if (pts === 3) status = "PLACE";
          else if (pts === 1) status = "SHOW";
          else status = "OUT";
        } else {
          status = "PENDING";
        }
      } else {
        status = getStatus(race?.status ?? "upcoming", pick.horseId, winners);
      }

      // Fallbacks from data stored on the pick itself at pick time
      const raceNumFallback = pick.raceNumber
        ?? parseInt(pick.raceId?.match(/-r(\d+)$/)?.[1] ?? "0", 10);

      return {
        raceNumber: race?.raceNumber ?? raceNumFallback,
        horseName: horse?.name ?? pick.horseName ?? "—",
        horseNumber: horseExists ? (horse?.number ?? 0) : 0,
        offTime: race?.offTime ?? null,
        status,
        points: pointsFor(status),
        podium: {
          first: winners?.first ? (winnerMap[winners.first] ?? null) : null,
          second: winners?.second ? (winnerMap[winners.second] ?? null) : null,
          third: winners?.third ? (winnerMap[winners.third] ?? null) : null,
        },
      };
    });

    const sorted = built.sort((a, b) => a.raceNumber - b.raceNumber);
    // Discard if a newer call completed first (rapid player swipes)
    if (gen !== buildGenRef.current) return;
    setLines(sorted);
    setReady(true);

    const myTotal = sorted.reduce((sum, l) => sum + l.points, 0);
    const myWins = sorted.filter(l => l.status === "WIN").length;
    const myPlaces = sorted.filter(l => l.status === "PLACE").length;
    const myShows = sorted.filter(l => l.status === "SHOW").length;

    const statsByUser: Record<string, { points: number; wins: number; places: number; shows: number }> = {};
    allPicksSnap.docs.forEach(p => {
      const uid = p.data().userId;
      const pts = p.data().points ?? 0;
      if (!statsByUser[uid]) statsByUser[uid] = { points: 0, wins: 0, places: 0, shows: 0 };
      statsByUser[uid].points += pts;
      if (pts === 5) statsByUser[uid].wins++;
      else if (pts === 3) statsByUser[uid].places++;
      else if (pts === 1) statsByUser[uid].shows++;
    });
    const allStats = Object.values(statsByUser).sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.places !== a.places) return b.places - a.places;
      return b.shows - a.shows;
    });
    const position = allStats.findIndex(
      s => s.points === myTotal && s.wins === myWins && s.places === myPlaces && s.shows === myShows
    ) + 1;
    if (position > 0 && allStats.length > 1) {
      setRank({ position, total: allStats.length });
    } else {
      setRank(null);
    }
  }

  useEffect(() => {
    isPushRegistered().then(setNotifEnabled).catch(() => {});
  }, []);

  useEffect(() => {
    if (!id) return;
    (async () => {
      const scrumDoc = await getDoc(doc(db, "scrums", id));
      if (!scrumDoc.exists()) { setNotFound(true); setPrinting(false); return; }
      const scrumData = scrumDoc.data();
      setScrum(scrumData);
      const cardDoc = await getDoc(doc(db, "cards", scrumData.cardId));
      setCard(cardDoc.data());

      const membersSnap = await getDocs(
        query(collection(db, "scrumMembers"), where("scrumId", "==", id))
      );
      const allMembers = membersSnap.docs.map(d => ({
        userId: d.data().userId,
        handle: d.data().handle ?? "Anonymous",
      }));
      const sorted = [
        ...allMembers.filter(m => m.userId === userId),
        ...allMembers.filter(m => m.userId !== userId),
      ];
      setPlayers(sorted);

      if (!cardDoc.data()?.isVirtual) {
        try { await syncResults(scrumData.cardId); } catch { }
      }
      await buildLines(sorted[0]?.userId ?? userId ?? "");
    })();

    const unsub = onSnapshot(
      query(collection(db, "picks"), where("scrumId", "==", id)),
      () => { const uid = viewUserIdRef.current; if (uid) buildLines(uid); }
    );
    const interval = setInterval(() => {
      const uid = viewUserIdRef.current; if (uid) buildLines(uid);
    }, 30000);
    return () => { unsub(); clearInterval(interval); };
  }, [id]);

  useEffect(() => {
    if (viewUserId) buildLines(viewUserId);
  }, [playerIdx]);


  function goToPlayer(dir: "forward" | "back") {
    setSlideDir(dir);
    setSlideKey(k => k + 1);
    setPlayerIdx(i =>
      dir === "forward" ? Math.min(players.length - 1, i + 1) : Math.max(0, i - 1)
    );
  }

  function onTouchStart(e: React.TouchEvent) { touchStartX.current = e.touches[0].clientX; }
  function onTouchEnd(e: React.TouchEvent) {
    if (touchStartX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) < 50) return;
    if (dx < 0 && playerIdx < players.length - 1) goToPlayer("forward");
    if (dx > 0 && playerIdx > 0) goToPlayer("back");
  }

  const myTotal = lines.reduce((sum, l) => sum + l.points, 0);
  const myRank = rank?.position ?? null;
  const playerCount = rank?.total ?? 0;
  const isFullyPending = lines.length > 0 && lines.every(l => l.status === "PENDING");

  const dateLabel = card?.raceDate
    ? new Date(card.raceDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase()
    : "";
  const postTimeLabel = card?.postTime
    ? new Date(card.postTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : "";

  async function handleNotifToggle() {
    if (!userId) return;
    setNotifLoading(true);
    try {
      if (notifEnabled) {
        await unregisterPush(userId);
        setNotifEnabled(false);
        toast.success("Notifications off");
      } else {
        const ok = await registerPush(userId);
        if (ok) {
          setNotifEnabled(true);
          toast.success("Notifications on");
        } else {
          toast.error("Couldn't enable notifications — check your browser settings");
        }
      }
    } catch {
      toast.error("Something went wrong");
    } finally {
      setNotifLoading(false);
    }
  }

  function handleShareSlip() {
    const playerLabel = isOwnSlip ? "MY SLIP" : `${currentPlayer?.handle ?? "—"}'S SLIP`;
    const venue = card?.trackName ?? "—";
    const group = scrum?.name ? ` · ${scrum.name}` : "";
    const dateStr = card?.raceDate
      ? new Date(card.raceDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase()
      : "";

    const resultIcon = (s: LineStatus) => {
      if (s === "WIN") return "🥇";
      if (s === "PLACE") return "🥈";
      if (s === "SHOW") return "🥉";
      if (s === "RUNNING") return "▶";
      if (s === "PENDING") return "⏳";
      return "❌";
    };

    const pickLines = lines.map(l =>
      `R${String(l.raceNumber).padStart(2, "0")} ${l.horseName} ${resultIcon(l.status)} ${l.status}`
    ).join("\n");

    const totalLine = isFullyPending ? "" : `\nTOTAL: ${myTotal} PTS${myRank ? `  |  RANK: #${myRank} OF ${playerCount}` : ""}`;

    const url = `${window.location.origin}/scrum/${id}/slip`;

    const text = `${playerLabel} — ${venue}${group}${dateStr ? "\n" + dateStr : ""}\n\n${pickLines}${totalLine}`;

    if (navigator.share) {
      navigator.share({ title: "SLIP", text, url }).catch(() => {});
    } else {
      navigator.clipboard.writeText(`${text}\n\n${url}`).then(() => toast.success("Slip copied!"));
    }
  }

  // Spindle send — computed from lines and scrum state
  const allSettled = lines.length > 0 && lines.every(l => l.status !== "PENDING" && l.status !== "RUNNING");
  const alreadySent = scrum?.spindleSent?.[userId ?? ""] === true;
  const readyToSend = isOwnSlip && allSettled && !alreadySent;

  // Throw confetti for a win that lands while you watch, or once on a freshly finished slip
  const wins = lines.filter(l => l.status === "WIN").length;
  const seenWins = useRef<number | null>(null);
  const [burst, setBurst] = useState(0);
  useEffect(() => {
    if (!ready || !isOwnSlip || lines.length === 0) return;
    const before = seenWins.current;
    seenWins.current = wins;
    if (before === null ? readyToSend && wins > 0 : wins > before) setBurst(b => b + 1);
  }, [ready, isOwnSlip, lines.length, wins, readyToSend]);

  // Lift the slip off the page. The move to the Spindle then drops it on the pile.
  async function handleSendToSpindle() {
    if (!id || !userId || sending) return;
    setSending(true);
    const lift = { type: "spring", stiffness: 380, damping: 22 } as const;
    animate(paperY, -10, lift);
    animate(paperTilt, -2.2, lift);
    const lifted = animate(paperScale, 1.04, lift);
    try {
      await Promise.all([updateDoc(doc(db, "scrums", id), { [`spindleSent.${userId}`]: true }), lifted]);
    } catch {
      toast.error("Couldn't send your slip. Try again.");
      [paperY, paperTilt].forEach(v => animate(v, 0, lift));
      animate(paperScale, 1, lift);
      setSending(false);
      return;
    }
    navigate("/spindle", {
      state: {
        newScrumId: id,
        // Printed on the pile at once, until the Spindle has loaded its own copy
        slip: {
          scrumId: id, scrumName: scrum?.name ?? "", trackName: card?.trackName ?? "", date: card?.raceDate ?? "",
          totalPoints: myTotal, rank: myRank, totalMembers: playerCount, lines, leaderboard: [],
        },
      },
    });
  }

  async function handleRefresh() {
    if (!scrum?.cardId) return;
    setRefreshing(true);
    try {
      if (card?.isVirtual) {
        await settleVirtualRaces();
      } else {
        await syncResults(scrum.cardId);
      }
      await buildLines(viewUserId ?? userId ?? "");
      toast.success("Results updated");
    } catch {
      await buildLines(viewUserId ?? userId ?? "");
    } finally {
      setRefreshing(false);
    }
  }

  if (notFound) return (
    <div className="turf page-centre">
      <Empty title="Slip not found">The group may have been closed.</Empty>
      <Link to="/" className="btn-retro btn-paper" style={{ width: "auto" }}>Back to paddock</Link>
    </div>
  );

  const backTo = scrum?.megaSlipId ? `/mega/${scrum.megaSlipId}/hub` : `/scrum/${id}/lobby`;
  const backLabel = scrum?.megaSlipId ? "Hub" : "Pen";
  const verdict = !isOwnSlip || !allSettled || !myRank ? null
    : myRank === 1 ? "First past the post"
    : myRank <= 3 ? "In the frame"
    : "Also ran";

  const printerBar = (
    <motion.div key="printer" className="printer foot" data-feeding={feeding} role="status" exit={{ y: "110%" }} transition={{ duration: 0.28, ease: "easeIn" }}>
      <div ref={printer} className="printer-slot" />
      <div className="printer-in display"><span>Printing…</span></div>
    </motion.div>
  );

  if (!ready) return (
    <div className="turf">
      <PageHead title="The Slip" back={backLabel} to={backTo} />
      {printing ? printerBar : (
        <main className="page" style={{ paddingTop: 54 }}><TicketSkeleton id={id} title={recall(id).track} meta={recall(id).name} max={46} rows={4} /></main>
      )}
    </div>
  );

  return (
    <div className="turf" style={{ touchAction: "pan-y", overflowX: "clip" }}>
      <PageHead title="The Slip" back={backLabel} to={backTo} />
      {burst > 0 && <Confetti key={burst} />}

      <main className="page" style={{ paddingTop: 0, paddingBottom: readyToSend ? 170 : 72, gap: 16 }}>
        {/* ── WHOSE SLIP ── */}
        <div className="whose-row" style={{ minHeight: players.length > 1 ? 54 : 6, opacity: printing ? 0 : 1 }}>
          {players.length > 1 && players.map((p, i) => (
            <button
              key={p.userId}
              onClick={() => {
                setSlideDir(i > playerIdx ? "forward" : "back");
                setSlideKey(k => k + 1);
                setPlayerIdx(i);
              }}
              aria-label={`${p.handle}'s slip`}
              aria-current={i === playerIdx ? "true" : undefined}
              className="display pressable whose"
            >
              {p.handle}
            </button>
          ))}
        </div>

        <div>
          <AnimatePresence mode="wait" custom={slideDir}>
            <motion.div
              key={slideKey}
              custom={slideDir}
              variants={{
                enter: (dir: string) => ({ x: dir === "forward" ? 70 : -70, rotate: dir === "forward" ? 3 : -3, opacity: 0 }),
                center: { x: 0, rotate: 0, opacity: 1, transition: { type: "spring", stiffness: 340, damping: 22 } },
                exit: (dir: string) => ({ x: dir === "forward" ? -70 : 70, rotate: dir === "forward" ? -3 : 3, opacity: 0, transition: { duration: 0.12 } }),
              }}
              initial={slideKey === 0 ? false : "enter"}
              animate="center"
              exit="exit"
              onTouchStart={onTouchStart}
              onTouchEnd={onTouchEnd}
            >
              <motion.div ref={paper} style={{ y: paperY, rotate: paperTilt, scale: paperScale }}>
                  <div className="ticket" data-ticket={id}>
                    <div className="ticket-part ticket-top" style={{ padding: "22px 18px 20px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }} className="meta">
                        <span style={{ fontWeight: 700 }}>{isOwnSlip ? "YOUR SLIP" : `${currentPlayer?.handle ?? "—"}'S SLIP`}</span>
                        <span>{dateLabel}</span>
                      </div>
                      <h1 className="display" style={{ fontSize: fitType(card?.trackName ?? "—", 46, 300), lineHeight: 0.92, margin: "14px 0 8px", textWrap: "balance" }}>{card?.trackName ?? "—"}</h1>
                      <p className="meta">{[scrum?.name, postTimeLabel && `FIRST RACE ${postTimeLabel}`].filter(Boolean).join(" · ")}</p>

                      {verdict && (
                        <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "18px -18px 0", padding: "12px 18px", background: myRank === 1 ? "var(--pink)" : "var(--ink)", color: myRank === 1 ? "var(--ink)" : "var(--cream)" }}>
                          <span className="display" style={{ fontSize: 24, lineHeight: 1 }}>{verdict}</span>
                        </div>
                      )}

                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: 20 }}>
                        <div>
                          <div className="meta">TOTAL</div>
                          <div className="display" style={{ fontSize: "clamp(44px, 14.8vw, 58px)", whiteSpace: "nowrap", lineHeight: 0.9 }}>
                            <CountUp value={myTotal} delay={0.3} still={location.state?.printOnLoad} /><span style={{ fontSize: 14, marginLeft: 6 }}>PTS</span>
                          </div>
                        </div>
                        {myRank && !isFullyPending && (
                          <div style={{ textAlign: "right" }}>
                            <div className="meta">RANK</div>
                            <div className="display" style={{ fontSize: "clamp(44px, 14.8vw, 58px)", whiteSpace: "nowrap", lineHeight: 0.9, color: "var(--pink-ink)" }}>
                              #{myRank}<span style={{ fontSize: 14, marginLeft: 6, color: "var(--ink)" }}>OF {playerCount}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="ticket-part ticket-bottom" style={{ padding: "16px 18px 24px" }}>
                      {lines.length === 0
                        ? <p style={{ textAlign: "center", padding: "20px 0" }}>No picks on this slip yet.</p>
                        : <PickLines lines={lines} hold={printing} />}
                    </div>
                  </div>
              </motion.div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* ── ACTIONS ── */}
        {!printing && !readyToSend && (
          <div className="fade-in" style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 6 }}>
            {lines.length > 0 && (
              <button onClick={handleShareSlip} className="btn-retro btn-hot">Share {isOwnSlip ? "my" : `${currentPlayer?.handle ?? ""}'s`} slip</button>
            )}
            {isOwnSlip && !allSettled && (
              <>
                <Link to={`/scrum/${id}/gallop`} className="btn-retro btn-paper">{lines.length > 0 ? "Change picks" : "Start picking"}</Link>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
                  <button onClick={handleRefresh} disabled={refreshing} className="label link">{refreshing ? "Refreshing…" : "Refresh results"}</button>
                  {"Notification" in window && (
                    <button onClick={handleNotifToggle} disabled={notifLoading} aria-pressed={notifEnabled} className="label link">
                      {notifLoading ? "Updating…" : notifEnabled ? "Mute race alerts" : "Get race alerts"}
                    </button>
                  )}
                </div>
              </>
            )}
            {alreadySent && <Link to="/spindle" className="label link" style={{ textAlign: "center" }}>This slip is on the spindle</Link>}
          </div>
        )}
      </main>

      <AnimatePresence>{printing && printerBar}</AnimatePresence>

      {!printing && readyToSend && (
        <motion.div
          className="foot"
          initial={{ y: "110%" }} animate={{ y: 0 }} transition={{ type: "spring", stiffness: 300, damping: 20, delay: 0.6 }}
          style={{ position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 50, background: "var(--green-deep)", borderTop: "3px solid var(--ink)" }}
        >
          <div style={{ maxWidth: 480, margin: "0 auto", padding: "14px 20px calc(10px + env(safe-area-inset-bottom))", display: "flex", flexDirection: "column", gap: 4 }}>
            <button onClick={handleSendToSpindle} disabled={sending} className="btn-retro btn-hot">{sending ? "Sending…" : "Send to spindle"}</button>
            <button onClick={handleShareSlip} className="label link" style={{ alignSelf: "center" }}>Share my slip</button>
          </div>
        </motion.div>
      )}
    </div>
  );
};

export default Slip;
