import { describe, expect, it } from "vitest";
import { compareText, bestMatch } from "@/lib/phrase-eval";
import { isLimited, tokyoBoundaries } from "@/lib/cost";
import { rankMemories } from "@/lib/memory";

describe("phrase comparison", () => {
  it("finds missing words", () => {
    const r = compareText("I have a reservation under Arima.", "I have a reservation under the name Arima.");
    expect(r.missing).toEqual(["the", "name"]);
    expect(r.verdict).toBe("understood");
  });
  it("uses alternatives", () => {
    expect(bestMatch("The reservation is under Arima", "I have a reservation under the name Arima.", ["The reservation is under Arima."]).r.score).toBe(100);
  });
});

describe("cost guard", () => {
  it("limits at or above the daily or monthly cap", () => {
    expect(isLimited(120, 10, 120, 2000)).toBe(true);
    expect(isLimited(10, 2000, 120, 2000)).toBe(true);
    expect(isLimited(0, 0, 0, 2000)).toBe(true);
    expect(isLimited(119, 1999, 120, 2000)).toBe(false);
  });
  it("computes Tokyo day boundaries", () => {
    const { day } = tokyoBoundaries(new Date("2026-12-09T16:00:00Z")); // JST 12/10 01:00
    expect(day.toISOString()).toBe("2026-12-09T15:00:00.000Z");
  });
});

describe("memory ranking", () => {
  it("prefers struggles tagged with the same scene", () => {
    const base = { importance: 2, lastUsedAt: null, example: null };
    const r = rankMemories([
      { id: "a", memoryType: "preference", tags: [], content: "slow", ...base },
      { id: "b", memoryType: "struggle", tags: ["restaurant-order"], content: "x", ...base },
      { id: "c", memoryType: "struggle", tags: ["hotel-checkin-standard"], content: "y", ...base },
    ], "hotel-checkin-standard", "travel");
    expect(r[0].id).toBe("c");
  });
});
