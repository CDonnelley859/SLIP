import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Mascot from "@/components/mascot/Mascot";
import { poseAt, type PoseName } from "@/components/mascot/poses";

const POSES: PoseName[] = ["idle", "gallop", "win", "sleep", "lost", "laugh"];

describe("Mascot", () => {
  it("shows a still for every pose when 3D can't run", () => {
    for (const pose of POSES) {
      const { container, unmount } = render(<Mascot pose={pose} />);
      expect(screen.getByRole("img", { name: /SLIP's racehorse/ })).toBeTruthy();
      expect(container.querySelector("img")?.getAttribute("src")).toContain(pose);
      unmount();
    }
  });
  it("never produces a broken frame", () => {
    const bad = (v: unknown): boolean => typeof v === "number" ? !Number.isFinite(v) : !!v && typeof v === "object" && Object.values(v).some(bad);
    for (const pose of POSES) for (let t = 0; t < 12; t += 0.037) expect(bad(poseAt(pose, t))).toBe(false);
  });
});
