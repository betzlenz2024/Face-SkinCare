// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConversationList } from "@/components/conversation-list";
import { LanguageProvider } from "@/components/language-provider";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

// Walang auto-cleanup kapag globals: false, kaya manu-manong linisin.
afterEach(cleanup);

const chats = [
  { id: "a", title: "Chapter 8: Photosynthesis" },
  { id: "b", title: "Kabanata 3: El Filibusterismo" },
];

const now = Date.now();
const chatsWithTime = [
  { id: "a", title: "Chapter 8: Photosynthesis", updated_at: new Date(now - 2 * 3_600_000).toISOString() },
  { id: "b", title: "Kabanata 3: El Filibusterismo", updated_at: new Date(now - 3 * 86_400_000).toISOString() },
];

function renderList(props: Partial<React.ComponentProps<typeof ConversationList>> = {}) {
  return render(
    <LanguageProvider initialLanguage="fil">
      <ConversationList
        conversations={chats}
        activeId="a"
        onRename={vi.fn()}
        onDelete={vi.fn()}
        {...props}
      />
    </LanguageProvider>,
  );
}

describe("ConversationList", () => {
  it("ipinapakita ang bawat usapan", () => {
    renderList();
    expect(screen.getByRole("button", { name: /Chapter 8/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Kabanata 3/ })).toBeTruthy();
  });

  it("button mode: tinatawag ang onOpen", async () => {
    const onOpen = vi.fn();
    renderList({ onOpen });
    await userEvent.setup().click(screen.getByRole("button", { name: /Kabanata 3/ }));
    expect(onOpen).toHaveBeenCalledWith("b");
  });

  it("link mode: anchor ang bawat row", () => {
    renderList({ hrefFor: (id) => `/assistant?c=${id}` });
    const link = screen.getByRole("link", { name: /Chapter 8/ });
    expect(link.getAttribute("href")).toBe("/assistant?c=a");
  });

  it("binubuksan ng ⋯ ang menu", async () => {
    const user = userEvent.setup();
    renderList();
    const [firstMenu] = screen.getAllByRole("button", { name: "Mga opsyon sa usapan" });
    await user.click(firstMenu);
    const menu = screen.getByRole("menu");
    expect(within(menu).getByText("Palitan ang pamagat")).toBeTruthy();
    expect(within(menu).getByText("Burahin")).toBeTruthy();
  });

  it("nagpapalit ng pamagat at isang beses lang nagse-save", async () => {
    const user = userEvent.setup();
    const onRename = vi.fn();
    renderList({ onRename });

    await user.click(screen.getAllByRole("button", { name: "Mga opsyon sa usapan" })[0]);
    await user.click(screen.getByText("Palitan ang pamagat"));

    const input = screen.getByRole("textbox", { name: "Pamagat ng usapan" });
    await user.clear(input);
    await user.type(input, "Bagong pangalan{Enter}");

    expect(onRename).toHaveBeenCalledTimes(1);
    expect(onRename).toHaveBeenCalledWith("a", "Bagong pangalan");
  });

  it("hindi nagse-save kapag Esc", async () => {
    const user = userEvent.setup();
    const onRename = vi.fn();
    renderList({ onRename });

    await user.click(screen.getAllByRole("button", { name: "Mga opsyon sa usapan" })[0]);
    await user.click(screen.getByText("Palitan ang pamagat"));

    const input = screen.getByRole("textbox", { name: "Pamagat ng usapan" });
    await user.type(input, "hindi ito dapat ma-save{Escape}");

    expect(onRename).not.toHaveBeenCalled();
  });

  it("nagbubura agad — walang modal, may undo sa toast", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    renderList({ onDelete });

    await user.click(screen.getAllByRole("button", { name: "Mga opsyon sa usapan" })[0]);
    await user.click(screen.getByText("Burahin"));

    expect(onDelete).toHaveBeenCalledWith("a", "Chapter 8: Photosynthesis");
  });
});

