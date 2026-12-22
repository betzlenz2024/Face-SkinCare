import { describe, expect, it } from "vitest";
import { ReplyAccumulator } from "@/lib/chat-stream";

describe("ReplyAccumulator", () => {
  it("idinudugtong ang text at ibinabalik ang bawat delta", () => {
    const acc = new ReplyAccumulator();
    expect(acc.push({ choices: [{ delta: { content: "Kumusta" } }] })).toBe("Kumusta");
    expect(acc.push({ choices: [{ delta: { content: ", kaibigan" } }] })).toBe(", kaibigan");
    expect(acc.text).toBe("Kumusta, kaibigan");
  });

  it("walang ibinabalik kapag tool call lang ang dumating", () => {
    const acc = new ReplyAccumulator();
    expect(
      acc.push({
        choices: [{ delta: { tool_calls: [{ index: 0, id: "call_1", function: { name: "web_search" } }] } }],
      }),
    ).toBeNull();
    expect(acc.text).toBe("");
  });

  it("pinagsasama ang pira-pirasong arguments ng tool call", () => {
    const acc = new ReplyAccumulator();
    acc.push({ choices: [{ delta: { tool_calls: [{ index: 0, id: "call_1", function: { name: "web_search" } }] } }] });
    acc.push({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '{"query":' } }] } }] });
    acc.push({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"gooddollar' } }] } }] });
    acc.push({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: ' philippines"}' } }] } }] });

    expect(acc.toolCalls).toEqual([
      {
        index: 0,
        id: "call_1",
        name: "web_search",
        arguments: '{"query":"gooddollar philippines"}',
      },
    ]);
    expect(acc.hasToolCalls).toBe(true);
  });

  it("hinihiwalay ang dalawang tool call sa isang sagot", () => {
    const acc = new ReplyAccumulator();
    acc.push({
      choices: [
        {
          delta: {
            tool_calls: [
              { index: 1, id: "b", function: { name: "web_search", arguments: '{"query":"b"}' } },
              { index: 0, id: "a", function: { name: "web_search", arguments: '{"query":"a"}' } },
            ],
          },
        },
      ],
    });
    expect(acc.toolCalls.map((call) => call.id)).toEqual(["a", "b"]);
  });

  it("kinukuha ang finish_reason, usage at request id", () => {
    const acc = new ReplyAccumulator();
    acc.push({ id: "gen-123", choices: [{ delta: { content: "hi" } }] });
    acc.push({
      id: "gen-123",
      choices: [{ delta: {}, finish_reason: "length" }],
      usage: { prompt_tokens: 900, completion_tokens: 4096 },
    });

    expect(acc.finish).toBe("length");
    expect(acc.lastId).toBe("gen-123");
    expect(acc.usage).toEqual({ prompt_tokens: 900, completion_tokens: 4096 });
  });

  it("hindi nasisira kapag walang choices ang huling chunk", () => {
    const acc = new ReplyAccumulator();
    acc.push({ choices: [{ delta: { content: "ok" } }] });
    expect(acc.push({ usage: { total_tokens: 10 } })).toBeNull();
    expect(acc.text).toBe("ok");
  });
});
