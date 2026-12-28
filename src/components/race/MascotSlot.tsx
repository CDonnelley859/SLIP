import type { CSSProperties, ReactNode } from "react";
import Mascot from "@/components/mascot/Mascot";

export type MascotPose = "idle" | "gallop" | "win" | "sleep" | "lost" | "laugh";

/** Every place the mascot appears, as a plain sized box. Pass children to put something else there. */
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
    {children ?? <Mascot pose={pose} decorative />}
  </div>
);
