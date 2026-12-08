import { describe, expect, it } from "vitest";
import { compressImage, scaledSize } from "@/lib/compress-image";

describe("scaledSize", () => {
  it("hindi pinapalaki ang maliliit", () => {
    expect(scaledSize(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });

  it("pinapaliit ang malalaki, proporsyonal", () => {
    expect(scaledSize(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(scaledSize(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
  });

  it("eksaktong max ay hindi ginalaw", () => {
    expect(scaledSize(1600, 1600, 1600)).toEqual({ width: 1600, height: 1600 });
  });

  it("safe sa zero", () => {
    expect(scaledSize(0, 0, 1600)).toEqual({ width: 0, height: 0 });
  });
});

describe("compressImage", () => {
  it("hindi larawan → ibinabalik agad", async () => {
    const pdf = new File(["x"], "receipt.pdf", { type: "application/pdf" });
    expect(await compressImage(pdf)).toBe(pdf);
  });

  it("GIF at SVG → hindi ginalaw", async () => {
    const gif = new File(["x"], "a.gif", { type: "image/gif" });
    const svg = new File(["x"], "a.svg", { type: "image/svg+xml" });
    expect(await compressImage(gif)).toBe(gif);
    expect(await compressImage(svg)).toBe(svg);
  });
});
