/**
 * Read one cookie value from a raw Cookie header.
 *
 * Returns undefined when the cookie is absent or its percent-encoding is malformed.
 * Cookie names are matched exactly, and the first occurrence wins.
 */
export function readCookieValue(header: string | undefined, name: string): string | undefined {
  if (!header || !name) return undefined;
  const prefix = `${name}=`;
  const part = header.split(/;\s*/).find((entry) => entry.startsWith(prefix));
  if (!part) return undefined;
  try {
    return decodeURIComponent(part.slice(prefix.length));
  } catch {
    return undefined;
  }
}

/** Prefer the current cookie; use the legacy name only when the current value is absent or malformed. */
export function readSessionCookie(
  header: string | undefined,
  currentName: string,
  legacyName: string,
): string | undefined {
  return readCookieValue(header, currentName) ?? readCookieValue(header, legacyName);
}
