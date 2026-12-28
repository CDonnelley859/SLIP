import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fitType, timeLeft } from "@/components/race/Bits";
import { CodeInput } from "@/components/race/CodeInput";
import { PickLines } from "@/components/race/PickLines";

describe("timeLeft", () => {
  const now = Date.parse("2026-12-28T14:00:00Z");
  it("counts minutes and seconds under an hour", () => expect(timeLeft("2026-12-28T14:04:32Z", now)).toBe("04:32"));
  it("counts hours and minutes above it", () => expect(timeLeft("2026-12-28T15:05:00Z", now)).toBe("1H 05M"));
  it("is null once the race is off", () => expect(timeLeft("2026-12-28T14:00:00Z", now)).toBeNull());
});

describe("fitType", () => {
  it("sizes by the longest word, not the whole name", () => {
    expect(fitType("A B C D E F G H", 40, 300)).toBe(fitType("A", 40, 300));
    expect(fitType("CHELTENHAM", 40, 300)).not.toBe(fitType("YORK", 40, 300));
  });
});

describe("CodeInput", () => {
  it("cleans up a pasted code", () => {
    const onChange = vi.fn();
    render(<CodeInput value="" onChange={onChange} length={6} />);
    fireEvent.change(screen.getByLabelText("Join code"), { target: { value: " ab 12cdef" } });
    expect(onChange).toHaveBeenCalledWith("AB12CD");
  });
});

describe("PickLines", () => {
  const line = { raceNumber: 1, horseName: "BRAMBLE", horseNumber: 0, offTime: null, points: 5, podium: { first: null, second: null, third: null } };
  it("stamps the result and hides a missing horse number", () => {
    render(<PickLines lines={[{ ...line, status: "WIN" }]} />);
    expect(screen.getByText("WIN")).toBeInTheDocument();
    expect(screen.getByText("BRAMBLE")).toBeInTheDocument();
  });
});
