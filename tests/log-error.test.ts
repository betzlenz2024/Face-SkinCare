import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/log-error/route";

const post = (body: string) =>
  POST(new Request("http://localhost/api/log-error", { method: "POST", body }));

describe("POST /api/log-error", () => {
  it("tumatanggap ng valid na error", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await post(JSON.stringify({ message: "boom", digest: "d1", path: "/scan" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("tumatanggi ng sobrang laki (413)", async () => {
    const res = await post(JSON.stringify({ message: "x".repeat(5000) }));
    expect(res.status).toBe(413);
  });

  it("tumatanggi ng hindi JSON (400)", async () => {
    const res = await post("hindi json");
    expect(res.status).toBe(400);
  });

  it("hindi sumasabog sa walang laman na object", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await post("{}");
    expect(res.status).toBe(200);
    spy.mockRestore();
  });
});
