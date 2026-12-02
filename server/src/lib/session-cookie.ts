/**
 * Read a named session cookie without trusting URI decoding to succeed.
 *
 * The current cookie takes precedence over the legacy cookie. If the current cookie is present
 * but malformed/invalid, reject it instead of silently accepting a lower-priority legacy token.
 */
export function sessionTokenFromCookieHeader(
  cookieHeader: string | undefined,
  currentName: string,
  legacyName: string,
): string | null {
  const parts = cookieHeader?.split(/;\\s*/) ?? [];
  for (const name of [currentName, legacyName]) {
    const match = parts.find((part) => part.startsWith(`${name}=`));
    if (!match) continue;
    try {
      return decodeURIComponent(match.slice(name.length + 1));
    } catch {
      return null;
    }
  }
  return null;
}
