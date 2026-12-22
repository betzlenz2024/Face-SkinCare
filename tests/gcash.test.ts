import { describe, expect, it } from "vitest";
import { readGcashReceiver } from "@/lib/gcash";

describe("readGcashReceiver", () => {
  it("wala kapag walang numero", () => {
    expect(readGcashReceiver({})).toBeNull();
    expect(readGcashReceiver({ GCASH_NUMBER: "   " })).toBeNull();
  });

  it("binabasa ang server-only na pangalan", () => {
    expect(readGcashReceiver({ GCASH_NUMBER: "09171234567", GCASH_NAME: "Bebet" })).toEqual({
      name: "Bebet",
      number: "09171234567",
      note: null,
    });
  });

  it("tinatanggap din ang NEXT_PUBLIC na pangalan", () => {
    expect(
      readGcashReceiver({ NEXT_PUBLIC_GCASH_NUMBER: "09171234567", NEXT_PUBLIC_GCASH_NAME: "Bebet" }),
    ).toMatchObject({ number: "09171234567", name: "Bebet" });
  });

  it("mas sinusunod ang server-only na pangalan", () => {
    const receiver = readGcashReceiver({
      GCASH_NUMBER: "09990001111",
      NEXT_PUBLIC_GCASH_NUMBER: "09171234567",
    });
    expect(receiver?.number).toBe("09990001111");
  });

  it("nag-aalis ng espasyo at may default na pangalan", () => {
    expect(readGcashReceiver({ GCASH_NUMBER: "  0917 123 4567  " })).toEqual({
      name: "GCash",
      number: "0917 123 4567",
      note: null,
    });
  });
});
