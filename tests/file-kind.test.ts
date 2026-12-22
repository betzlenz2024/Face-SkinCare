import { describe, expect, it } from "vitest";
import { imageMime, sniffFile } from "@/lib/file-kind";

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => new Uint8Array(Buffer.from(value, "latin1"));

describe("sniffFile", () => {
  it("nakikilala ang PDF kahit walang mime", () => {
    expect(sniffFile(text("%PDF-1.7"))).toBe("pdf");
  });

  it("nakikilala ang mga karaniwang screenshot", () => {
    expect(sniffFile(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image"); // JPEG
    expect(sniffFile(bytes(0x89, 0x50, 0x4e, 0x47))).toBe("image"); // PNG
    expect(sniffFile(text("GIF89a"))).toBe("image");
  });

  it("nakikilala ang WEBP sa RIFF header", () => {
    const webp = new Uint8Array(12);
    webp.set(Buffer.from("RIFF", "latin1"), 0);
    webp.set(Buffer.from("WEBP", "latin1"), 8);
    expect(sniffFile(webp)).toBe("image");
  });

  it("tinatanggihan ang file na hindi PDF at hindi larawan", () => {
    expect(sniffFile(text("PK\u0003\u0004 zip file"))).toBeNull();
    expect(sniffFile(text("just some text"))).toBeNull();
    expect(sniffFile(new Uint8Array(0))).toBeNull();
  });
});

describe("imageMime", () => {
  it("ang bytes ang sinusunod, hindi ang sinabi ng browser", () => {
    expect(imageMime(bytes(0xff, 0xd8, 0xff), "image/png")).toBe("image/jpeg");
    expect(imageMime(bytes(0x89, 0x50, 0x4e, 0x47), "image/jpeg")).toBe("image/png");
  });

  it("gumagamit ng declared mime kapag hindi matukoy sa bytes", () => {
    const webp = new Uint8Array(12);
    webp.set(Buffer.from("RIFF", "latin1"), 0);
    webp.set(Buffer.from("WEBP", "latin1"), 8);
    expect(imageMime(webp, "image/webp")).toBe("image/webp");
    expect(imageMime(webp, "application/octet-stream")).toBe("image/png");
  });
});
