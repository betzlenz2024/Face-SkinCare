import { describe, expect, it } from "vitest";
import { marginPercent, phpFromCentavos, phpFromMicros } from "@/lib/money";

describe("phpFromCentavos", () => {
  it("₱49.00 mula sa 4900 centavos", () => {
    expect(phpFromCentavos(4900)).toContain("49.00");
  });

  it("zero", () => {
    expect(phpFromCentavos(0)).toContain("0.00");
  });
});

describe("phpFromMicros", () => {
  it("₱3.00 mula sa 3,000,000 micros", () => {
    expect(phpFromMicros(3_000_000)).toContain("3.00");
  });
});

describe("marginPercent", () => {
  it("walang kita: walang porsyento", () => {
    expect(marginPercent(0, 1000)).toBeNull();
  });

  it("99% kapag maliit ang gastos", () => {
    // ₱49 kita, ₱0.49 gastos
    expect(marginPercent(4900, 490_000)).toBe(99);
  });

  it("negatibo kapag lumampas ang gastos", () => {
    expect(marginPercent(100, 2_000_000)).toBeLessThan(0);
  });
});
