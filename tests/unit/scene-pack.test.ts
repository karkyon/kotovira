import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { validatePackText } from "@/lib/scene-pack/validate";
import { cmpVersion } from "@/lib/scene-pack/importer";

const fx = (n: string) => readFileSync(`tests/fixtures/${n}`, "utf8");

describe("scene pack validation", () => {
  it("accepts the bundled hotel sample", () => {
    const r = validatePackText(fx("hotel-v1.json"));
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.checksum).toMatch(/^sha256:/);
  });
  it("accepts every starter pack", () => {
    for (const f of ["travel-airport", "travel-restaurant", "daily-smalltalk", "business-basics"]) {
      expect(validatePackText(readFileSync(`prisma/packs/${f}.json`, "utf8")).ok).toBe(true);
    }
  });
  it("reports missing, wrong type, enum, pattern and unknown fields with paths", () => {
    const r = validatePackText(fx("bad-pack.json"));
    expect(r.ok).toBe(false);
    const paths = r.errors.map((e) => e.path);
    expect(paths).toEqual(expect.arrayContaining(["packId", "version", "scenarios[0].category", "scenarios[0].estimatedMinutes", "scenarios[0].voice", "scenarios[0].aiRole.languageStyle", "scenarios[0].phrases[0].targetText"]));
  });
  it("rejects broken JSON and oversized files", () => {
    expect(validatePackText("{ not json").errors[0].path).toBe("(file)");
    expect(validatePackText(" ".repeat(1_048_577)).errors[0].reason).toMatch(/1MB/);
  });
  it("rejects HTML/script content", () => {
    const r = validatePackText(fx("xss-pack.json"));
    expect(r.ok).toBe(false);
    expect(r.errors[0]).toMatchObject({ path: "title" });
  });
  it("compares semantic versions", () => {
    expect(cmpVersion("1.10.0", "1.9.9")).toBeGreaterThan(0);
    expect(cmpVersion("1.0.0", "1.0.0")).toBe(0);
  });
});
