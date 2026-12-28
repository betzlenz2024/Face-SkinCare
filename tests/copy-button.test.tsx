// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CopyButton } from "@/components/copy-button";
import { LanguageProvider } from "@/components/language-provider";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

afterEach(cleanup);

function renderButton(text = "Sagot ng AI") {
  return render(
    <LanguageProvider initialLanguage="fil">
      <CopyButton text={text} />
    </LanguageProvider>,
  );
}

/** userEvent.setup() ang naglalagay ng sariling clipboard stub, kaya pagkatapos nito tayo nagpapalit. */
function stubClipboard(writeText: ReturnType<typeof vi.fn>) {
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
}

describe("CopyButton", () => {
  it("kinokopya ang teksto sa clipboard", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);
    renderButton("Ang sagot");

    await user.click(screen.getByRole("button", { name: "Kopyahin ang sagot" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith("Ang sagot"));
  });

  it("nagpapakita ng 'Nakopya' pagkatapos", async () => {
    const user = userEvent.setup();
    stubClipboard(vi.fn().mockResolvedValue(undefined));
    renderButton();

    await user.click(screen.getByRole("button", { name: "Kopyahin ang sagot" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Nakopya" })).toBeTruthy());
  });

  it("bumabalik sa 'Kopyahin' pagkatapos ng 1.5 segundo", async () => {
    const user = userEvent.setup();
    stubClipboard(vi.fn().mockResolvedValue(undefined));
    renderButton();

    await user.click(screen.getByRole("button", { name: "Kopyahin ang sagot" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Nakopya" })).toBeTruthy());

    await waitFor(
      () => expect(screen.getByRole("button", { name: "Kopyahin ang sagot" })).toBeTruthy(),
      { timeout: 3000 },
    );
  });

  it("hindi nagpapakita ng tagumpay kapag pumalya ang clipboard", async () => {
    const user = userEvent.setup();
    stubClipboard(vi.fn().mockRejectedValue(new Error("blocked")));
    const execCommand = vi.fn().mockReturnValue(false);
    Object.defineProperty(document, "execCommand", { value: execCommand, configurable: true });
    renderButton();

    await user.click(screen.getByRole("button", { name: "Kopyahin ang sagot" }));

    await waitFor(() => expect(execCommand).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Nakopya" })).toBeNull();
  });
});
