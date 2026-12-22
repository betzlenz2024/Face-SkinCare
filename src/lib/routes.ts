/**
 * Where a signed-in student lands. `/` stays the public landing page, so every
 * post-auth redirect goes here instead of to `/`.
 *
 * Keep this pointed at a real page: after the skincare removal the old
 * `/dashboard` target was left behind and every signup ended on a 404.
 */
export const HOME_PATH = "/assistant";

/** Signed-in-only areas. The proxy sends anonymous visitors to /login. */
export const PROTECTED_PREFIXES = [
  "/assistant",
  "/buy",
  "/create",
  "/profile",
  "/settings",
  "/admin",
];

/**
 * `?next=` comes from the URL, so it is attacker-controlled. Only same-site
 * paths are honoured; anything else falls back to the home route rather than
 * bouncing the student to another origin.
 */
export function safeNextPath(raw: string | null | undefined, fallback: string = HOME_PATH): string {
  if (!raw) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  return raw;
}
