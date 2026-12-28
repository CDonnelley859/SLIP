import { Component, ReactNode, useEffect, useRef, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { MotionConfig } from "framer-motion";
import { moveBetween, sharedTicket, transition } from "@/lib/transition";
import { Loading } from "@/components/race/Bits";
import { TabBar, hasTabs } from "@/components/race/TabBar";
import Index from "./pages/Index";
import NewScrum from "./pages/NewScrum";
import JoinScrum from "./pages/JoinScrum";
import Gallop from "./pages/Gallop";
import Lobby from "./pages/Lobby";
import Slip from "./pages/Slip";
import Spindle from "./pages/Spindle";
import Stats from "./pages/Stats";
import JoinViaLink from "./pages/JoinViaLink";
import HostResults from "./pages/HostResults";
import MegaHub from "./pages/MegaHub";
import JoinMegaViaLink from "./pages/JoinMegaViaLink";
import Settings from "./pages/Settings";
import HowToPlay from "./pages/HowToPlay";
import CrewPage from "./pages/CrewPage";
import FriendProfile from "./pages/FriendProfile";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 32, fontFamily: "monospace", color: "#1a1410", background: "#f5e8df", minHeight: "100vh" }}>
          <h1 style={{ fontSize: 24, marginBottom: 16 }}>Something went wrong</h1>
          <pre style={{ fontSize: 12, whiteSpace: "pre-wrap", wordBreak: "break-word", opacity: 0.7 }}>
            {this.state.error.message}
            {"\n\n"}
            {this.state.error.stack}
          </pre>
          <button
            onClick={() => this.setState({ error: null })}
            style={{ marginTop: 24, padding: "10px 20px", border: "2px solid #1a1410", background: "transparent", cursor: "pointer", fontWeight: 700 }}
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const AppRoutes = () => {
  const { loading } = useAuth();
  const location = useLocation();
  // The page on screen. It follows the address through a transition.
  const [shown, setShown] = useState(location);
  const scrolls = useRef(new Map<string, number>());
  const swiped = useRef(false);
  const latest = useRef(location);
  latest.current = location;

  // iOS already animates its own swipe back
  useEffect(() => {
    const onPop = (e: PopStateEvent) => { swiped.current = !!(e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition; };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (location === shown) return;
    const from = shown.pathname, to = location.pathname;
    if (from === to) { setShown(location); return; }
    const move = location.state?.printOnLoad ? "print" : moveBetween(from, to);
    scrolls.current.set(from, window.scrollY);
    transition(move, () => setShown(latest.current), {
      ticket: sharedTicket(from, to, location.state?.newScrumId),
      plain: swiped.current,
      // Going back returns to where you were on the page
      scrollTo: move === "back" ? scrolls.current.get(to) ?? 0 : 0,
    });
    swiped.current = false;
  }, [location]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <Loading />;

  return (
    <>
      <div key={shown.pathname} className={hasTabs(shown.pathname) ? "above-tabs" : undefined} style={{ minHeight: "100vh" }}>
        <Routes location={shown}>
          <Route path="/" element={<Index />} />
          <Route path="/scrum/new" element={<NewScrum />} />
          <Route path="/scrum/join" element={<JoinScrum />} />
          <Route path="/scrum/:id/lobby" element={<Lobby />} />
          <Route path="/scrum/:id/gallop" element={<Gallop />} />
          <Route path="/scrum/:id/slip" element={<Slip />} />
          <Route path="/scrum/:id/host-results" element={<HostResults />} />
          <Route path="/spindle" element={<Spindle />} />
          <Route path="/stats" element={<Stats />} />
          <Route path="/join/:code" element={<JoinViaLink />} />
          <Route path="/mega/:id/hub" element={<MegaHub />} />
          <Route path="/join-mega/:code" element={<JoinMegaViaLink />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/how-to-play" element={<HowToPlay />} />
          <Route path="/crew/:crewId" element={<CrewPage />} />
          <Route path="/profile/:friendUserId" element={<FriendProfile />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </div>
      <TabBar path={shown.pathname} />
    </>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <MotionConfig reducedMotion="user">
    <TooltipProvider>
      <Toaster />
      <Sonner position="top-center" offset={72} mobileOffset={72} />
      <BrowserRouter>
        <AuthProvider>
          <ErrorBoundary>
            <AppRoutes />
          </ErrorBoundary>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
    </MotionConfig>
  </QueryClientProvider>
);

export default App;
