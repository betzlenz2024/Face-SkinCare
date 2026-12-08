import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button, buttonClasses } from "@/components/ui/button";

const stripClass = (html: string) => html.replace(/class="[^"]*"/g, "");

describe("Button", () => {
  it("may spinner, aria-busy, at disabled kapag loading", () => {
    const html = renderToStaticMarkup(<Button loading>Save</Button>);
    expect(html).toContain("animate-spin");
    expect(html).toContain('aria-busy="true"');
    expect(stripClass(html)).toContain("disabled");
  });

  it("wala ang mga iyon kapag idle", () => {
    const html = renderToStaticMarkup(<Button>Save</Button>);
    expect(html).not.toContain("animate-spin");
    expect(html).not.toContain("aria-busy");
    expect(stripClass(html)).not.toContain("disabled");
  });

  it("disabled pa rin kapag explicit", () => {
    const html = renderToStaticMarkup(<Button disabled>Save</Button>);
    expect(stripClass(html)).toContain("disabled");
  });
});

describe("buttonClasses", () => {
  it("may variant classes", () => {
    expect(buttonClasses({ variant: "primary" })).toContain("bg-primary");
    expect(buttonClasses({ variant: "outline" })).toContain("border-border");
    expect(buttonClasses({ variant: "danger" })).toContain("bg-destructive");
  });

  it("may size classes", () => {
    expect(buttonClasses({ size: "sm" })).toContain("h-9");
    expect(buttonClasses({ size: "lg" })).toContain("h-12");
  });

  it("kasama ang custom className", () => {
    expect(buttonClasses({ className: "w-full" })).toContain("w-full");
  });
});
