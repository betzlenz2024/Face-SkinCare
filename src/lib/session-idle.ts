/** Cookie na humahawak ng huling kilos ng user. */
export const SESSION_IDLE_COOKIE = "ss_last_seen";

/**
 * Gaano katagal pwedeng walang kilos bago kailangang mag-login ulit.
 *
 * Sliding ito: bawat request na may valid session ay nagsasariwa ng oras, kaya
 * habang may gumagamit, hindi ito nag-e-expire. Pagkatapos ng 24 oras na tuloy-
 * tuloy na walang galaw, doon lang isinasara.
 */
export const SESSION_IDLE_LIMIT_MS = 24 * 60 * 60 * 1000;

/**
 * Kasinghaba ng cookie ng Supabase. Kailangang mas mahaba kaysa sa idle limit,
 * kundi mawawala ang rekord bago pa natin ito masuri.
 */
export const SESSION_IDLE_COOKIE_MAX_AGE = 400 * 24 * 60 * 60;

/**
 * Kulang o basura ang cookie = hindi natin alam kung gaano katagal nawala ang
 * user. Huwag basta itapon ang session sa kawalan ng ebidensya.
 */
export function isIdleExpired(lastSeen: string | undefined | null, now = Date.now()): boolean {
  if (!lastSeen) return false;

  const seen = Number(lastSeen);
  if (!Number.isFinite(seen) || seen <= 0) return false;

  return now - seen > SESSION_IDLE_LIMIT_MS;
}

export function idleCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_IDLE_COOKIE_MAX_AGE,
  };
}
