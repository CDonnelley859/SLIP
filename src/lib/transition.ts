import { flushSync } from "react-dom";

/**
 * Page and race changes, animated by the browser's View Transitions: it moves
 * pictures of the old and new screen on the compositor, so it stays smooth on
 * phones and nothing goes blank in between. The motion itself is in motion.css.
 * Browsers without it, and people who prefer reduced motion, get a plain swap.
 */
export type Move = "forward" | "back" | "next" | "prev" | "print" | "open";

type ViewTransition = { finished: Promise<void>; ready: Promise<void>; skipTransition: () => void };
type Doc = Document & { startViewTransition?: (run: () => void) => ViewTransition };

const TABS = ["/", "/spindle", "/stats", "/settings"];

const depth = (path: string) => {
  if (TABS.includes(path)) return 0;
  if (/\/(lobby|hub)$/.test(path) || /^\/scrum\/(new|join)$/.test(path)) return 1;
  return path.endsWith("/slip") ? 3 : 2;
};

export const moveBetween = (from: string, to: string): Move => {
  const step = depth(to) - depth(from) || TABS.indexOf(to) - TABS.indexOf(from);
  return step < 0 ? "back" : "forward";
};

const groupId = (path: string) => path.match(/^\/(?:scrum|mega)\/([^/]+)\//)?.[1];
const ticketFor = (id?: string) => id ? document.querySelector<HTMLElement>(`[data-ticket="${CSS.escape(id)}"]`) : null;

/** The id of a ticket that is on both screens, so it can travel between them. */
export const sharedTicket = (from: string, to: string, sent?: string) => {
  if (to.endsWith("/gallop") || from.endsWith("/gallop")) return undefined;
  return [sent, groupId(to), groupId(from)].find(id => ticketFor(id));
};

let current: ViewTransition | null = null;

// The browser ignores taps on anything that is moving. Finish the move and pass the tap on.
if (typeof document !== "undefined") document.addEventListener("click", e => {
  if (!current || !e.isTrusted || (e.target as Element).closest?.("a, button, input")) return;
  const { clientX, clientY } = e;
  const vt = current;
  vt.finished.catch(() => {}).finally(() =>
    document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>("a, button")?.click());
  vt.skipTransition();
}, true);

export const transition = (move: Move, update: () => void, { ticket, plain, scrollTo = 0 }: { ticket?: string; plain?: boolean; scrollTo?: number } = {}) => {
  const run = () => {
    flushSync(update);
    window.scrollTo(0, scrollTo);
    // The screen itself is already moving, so its parts shouldn't bounce in as well
    document.querySelectorAll(".drop-in, .wordmark").forEach(el => el.classList.add("landed"));
  };
  const doc = document as Doc;
  if (plain || !doc.startViewTransition || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    queueMicrotask(run);
    return;
  }

  const root = document.documentElement;
  const from = ticketFor(ticket);
  let to: HTMLElement | null = null;
  if (from) from.style.viewTransitionName = "ticket";
  root.dataset.move = from ? "open" : move;

  const vt = doc.startViewTransition(() => {
    run();
    if (!from) return;
    from.style.viewTransitionName = "";
    to = ticketFor(ticket);
    if (to) to.style.viewTransitionName = "ticket"; else root.dataset.move = move;
  });
  current = vt;
  vt.ready.catch(() => {});
  vt.finished.catch(() => {}).finally(() => {
    if (to) to.style.viewTransitionName = "";
    if (current === vt) { delete root.dataset.move; current = null; }
  });
};
