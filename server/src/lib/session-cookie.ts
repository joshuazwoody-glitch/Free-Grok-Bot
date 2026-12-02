/** Return one exact cookie value, or null for missing/malformed values. */
export function cookieValueFromHeader(cookieHeader: string | undefined, name: string): string | null {
  const match = cookieHeader?.split(/;\\s*/).find((part) => part.startsWith(`${name}=`));
  if (!match) return null;
  try {
    return decodeURIComponent(match.slice(name.length + 1));
  } catch {
    return null;
  }
}

/** Current session cookie wins. A malformed current cookie never falls through to legacy auth. */
export function sessionTokenFromCookieHeader(
  cookieHeader: string | undefined,
  currentName: string,
  legacyName: string,
): string | null {
  const current = cookieValueFromHeader(cookieHeader, currentName);
  if (current !== null) return current;
  // If the current cookie was present but malformed, fail closed instead of accepting legacy.
  if (cookieHeader?.split(/;\\s*/).some((part) => part.startsWith(`${currentName}=`))) return null;
  return cookieValueFromHeader(cookieHeader, legacyName);
}
