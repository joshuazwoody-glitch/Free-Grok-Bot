/** Require an explicit same-origin or configured trusted Origin for cookie-authenticated WebSockets. */
export function isAllowedVncOrigin(origin: string | undefined, host: string | undefined, trustedOrigins: readonly string[]): boolean {
  if (!origin) return false;
  if (trustedOrigins.includes(origin)) return true;
  try {
    return !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
}
