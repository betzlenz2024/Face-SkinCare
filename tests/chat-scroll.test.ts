import { describe, expect, it } from "vitest";
import { FOLLOW_THRESHOLD_PX, isNearBottom } from "@/lib/chat-scroll";

const viewport = { scrollHeight: 2000, clientHeight: 600 };

describe("pagsunod sa bagong sagot", () => {
  it("sumusunod kapag nasa ilalim", () => {
    expect(isNearBottom({ ...viewport, scrollTop: 1400 })).toBe(true);
  });

  it("hindi sumusunod kapag nagbabasa sa gitna", () => {
    expect(isNearBottom({ ...viewport, scrollTop: 600 })).toBe(false);
  });

  it("sumusunod pa rin kapag ilang pixel lang ang layo", () => {
    expect(isNearBottom({ ...viewport, scrollTop: 1400 - FOLLOW_THRESHOLD_PX })).toBe(true);
  });

  it("humihinto sa unang pixel na lumagpas sa hangganan", () => {
    expect(isNearBottom({ ...viewport, scrollTop: 1400 - FOLLOW_THRESHOLD_PX - 1 })).toBe(false);
  });

  it("maikling sagot na walang scrollbar ay itinuturing na nasa ilalim", () => {
    expect(isNearBottom({ scrollTop: 0, scrollHeight: 600, clientHeight: 600 })).toBe(true);
  });

  it("hindi sumasabog kapag lumampas ang scroll ng mobile browser", () => {
    expect(isNearBottom({ ...viewport, scrollTop: 1500 })).toBe(true);
  });

  it("may sariling hangganan kapag kailangan", () => {
    expect(isNearBottom({ ...viewport, scrollTop: 1000, threshold: 400 })).toBe(true);
    expect(isNearBottom({ ...viewport, scrollTop: 1000, threshold: 100 })).toBe(false);
  });
});
