import { describe, expect, it } from "vitest";
import { SseParser, encodeEvent, type ChatEvent } from "@/lib/sse";

const delta = (text: string): ChatEvent => ({ type: "delta", text });

describe("encodeEvent", () => {
  it("naglalabas ng isang data frame kada event", () => {
    expect(encodeEvent(delta("Kumusta"))).toBe('data: {"type":"delta","text":"Kumusta"}\n\n');
  });

  it("hindi nabubutas ng newline sa loob ng text", () => {
    const frame = encodeEvent(delta("linya 1\nlinya 2"));
    expect(frame.endsWith("\n\n")).toBe(true);
    const [event] = new SseParser().push(frame);
    expect(event).toEqual(delta("linya 1\nlinya 2"));
  });
});

describe("SseParser", () => {
  it("binabasa ang maraming event sa isang chunk", () => {
    const parser = new SseParser();
    const events = parser.push(encodeEvent(delta("a")) + encodeEvent(delta("b")));
    expect(events).toEqual([delta("a"), delta("b")]);
  });

  it("hinihintay ang natitirang frame kapag nahati ang chunk", () => {
    const parser = new SseParser();
    const frame = encodeEvent(delta("buong sagot"));
    const cut = frame.indexOf("buong") + 2;

    expect(parser.push(frame.slice(0, cut))).toEqual([]);
    expect(parser.pending.length).toBeGreaterThan(0);
    expect(parser.push(frame.slice(cut))).toEqual([delta("buong sagot")]);
    expect(parser.pending).toBe("");
  });

  it("hinahati ang isang UTF-8 character sa dalawang read", () => {
    const parser = new SseParser();
    const bytes = new TextEncoder().encode(encodeEvent(delta("₱399")));
    const decoder = new TextDecoder();
    const half = Math.floor(bytes.length / 2);

    const first = parser.push(decoder.decode(bytes.slice(0, half), { stream: true }));
    const second = parser.push(decoder.decode(bytes.slice(half), { stream: true }));
    expect([...first, ...second]).toEqual([delta("₱399")]);
  });

  it("hindi pinapatay ang stream kapag may sirang frame", () => {
    const parser = new SseParser();
    const events = parser.push(`data: {hindi json}\n\n${encodeEvent(delta("ok"))}`);
    expect(events).toEqual([delta("ok")]);
  });

  it("binabalewala ang [DONE] at ang mga comment line", () => {
    const parser = new SseParser();
    expect(parser.push("data: [DONE]\n\n: keep-alive\n\n")).toEqual([]);
  });

  it("binabasa ang done event nang buo", () => {
    const parser = new SseParser();
    const event: ChatEvent = {
      type: "done",
      truncated: true,
      outputLimit: 4096,
      credits: { reserved: 4, charged: 3, variance: 0, available: 27, plan_code: "trial", is_trial: true },
      usage: { input_tokens: 900, output_tokens: 4096, reasoning_tokens: 0, calls: 1 },
      searchRemaining: 3,
    };
    expect(parser.push(encodeEvent(event))).toEqual([event]);
  });
});
