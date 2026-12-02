/** Reject missing, malformed, credential-bearing, and unconfigured browser WebSocket origins. */
export function isAllowedVncOrigin(origin: string | undefined, _host: string | undefined, trustedOrigins: readonly string[]): boolean {
  if (!origin) return false;
  let parsed: URL;
  try { parsed = new URL(origin); } catch { return false; }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) return false;
  return trustedOrigins.some((trusted) => {
    try { return new URL(trusted).origin === parsed.origin; } catch { return false; }
  });
}
