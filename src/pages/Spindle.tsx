import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/firebase";
import {
  collection, query, where, getDocs, doc, getDoc, updateDoc,
} from "firebase/firestore";
import { settleVirtualRaces } from "@/lib/virtualTrack";
import { CountUp, Empty, Loading, fitType } from "@/components/race/Bits";
import { PageHead } from "@/components/race/PageHead";
import { PickLines } from "@/components/race/PickLines";
import { Standings } from "@/components/race/Standings";

type LineStatus = "WIN" | "PLACE" | "SHOW" | "OUT";
type Line = {
  raceNumber: number;
  horseName: string;
  horseNumber: number;
  offTime: string | null;
  status: LineStatus;
  points: number;
  podium: {
    first: { number: number; name: string } | null;
    second: { number: number; name: string } | null;
    third: { number: number; name: string } | null;
  };
};

type LeaderboardEntry = {
  userId: string;
  handle: string;
  points: number;
  wins: number;
  places: number;
  shows: number;
  isMe: boolean;
};

type CompletedSlip = {
  scrumId: string;
  megaSlipId?: string;
  scrumName: string;
  trackName: string;
  date: string;
  totalPoints: number;
  rank: number | null;
  totalMembers: number;
  lines: Line[];
  leaderboard: LeaderboardEntry[];
};

type MegaTrackResult = {
  scrumId: string;
  trackName: string;
  myPoints: number;
  myRank: number | null;
  totalMembers: number;
  myWins: number;
  myPlaces: number;
  myShows: number;
};

type MegaLeaderEntry = {
  userId: string;
  handle: string;
  points: number;
  wins: number;
  places: number;
  shows: number;
  isMe: boolean;
};

type MegaGroupSlip = {
  megaSlipId: string;
  groupName: string;
  tracks: MegaTrackResult[];
  myTotalPoints: number;
  overallRank: number | null;
  totalMembers: number;
  leaderboard: MegaLeaderEntry[];
};

type CarouselItem =
  | { kind: "single"; data: CompletedSlip }
  | { kind: "mega-summary"; data: MegaGroupSlip }
  | { kind: "mega-track"; data: CompletedSlip; groupName: string; megaSlipId: string };

function itemKey(item: CarouselItem): string {
  if (item.kind === "mega-summary") return `mega:${item.data.megaSlipId}`;
  return item.data.scrumId;
}

