import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";

describe("PWA manifest", () => {
  const m = manifest();

  it("naka-standalone at may start_url", () => {
    expect(m.display).toBe("standalone");
    expect(m.start_url).toBe("/assistant");
  });

  it("may 192 at 512 na icon", () => {
    const sizes = (m.icons ?? []).map((icon) => icon.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
  });

  it("may shortcut sa bagong chat", () => {
    const urls = (m.shortcuts ?? []).map((shortcut) => shortcut.url);
    expect(urls).toContain("/assistant?new=1");
  });
});
