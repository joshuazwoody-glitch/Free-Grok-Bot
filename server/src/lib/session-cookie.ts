/**
 * Read one cookie value from a raw Cookie header.
 * Returns undefined when absent or malformed. Names are matched exactly.
 */
export function readCookieValue(header: string | undefined, name: string): string | undefined {
  if (!header || !name) return undefined;
  const prefix = `${name}=`;
  const part = header.split(/;\\s*/).find((entry) => entry.startsWith(prefix));
  if (!part) return undefined;
  try { return decodeURIComponent(part.slice(prefix.length)); } catch { return undefined; }
}

/** Prefer current auth. A present-but-malformed current cookie must not downgrade to legacy auth. */
export function readSessionCookie(header: string | undefined, currentName: string, legacyName: string): string | undefined {
  if (!header) return undefined;
  const currentPrefix = `${currentName}=`;
  const currentPresent = header.split(/;\\s*/).some((entry) => entry.startsWith(currentPrefix));
  if (currentPresent) return readCookieValue(header, currentName);
  return readCookieValue(header, legacyName);
}
