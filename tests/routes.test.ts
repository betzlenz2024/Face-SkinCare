import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { HOME_PATH, PROTECTED_PREFIXES, safeNextPath } from "@/lib/routes";

const ROOT = path.resolve(__dirname, "..");
const APP = path.join(ROOT, "src", "app");

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return [full];
  });
}

/** Route segments as the app tree declares them, route groups stripped. */
function routeOf(file: string): string {
  const parts = path
    .relative(APP, path.dirname(file))
    .split(path.sep)
    .filter((segment) => segment && !/^\(.*\)$/.test(segment));
  return "/" + parts.join("/");
}

const files = walk(APP);
const PAGES = new Set(files.filter((f) => /(^|[\\/])page\.tsx$/.test(f)).map(routeOf));
const API_ROUTES = files.filter((f) => /(^|[\\/])route\.ts$/.test(f)).map(routeOf);

/** True when `target` is served by a page, allowing dynamic segments. */
function isServed(target: string): boolean {
  const clean = target.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (PAGES.has(clean)) return true;
  for (const route of API_ROUTES) {
    const base = route.split("[")[0].replace(/\/+$/, "");
    if (clean === base || clean.startsWith(base + "/")) return true;
  }
  return false;
}

/** A prefix is only useful while some page still lives under it. */
function hasPagesUnder(prefix: string): boolean {
  return [...PAGES].some((route) => route === prefix || route.startsWith(prefix + "/"));
}

const LINK = /(?:href=|router\.(?:push|replace)\(|redirect\()\s*"(\/[^"]*)"/g;

const SOURCES = walk(path.join(ROOT, "src"))
  .filter((f) => /\.tsx?$/.test(f))
  .map((file) => ({ file, source: fs.readFileSync(file, "utf8") }));

describe("internal links", () => {
  it("point at routes the app actually serves", () => {
    const dead: string[] = [];
    for (const { file, source } of SOURCES) {
      for (const match of source.matchAll(LINK)) {
        const target = match[1];
        if (target.startsWith("/api/") || target.includes("${")) continue;
        if (!isServed(target)) dead.push(`${target}  <- ${path.relative(ROOT, file)}`);
      }
    }
    expect(dead).toEqual([]);
  });

  it("send a signed-in student to a real page", () => {
    expect(isServed(HOME_PATH)).toBe(true);
  });
});

describe("protected prefixes", () => {
  it("name only routes the app serves", () => {
    const dead = PROTECTED_PREFIXES.filter((prefix) => !hasPagesUnder(prefix));
    expect(dead).toEqual([]);
  });

  it("cover every signed-in page", () => {
    const gated = [...PAGES].filter((route) => route.startsWith("/admin"));
    for (const route of gated) {
      expect(
        PROTECTED_PREFIXES.some((prefix) => route === prefix || route.startsWith(prefix + "/")),
      ).toBe(true);
    }
  });
});

describe("safeNextPath", () => {
  it("keeps a same-site path", () => {
    expect(safeNextPath("/buy")).toBe("/buy");
  });

  it("falls back on anything that could leave the site", () => {
    expect(safeNextPath("//evil.example")).toBe(HOME_PATH);
    expect(safeNextPath("https://evil.example")).toBe(HOME_PATH);
    expect(safeNextPath("javascript:alert(1)")).toBe(HOME_PATH);
    expect(safeNextPath(null)).toBe(HOME_PATH);
    expect(safeNextPath("")).toBe(HOME_PATH);
  });
});
