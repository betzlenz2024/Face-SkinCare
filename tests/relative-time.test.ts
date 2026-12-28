import { describe, expect, it } from "vitest";
import { relativeTime } from "@/lib/relative-time";

const now = Date.parse("2026-03-10T12:00:00Z");
const ago = (ms: number) => new Date(now - ms).toISOString();

describe("relativeTime", () => {
  it("sinasabing ngayon lang kapag wala pang isang minuto", () => {
    expect(relativeTime(ago(30_000), "fil", now)).toBe("ngayon");
    expect(relativeTime(ago(30_000), "en", now)).toBe("now");
  });

  it("minuto, oras, araw", () => {
    expect(relativeTime(ago(5 * 60_000), "fil", now)).toBe("5m");
    expect(relativeTime(ago(3 * 3_600_000), "fil", now)).toBe("3h");
    expect(relativeTime(ago(2 * 86_400_000), "fil", now)).toBe("2d");
  });

  it("lumipas ang isang linggo, petsa na", () => {
    const result = relativeTime("2026-02-20T12:00:00Z", "fil", now);
    expect(result).toMatch(/20/);
    expect(result).not.toMatch(/[a-z]{2,}e/);
  });

  it("hindi nagpapakita ng negatibo sa oras sa hinaharap", () => {
    expect(relativeTime(new Date(now + 60_000).toISOString(), "fil", now)).toBe("ngayon");
  });

  it("tahimik sa walang laman o sirang oras", () => {
    expect(relativeTime(null, "fil", now)).toBe("");
    expect(relativeTime("hindi petsa", "fil", now)).toBe("");
  });
});
