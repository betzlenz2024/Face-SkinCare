/**
 * Walang `maxAge` ang default na cookie ng @supabase/ssr, kaya session cookie
 * ito — binubura ng browser pagkasara. Iyon ang dahilan kung bakit parang
 * automatic logout ang user sa tuwing aalis siya sa app.
 *
 * 400 araw ang pinakamahabang tinatanggap ng Chrome.
 */
export const AUTH_COOKIE_MAX_AGE = 60 * 60 * 24 * 400;

/**
 * Panatilihin ang lahat ng options, dagdagan lang ng maxAge.
 *
 * Huwag pilitin ang maxAge kapag may explicit na halaga ang SDK: ang
 * `maxAge: 0` ay pagbura (sign-out), at may pagkakataon ding mas maikli ang
 * gustong lifetime ng library. Kung i-override natin iyon, hindi nabubura
 * ang cookie kapag nag-sign out.
 */
export function persistentCookieOptions<T extends object>(
  options: T,
): T & { maxAge: number } {
  const { maxAge } = options as { maxAge?: number };
  if (typeof maxAge === "number") return options as T & { maxAge: number };
  return { ...options, maxAge: AUTH_COOKIE_MAX_AGE };
}
