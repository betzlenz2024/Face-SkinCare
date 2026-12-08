import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MessageMarkdown } from "@/components/message-markdown";

describe("MessageMarkdown", () => {
  it("hindi na lumalabas ang hilaw na markdown", () => {
    const html = renderToStaticMarkup(<MessageMarkdown content={"### Niacinamide\n\n**Bold** at normal"} />);
    expect(html).not.toContain("###");
    expect(html).not.toContain("**");
    expect(html).toContain("<h3");
    expect(html).toContain("<strong");
  });

  it("clickable ang link at bubukas sa bagong tab", () => {
    const html = renderToStaticMarkup(<MessageMarkdown content={"[Cosmo PH](https://cosmo.ph/a)"} />);
    expect(html).toContain('href="https://cosmo.ph/a"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it("hindi pinapayagan ang javascript: na link", () => {
    const html = renderToStaticMarkup(<MessageMarkdown content={"[x](javascript:alert(1))"} />);
    expect(html).not.toContain("javascript:");
  });

  it("mahabang URL ay bumabalot, hindi umaaapaw", () => {
    const html = renderToStaticMarkup(
      <MessageMarkdown content={"https://www.cosmo.ph/beauty/skin/niacinamide-benefits-a4490-20200306"} />,
    );
    expect(html).toContain("break-words");
    expect(html).toContain("break-all");
  });

  it("may listahan at bold na highlight", () => {
    const html = renderToStaticMarkup(<MessageMarkdown content={"1. **Luxe Organix**\n2. The Ordinary"} />);
    expect(html).toContain("<ol");
    expect(html).toContain("<li");
    expect(html).toContain("font-semibold");
  });

  it("hinuhubaran ang dobleng bracket ng model", () => {
    const html = renderToStaticMarkup(
      <MessageMarkdown content={"**[[Cosmo PH](https://cosmo.ph/a)]** - isang article"} />,
    );
    expect(html).not.toContain("[<");
    expect(html).toContain('href="https://cosmo.ph/a"');
    expect(html).toContain("<strong");
  });
});