describe("Search sa usapan", () => {
  const many = Array.from({ length: 6 }, (_, index) => ({
    id: `id-${index}`,
    title: index === 0 ? "Photosynthesis" : `Kabanata ${index}`,
  }));

  it("hindi lumalabas kapag kakaunti pa ang usapan", () => {
    renderList();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("sinasala ang listahan habang nagta-type", async () => {
    const user = userEvent.setup();
    render(
      <LanguageProvider initialLanguage="fil">
        <ConversationList conversations={many} activeId={null} onRename={vi.fn()} onDelete={vi.fn()} />
      </LanguageProvider>,
    );

    await user.type(screen.getByRole("searchbox"), "photo");

    expect(screen.getByRole("button", { name: /Photosynthesis/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Kabanata 1/ })).toBeNull();
  });

  it("may mensahe kapag walang tugma", async () => {
    const user = userEvent.setup();
    render(
      <LanguageProvider initialLanguage="fil">
        <ConversationList conversations={many} activeId={null} onRename={vi.fn()} onDelete={vi.fn()} />
      </LanguageProvider>,
    );

    await user.type(screen.getByRole("searchbox"), "wala-talaga");

    expect(screen.getByText("Walang usapang tugma diyan.")).toBeTruthy();
  });
});

describe("ConversationList — oras at walang laman", () => {
  it("ipinapakita ang gaano na katagal ang bawat usapan", () => {
    renderList({ conversations: chatsWithTime });

    expect(screen.getByText("2h")).toBeTruthy();
    expect(screen.getByText("3d")).toBeTruthy();
  });

  it("may mensahe kapag wala pang usapan", () => {
    renderList({ conversations: [] });

    expect(screen.getByText(/Wala pang usapan/)).toBeTruthy();
  });
});

describe("Keyboard sa listahan", () => {
  it("lumilipat ang focus pataas at pababa", async () => {
    const user = userEvent.setup();
    renderList();

    const first = screen.getByRole("button", { name: /Chapter 8/ });
    first.focus();

    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /Kabanata 3/ }));

    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(first);
  });

  it("binubura ng Delete key ang nakapokos na usapan", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    renderList({ onDelete });

    screen.getByRole("button", { name: /Chapter 8/ }).focus();
    await user.keyboard("{Delete}");

    expect(onDelete).toHaveBeenCalledWith("a", "Chapter 8: Photosynthesis");
  });

  it("binubuksan ng F2 ang rename", async () => {
    const user = userEvent.setup();
    renderList();

    screen.getByRole("button", { name: /Chapter 8/ }).focus();
    await user.keyboard("{F2}");

    expect(screen.getByLabelText("Pamagat ng usapan")).toBeTruthy();
  });

  it("inilalagay ng ⌘K ang focus sa search", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 6 }, (_, index) => ({
      id: `id-${index}`,
      title: `Kabanata ${index}`,
    }));
    renderList({ conversations: many });

    await user.keyboard("{Meta>}k{/Meta}");

    expect(document.activeElement).toBe(screen.getByRole("searchbox"));
  });
});

describe("Pangkat ayon sa petsa", () => {
  it("may pamagat ang bawat grupo", () => {
    const now = Date.now();
    renderList({
      conversations: [
        { id: "a", title: "Ngayon ito", updated_at: new Date(now - 60_000).toISOString() },
        { id: "b", title: "Kahapon ito", updated_at: new Date(now - 26 * 3_600_000).toISOString() },
      ],
    });

    expect(screen.getByText("Ngayon")).toBeTruthy();
    expect(screen.getByText("Kahapon")).toBeTruthy();
  });

  it("walang pamagat kapag naghahanap", async () => {
    const user = userEvent.setup();
    const now = Date.now();
    const many = Array.from({ length: 6 }, (_, index) => ({
      id: `id-${index}`,
      title: index === 0 ? "Photosynthesis" : `Kabanata ${index}`,
      updated_at: new Date(now - 60_000).toISOString(),
    }));
    renderList({ conversations: many });

    await user.type(screen.getByRole("searchbox"), "photo");

    expect(screen.queryByText("Ngayon")).toBeNull();
    expect(screen.getByText("Photosynthesis")).toBeTruthy();
  });
});

describe("Pin at piliin-ng-marami", () => {
  it("may 'I-pin sa taas' sa ⋯ menu", async () => {
    const user = userEvent.setup();
    const onTogglePin = vi.fn();
    renderList({ onTogglePin });

    await user.click(screen.getAllByRole("button", { name: "Mga opsyon sa usapan" })[0]);
    await user.click(screen.getByText("I-pin sa taas"));

    expect(onTogglePin).toHaveBeenCalledWith("a", true);
  });

  it("may sariling pangkat ang mga naka-pin", () => {
    renderList({
      conversations: [
        { id: "a", title: "Mahalagang usapan", pinned: true },
        { id: "b", title: "Karaniwang usapan" },
      ],
    });

    expect(screen.getByText("Naka-pin")).toBeTruthy();
    expect(screen.getByText("Mahalagang usapan")).toBeTruthy();
  });

  it("nakakapili ng marami at nabubura silang lahat", async () => {
    const user = userEvent.setup();
    const onBulkDelete = vi.fn();
    renderList({ onBulkDelete });

    await user.click(screen.getByRole("button", { name: "Pumili ng maraming usapan" }));
    await user.click(screen.getByRole("button", { name: /Chapter 8/ }));
    await user.click(screen.getByRole("button", { name: /Kabanata 3/ }));
    expect(screen.getByText("2 ang napili")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Burahin" }));

    expect(onBulkDelete).toHaveBeenCalledWith(["a", "b"]);
  });
});

describe("Kapag hindi na-load ang listahan", () => {
  it("hindi sinasabing walang usapan — may subukan-ulit", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    renderList({ conversations: [], loadError: true, onRetry });

    expect(screen.queryByText(/Wala pang usapan/)).toBeNull();
    expect(screen.getByText("Hindi ma-load ang mga usapan.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Subukan ulit" }));
    expect(onRetry).toHaveBeenCalled();
  });
});
