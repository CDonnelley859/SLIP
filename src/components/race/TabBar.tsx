import { Link } from "react-router-dom";
import { motion } from "framer-motion";

const TABS = [
  { to: "/", label: "Paddock" },
  { to: "/spindle", label: "Spindle" },
  { to: "/stats", label: "Form" },
  { to: "/settings", label: "Settings" },
];

/** The top-level pages. Everything deeper has a back link and its own footer instead. */
export const hasTabs = (path: string) => TABS.some(t => t.to === path);

export const TabBar = ({ path: pathname }: { path: string }) => {
  if (!hasTabs(pathname)) return null;
  return (
    <nav className="tabs" aria-label="Main">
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
    </nav>
  );
};
