import { Link, useLocation } from "react-router-dom";
import { motion } from "framer-motion";

const TABS = [
  { to: "/", label: "Paddock" },
  { to: "/spindle", label: "Spindle" },
  { to: "/stats", label: "Form" },
  { to: "/settings", label: "Settings" },
];

/** The top-level pages. Everything deeper has a back link and its own footer instead. */
export const hasTabs = (path: string) => TABS.some(t => t.to === path);

export const TabBar = () => {
  const { pathname } = useLocation();
  if (!hasTabs(pathname)) return null;
  return (
    <motion.nav className="tabs" aria-label="Main" initial={{ y: "100%" }} animate={{ y: 0 }} transition={{ type: "spring", stiffness: 380, damping: 32 }}>
      <div className="tabs-in">
        {TABS.map(t => {
          const on = t.to === pathname;
          return (
            <Link key={t.to} to={t.to} className="tab display" aria-current={on ? "page" : undefined}
              onClick={on ? () => window.scrollTo({ top: 0, behavior: "smooth" }) : undefined}>
              {on && <motion.span layoutId="tab-mark" className="tab-mark" transition={{ type: "spring", stiffness: 480, damping: 30 }} />}
              <span className="tab-label">{t.label}</span>
            </Link>
          );
        })}
      </div>
    </motion.nav>
  );
};
