import { describe, expect, it } from "vitest";
import { dateTime, isOverdue, relative } from "./format";

describe("format", () => {
  const now = Date.parse("2026-12-01T10:00:00Z");
  it("relative times", () => {
    expect(relative("2026-12-01T13:00:00Z", now)).toBe("in 3 h");
    expect(relative("2026-11-29T10:00:00Z", now)).toBe("2 d ago");
    expect(relative("2026-12-01T10:00:20Z", now)).toBe("in 1 min");
    expect(relative(null, now)).toBe("");
  });
  it("overdue", () => {
    expect(isOverdue("2026-12-01T09:59:00Z", now)).toBe(true);
    expect(isOverdue("2026-12-01T10:01:00Z", now)).toBe(false);
    expect(isOverdue(null, now)).toBe(false);
  });
  it("shows times in SAST", () => {
    expect(dateTime("2026-12-01T10:00:00Z")).toContain("12:00");
  });
});
