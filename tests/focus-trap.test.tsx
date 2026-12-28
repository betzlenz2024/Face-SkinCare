// @vitest-environment jsdom
import { useRef, useState } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useFocusTrap } from "@/lib/use-focus-trap";

// Walang layout ang jsdom, kaya laging null ang offsetParent — kung hindi ito
// pakakaliin, walang "nakikitang" focusable na makikita ang hook.
const realOffsetParent = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetParent");

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "offsetParent", {
    configurable: true,
    get() {
      return this.parentElement;
    },
  });
});

afterAll(() => {
  if (realOffsetParent) Object.defineProperty(HTMLElement.prototype, "offsetParent", realOffsetParent);
  else delete (HTMLElement.prototype as { offsetParent?: unknown }).offsetParent;
});

afterEach(cleanup);

function Drawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(open, ref, onClose);
  if (!open) return null;
  return (
    <div ref={ref} role="dialog" aria-label="Mga usapan">
      <button type="button">Una</button>
      <button type="button">Pangalawa</button>
    </div>
  );
}

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Buksan
      </button>
      <Drawer open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

function press(key: string, options: KeyboardEventInit = {}) {
  document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...options }));
}

describe("useFocusTrap", () => {
  it("inililipat ang focus sa unang control kapag bumukas", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Buksan" }));

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Una" }));
  });

  it("isinasara ng Esc", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Buksan" }));

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("umikot ang Tab mula sa huli papunta sa una", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Buksan" }));

    const last = screen.getByRole("button", { name: "Pangalawa" });
    last.focus();
    press("Tab");

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Una" }));
  });

  it("umikot ang Shift+Tab mula sa una papunta sa huli", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Buksan" }));

    screen.getByRole("button", { name: "Una" }).focus();
    press("Tab", { shiftKey: true });

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Pangalawa" }));
  });

  it("hindi hinaharang ang Tab sa gitna ng listahan", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Buksan" }));

    const first = screen.getByRole("button", { name: "Una" });
    first.focus();
    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    document.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });

  it("ibinabalik ang focus sa pinindot bago bumukas", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const opener = screen.getByRole("button", { name: "Buksan" });
    await user.click(opener);
    expect(document.activeElement).not.toBe(opener);

    await user.keyboard("{Escape}");

    expect(document.activeElement).toBe(opener);
  });
});
