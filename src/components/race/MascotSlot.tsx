import type { CSSProperties, ReactNode } from "react";

export type MascotPose = "idle" | "gallop" | "win" | "sleep" | "lost" | "laugh";

/**
 * Every place the mascot appears. It is a plain sized box and takes no space
 * until it is filled, so to add the mascot everywhere, render it here once:
 *
 *   {children ?? <Mascot pose={pose} />}
 */
export const MascotSlot = ({ pose, size, style, children }: {
  pose: MascotPose;
  size: number;
  style?: CSSProperties;
  children?: ReactNode;
}) => (
  <div
    className="mascot-slot"
    data-pose={pose}
    aria-hidden="true"
    style={{ width: pose === "gallop" ? Math.round(size * 4 / 3) : size, height: size, flexShrink: 0, ...style }}
  >
    {children}
  </div>
);
