import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { TabBar } from "@/components/race/TabBar";

const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><TabBar path={path} /></MemoryRouter>);

describe("TabBar", () => {
  it("marks the page you are on", () => {
    at("/spindle");
    expect(screen.getAllByRole("link")).toHaveLength(4);
    expect(screen.getByRole("link", { current: "page" })).toHaveTextContent("Spindle");
  });
  it("stays out of the way while picking", () => {
    at("/scrum/abc/gallop");
    expect(screen.queryByRole("navigation")).toBeNull();
  });
});