function statusFor(winners: any, horseId: string): LineStatus {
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

const Spindle = () => {
  const { userId } = useAuth();
  const location = useLocation();
  // scrumId of the slip just sent — used to animate it in on arrival
  const newScrumId: string | undefined = (location.state as any)?.newScrumId;
  const [items, setItems] = useState<CarouselItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [flipped, setFlipped] = useState<Set<string>>(new Set());
  const [visibleIdx, setVisibleIdx] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [expandedMegas, setExpandedMegas] = useState<Set<string>>(new Set());
  const [scrollToKey, setScrollToKey] = useState<string | null>(null);
  const carouselRef = useRef<HTMLDivElement>(null);

  // Visible carousel items — track slips only shown when their mega group is expanded
  const visibleItems: CarouselItem[] = items.filter(item =>
    item.kind === "mega-track" ? expandedMegas.has(item.megaSlipId) : true
  );

  // After collapse, scroll back to the mega card
  useEffect(() => {
    if (!scrollToKey || !carouselRef.current) return;
    const idx = visibleItems.findIndex(item => itemKey(item) === scrollToKey);
    if (idx === -1) return;
    const el = carouselRef.current;
    requestAnimationFrame(() => {
      el.scrollTo({ left: idx * el.clientWidth, behavior: "instant" as ScrollBehavior });
      setVisibleIdx(idx);
      setScrollToKey(null);
    });
  }, [visibleItems, scrollToKey]);

  function toggleExpand(megaSlipId: string) {
    const isOpen = expandedMegas.has(megaSlipId);
    if (isOpen) {
      // Collapsing — scroll back to mega card after items shrink
      setScrollToKey(`mega:${megaSlipId}`);
    }
    setExpandedMegas(prev => {
      const next = new Set(prev);
      next.has(megaSlipId) ? next.delete(megaSlipId) : next.add(megaSlipId);
      return next;
    });
  }

  function onCarouselScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    setVisibleIdx(idx);
  }

  function toggleFlip(key: string) {
    setFlipped(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  async function handleDelete(scrumId: string) {
    if (!userId) return;
    setDeleting(true);
    try {
      // Hide rather than delete: keeps picks so Stats / standings stay correct
      await updateDoc(doc(db, "scrums", scrumId), { [`spindleHidden.${userId}`]: true });
      setItems(prev => prev.filter(item =>
        !(item.kind === "single" && item.data.scrumId === scrumId)
      ));
      setConfirmDelete(null);
    } catch {
      // silent
    } finally {
      setDeleting(false);
    }
  }

  useEffect(() => {
    if (!userId) return;
    (async () => {
      // Settle any finished virtual races before loading — ensures slips appear
      // in the Spindle even if the user hasn't visited the Paddock recently.
      try { await settleVirtualRaces(); } catch { }

      const today = new Date().toISOString().slice(0, 10);
      const membersSnap = await getDocs(
        query(collection(db, "scrumMembers"), where("userId", "==", userId))
      );

      const results = await Promise.all(membersSnap.docs.map(async (m) => {
        const scrumId = m.data().scrumId;
        const scrumDoc = await getDoc(doc(db, "scrums", scrumId));
        if (!scrumDoc.exists()) return null;
        const scrum = scrumDoc.data();
        if (scrum.spindleHidden?.[userId ?? ""] === true) return null;

        const [cardDocReal, myPicksSnap, allPicksSnap, allMembersSnap] = await Promise.all([
          getDoc(doc(db, "cards", scrum.cardId)),
          getDocs(query(collection(db, "picks"), where("scrumId", "==", scrumId), where("userId", "==", userId))),
          getDocs(query(collection(db, "picks"), where("scrumId", "==", scrumId))),
          getDocs(query(collection(db, "scrumMembers"), where("scrumId", "==", scrumId))),
        ]);

        const cardData = cardDocReal?.data();
        const cardExists = cardDocReal?.exists() === true;
        const isPreviousDay = cardData?.raceDate && cardData.raceDate < today;

        // Has this user explicitly sent this slip to the spindle?
        const spindleSent = scrum.spindleSent?.[userId ?? ""] === true;

        if (!cardExists) {
          // Card was deleted (e.g. virtual track wiped by a migration reset).
          // Treat as complete only if all of the user's picks have settled points stored.
          const allSettled = myPicksSnap.size > 0 &&
            myPicksSnap.docs.every(p => {
              const pts = p.data().points;
              return pts !== undefined && pts !== null;
            });
          if (!allSettled) return null;
          // Falls through — lines/leaderboard built from stored pick data below.
        } else if (!isPreviousDay) {
          const racesSnap = await getDocs(
            query(collection(db, "races"), where("cardId", "==", scrum.cardId))
          );
          const total = racesSnap.size;
          const settled = racesSnap.docs.filter(r => r.data().status === "settled").length;
          if (total === 0 || settled < total) return null;
          // Today's slip: only show if the user has sent it to the spindle
          // (previous-day slips are grandfathered — always shown)
          if (!spindleSent) return null;
        }

        const pickData = myPicksSnap.docs.map(p => p.data());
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
        const winnerDocs = await Promise.all(winnerIdArr.map(id => getDoc(doc(db, "horses", id))));
        const winnerMap: Record<string, { number: number; name: string }> = {};
        winnerDocs.forEach((d, i) => {
          if (d.exists()) winnerMap[winnerIdArr[i]] = { number: d.data().number, name: d.data().name };
        });

        const lines: Line[] = pickData.map((pick, i) => {
          const raceSnap = raceDocs[i];
          const horseSnap = horseDocs[i];
          const race = raceSnap.exists() ? raceSnap.data() : null;
          const horse = horseSnap.exists() ? horseSnap.data() : null;
          const winners = race?.winners ?? null;
          // If race doc was deleted, derive status from the stored points on the pick
          const storedPts: number = pick.points ?? 0;
          const statusFromStored = (): LineStatus =>
            storedPts === 5 ? "WIN" : storedPts === 3 ? "PLACE" : storedPts === 1 ? "SHOW" : "OUT";
          const status = race ? statusFor(winners, pick.horseId) : statusFromStored();
          const pts = race ? pointsFor(status) : storedPts;
          return {
            raceNumber: race?.raceNumber
              ?? pick.raceNumber
              ?? parseInt(pick.raceId?.match(/-r(\d+)$/)?.[1] ?? "0", 10)
              ?? (i + 1),
            horseName: horse?.name ?? pick.horseName ?? "—",
            horseNumber: horse?.number ?? 0,
            offTime: race?.offTime ?? null,
            status,
            points: pts,
            podium: {
              first: winners?.first ? (winnerMap[winners.first] ?? null) : null,
              second: winners?.second ? (winnerMap[winners.second] ?? null) : null,
              third: winners?.third ? (winnerMap[winners.third] ?? null) : null,
            },
          };
        });

        lines.sort((a, b) => a.raceNumber - b.raceNumber);
        const totalPoints = lines.reduce((a, l) => a + l.points, 0);

        const handleMap: Record<string, string> = {};
        allMembersSnap.docs.forEach(d => { handleMap[d.data().userId] = d.data().handle ?? "Anonymous"; });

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

        const leaderboard: LeaderboardEntry[] = Object.entries(statsByUser)
          .map(([uid, s]) => ({ userId: uid, handle: handleMap[uid] ?? "—", ...s, isMe: uid === userId }))
          .sort((a, b) => {
            if (b.points !== a.points) return b.points - a.points;
            if (b.wins !== a.wins) return b.wins - a.wins;
            if (b.places !== a.places) return b.places - a.places;
            return b.shows - a.shows;
          });

        const myEntry = leaderboard.find(e => e.isMe);
        const rank = myEntry ? leaderboard.indexOf(myEntry) + 1 : null;

        // Fallback values when card doc no longer exists (e.g. deleted by migration)
        const fallbackDate = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
        return {
          scrumId,
          megaSlipId: scrum.megaSlipId ?? undefined,
          scrumName: scrum.name,
          trackName: cardData?.trackName ?? "VIRTUAL TRACK",
          date: cardData?.raceDate ?? fallbackDate,
          totalPoints, rank, totalMembers: leaderboard.length,
          lines, leaderboard,
        } as CompletedSlip;
      }));

      // ── Separate singles vs mega-owned ─────────────────────────────────────
      const singleSlips: CompletedSlip[] = [];
      const megaGroups = new Map<string, CompletedSlip[]>();

      for (const r of results) {
        if (!r) continue;
        if (r.megaSlipId) {
          if (!megaGroups.has(r.megaSlipId)) megaGroups.set(r.megaSlipId, []);
          megaGroups.get(r.megaSlipId)!.push(r);
        } else {
          singleSlips.push(r);
        }
      }

      singleSlips.sort((a, b) => b.date.localeCompare(a.date));

      // ── Build mega summaries ────────────────────────────────────────────────
      const megaItems: CarouselItem[] = [];

      for (const [megaSlipId, tracks] of megaGroups) {
        const megaDoc = await getDoc(doc(db, "megaSlips", megaSlipId));
        const groupName = megaDoc.exists() ? (megaDoc.data().name ?? "MEGA GROUP") : "MEGA GROUP";

        // Per-track results (my stats on each track)
        const trackResults: MegaTrackResult[] = tracks.map(t => {
          const myEntry = t.leaderboard.find(e => e.isMe);
          return {
            scrumId: t.scrumId,
            trackName: t.trackName,
            myPoints: t.totalPoints,
            myRank: t.rank,
            totalMembers: t.totalMembers,
            myWins: myEntry?.wins ?? 0,
            myPlaces: myEntry?.places ?? 0,
            myShows: myEntry?.shows ?? 0,
          };
        });
        trackResults.sort((a, b) => a.trackName.localeCompare(b.trackName));

        // Combined leaderboard across all tracks
        const combined: Record<string, { handle: string; points: number; wins: number; places: number; shows: number }> = {};
        for (const track of tracks) {
          for (const entry of track.leaderboard) {
            if (!combined[entry.userId]) {
              combined[entry.userId] = { handle: entry.handle, points: 0, wins: 0, places: 0, shows: 0 };
            }
            combined[entry.userId].points += entry.points;
            combined[entry.userId].wins += entry.wins;
            combined[entry.userId].places += entry.places;
            combined[entry.userId].shows += entry.shows;
          }
        }

        const leaderboard: MegaLeaderEntry[] = Object.entries(combined)
          .map(([uid, s]) => ({ userId: uid, handle: s.handle, isMe: uid === userId, ...s }))
          .sort((a, b) => {
            if (b.points !== a.points) return b.points - a.points;
            if (b.wins !== a.wins) return b.wins - a.wins;
            if (b.places !== a.places) return b.places - a.places;
            return b.shows - a.shows;
          });

        const myLeaderEntry = leaderboard.find(e => e.isMe);
        const overallRank = myLeaderEntry ? leaderboard.indexOf(myLeaderEntry) + 1 : null;
        const myTotalPoints = trackResults.reduce((a, t) => a + t.myPoints, 0);

        const summary: MegaGroupSlip = {
          megaSlipId, groupName, tracks: trackResults,
          myTotalPoints, overallRank,
          totalMembers: leaderboard.length,
          leaderboard,
        };

        // Sort individual track slips by date (newest first)
        tracks.sort((a, b) => b.date.localeCompare(a.date));

        // Mega summary card first, then individual track slips
        megaItems.push({ kind: "mega-summary", data: summary });
        tracks.forEach(t => megaItems.push({ kind: "mega-track", data: t, groupName, megaSlipId }));
      }

      // ── Final order: singles → mega groups ─────────────────────────────────
      const allItems: CarouselItem[] = [
        ...singleSlips.map(s => ({ kind: "single" as const, data: s })),
        ...megaItems,
      ];

      setItems(allItems);
      setLoading(false);
    })();
  }, [userId]);

  // After items load, scroll to the newly-sent slip (if we arrived from a send action)
  useEffect(() => {
    if (!newScrumId || !carouselRef.current || items.length === 0) return;
    const idx = visibleItems.findIndex(item =>
      (item.kind === "single" || item.kind === "mega-track") && item.data.scrumId === newScrumId
    );
    if (idx === -1) return;
    requestAnimationFrame(() => {
      const el = carouselRef.current;
      if (!el) return;
      el.scrollTo({ left: idx * el.clientWidth, behavior: "instant" as ScrollBehavior });
      setVisibleIdx(idx);
    });
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentItem = visibleItems[visibleIdx];
  const currentKey = currentItem ? itemKey(currentItem) : "";
  const isCurrentFlipped = flipped.has(currentKey);

  // ── The printed ticket shared by single slips, mega tracks and mega summaries ──
  function renderTicket(o: {
    title: string; meta: string; badge?: string; points: number; pointsLabel: string;
    rank: number | null; rankLabel: string; members: number; extra?: React.ReactNode;
    isFlipped: boolean; leaderboard: LeaderboardEntry[]; front: React.ReactNode;
  }) {
    return (
      <div className="ticket">
        <div className="ticket-part ticket-top" style={{ padding: "34px 18px 18px" }}>
          {/* the hole the spike goes through */}
          <span aria-hidden="true" style={{ position: "absolute", top: 14, left: "50%", width: 16, height: 10, marginLeft: -8, borderRadius: "50%", background: "var(--ink)" }} />
          {o.badge && <span className="tag tag-hot" style={{ marginBottom: 10 }}>{o.badge}</span>}
          <h2 className="display" style={{ fontSize: fitType(o.title, 40, 300), lineHeight: 0.95, textWrap: "balance" }}>{o.title}</h2>
          <p className="meta" style={{ marginTop: 8 }}>{o.meta}</p>
          {o.extra}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: 18 }}>
            <div>
              <div className="meta">{o.pointsLabel}</div>
              <div className="display" style={{ fontSize: "clamp(42px, 14.3vw, 56px)", whiteSpace: "nowrap", lineHeight: 0.9 }}><CountUp value={o.points} /><span style={{ fontSize: 14, marginLeft: 6 }}>PTS</span></div>
            </div>
            {o.rank && (
              <div style={{ textAlign: "right" }}>
                <div className="meta">{o.rankLabel}</div>
                <div className="display" style={{ fontSize: "clamp(42px, 14.3vw, 56px)", whiteSpace: "nowrap", lineHeight: 0.9, color: "var(--pink-ink)" }}>#{o.rank}<span style={{ fontSize: 14, marginLeft: 6, color: "var(--ink)" }}>OF {o.members}</span></div>
              </div>
            )}
          </div>
        </div>
        <div className="ticket-part ticket-bottom" style={{ padding: "18px 18px 26px" }}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={o.isFlipped ? "table" : "picks"}
              initial={{ rotateX: 88, opacity: 0.4 }} animate={{ rotateX: 0, opacity: 1 }} exit={{ rotateX: -88, opacity: 0.4 }}
              transition={{ duration: 0.17, ease: "easeOut" }}
              style={{ transformPerspective: 900, transformOrigin: "50% 0" }}
            >
              {o.isFlipped ? (
                <>
                  <h3 className="display" style={{ fontSize: 18, marginBottom: 12 }}>Final standings</h3>
                  <Standings rows={o.leaderboard.map(e => ({ ...e, id: e.userId }))} />
                </>
              ) : o.front}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    );
  }

  function renderSlipCard(s: CompletedSlip, isFlipped: boolean, badge?: string) {
    const dateStr = s.date
      ? new Date(s.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase()
      : "";
    return renderTicket({
      title: s.trackName, meta: [s.scrumName, dateStr].filter(Boolean).join(" · "), badge,
      points: s.totalPoints, pointsLabel: "TOTAL", rank: s.rank, rankLabel: "RANK", members: s.totalMembers,
      isFlipped, leaderboard: s.leaderboard, front: <PickLines lines={s.lines} />,
    });
  }

  function renderMegaSummaryCard(mega: MegaGroupSlip, isFlipped: boolean, isExpanded: boolean) {
    return renderTicket({
      title: mega.groupName, meta: `${mega.tracks.length} TRACK${mega.tracks.length !== 1 ? "S" : ""}`, badge: "Mega group",
      points: mega.myTotalPoints, pointsLabel: "COMBINED TOTAL", rank: mega.overallRank, rankLabel: "OVERALL RANK", members: mega.totalMembers,
      extra: (
        <button onClick={() => toggleExpand(mega.megaSlipId)} aria-expanded={isExpanded} className="label link">
          {isExpanded ? "Put the track slips away" : "Fan out the track slips"}
        </button>
      ),
      isFlipped, leaderboard: mega.leaderboard,
      front: (
        <div>
          {mega.tracks.map((t, i) => (
            <div key={t.scrumId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "12px 0", borderTop: i ? "2px solid rgba(26,20,16,0.16)" : undefined }}>
              <div style={{ minWidth: 0 }}>
                <div className="display" style={{ fontSize: 18, lineHeight: 1.05 }}>{t.trackName}</div>
                <div className="meta" style={{ marginTop: 4 }}>
                  {t.myWins}W · {t.myPlaces}P · {t.myShows}S{t.myRank ? ` · #${t.myRank} OF ${t.totalMembers}` : ""}
                </div>
              </div>
              <div className="display" style={{ fontSize: 28, color: "var(--pink-ink)" }}>{t.myPoints}</div>
            </div>
          ))}
        </div>
      ),
    });
  }

  if (loading) return <Loading label="Sorting the slips" />;

  return (
    <div className="turf" style={{ overflowX: "clip" }}>
      <PageHead
        title="The Spindle" back="Paddock" to="/"
        right={currentItem && <button onClick={() => toggleFlip(currentKey)} className="label link">{isCurrentFlipped ? "Picks" : "Table"}</button>}
      />

      <main style={{ paddingBottom: 90 }}>
        {visibleItems.length === 0 ? (
          <div className="page"><Empty title="Nothing on the spike yet">Finish a day's racing and send your slip here.</Empty></div>
        ) : (
          <div style={{ position: "relative" }}>
            {/* the spike */}
            <svg aria-hidden="true" width="22" height="64" viewBox="0 0 22 64" style={{ position: "absolute", left: "50%", marginLeft: -11, top: 6, zIndex: 3, pointerEvents: "none" }}>
              <path d="M11 2l5 16v44H6V18z" fill="#f5e8df" stroke="#1a1410" strokeWidth="2.5" strokeLinejoin="round" />
              <path d="M11 6v54" stroke="#1a1410" strokeWidth="1.5" opacity=".35" />
            </svg>
            <div
              ref={carouselRef}
              className="flex overflow-x-auto snap-x snap-mandatory"
              style={{ scrollbarWidth: "none", padding: "50px 0 18px" }}
              onScroll={onCarouselScroll}
            >
              {visibleItems.map((item) => {
                const key = itemKey(item);
                const isFlipped = flipped.has(key);
                const isNew = !!newScrumId && item.kind !== "mega-summary" && item.data.scrumId === newScrumId;
                return (
                  <div key={key} className="flex-shrink-0 snap-center" style={{ width: "100%", display: "flex", justifyContent: "center", padding: "0 20px" }}>
                    <motion.div
                      style={{ width: "100%", maxWidth: 440 }}
                      initial={isNew ? { y: -window.innerHeight } : false}
                      animate={{ y: 0 }}
                      transition={{ type: "spring", stiffness: 230, damping: 17, delay: 0.15 }}
                    >
                      <div className="sway" style={{ animationDelay: isNew ? "0.5s" : undefined }}>
                        {item.kind === "mega-summary"
                          ? renderMegaSummaryCard(item.data, isFlipped, expandedMegas.has(item.data.megaSlipId))
                          : renderSlipCard(item.data, isFlipped, item.kind === "mega-track" ? `Part of ${item.groupName}` : undefined)}
                      </div>
                    </motion.div>
                  </div>
                );
              })}
            </div>
            {visibleItems.length > 1 && <p className="meta" style={{ textAlign: "center" }}>SLIP {visibleIdx + 1} OF {visibleItems.length} · SWIPE FOR MORE</p>}

            {/* only single slips can be taken off, from the standings side */}
            {currentItem?.kind === "single" && isCurrentFlipped && (
              <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 12, marginTop: 10 }}>
                {confirmDelete === currentItem.data.scrumId ? (
                  <>
                    <span>Remove this slip?</span>
                    <button onClick={() => setConfirmDelete(null)} className="btn-retro btn-ghost btn-small">Keep</button>
                    <button onClick={() => handleDelete(currentItem.data.scrumId)} disabled={deleting} className="btn-retro btn-hot btn-small">{deleting ? "Removing…" : "Remove"}</button>
                  </>
                ) : <button onClick={() => setConfirmDelete(currentItem.data.scrumId)} className="label link">Remove slip</button>}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default Spindle;
