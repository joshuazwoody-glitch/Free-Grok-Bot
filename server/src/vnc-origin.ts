/** Reject missing, malformed, or cross-origin browser WebSocket upgrades. */
export function isAllowedVncOrigin(origin: string | undefined, host: string | undefined, trustedOrigins: string[]): boolean {
  if (!origin || !host) return false;
  let parsed: URL;
  try { parsed = new URL(origin); } catch { return false; }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) return false;
  const normalized = parsed.origin;
  const normalizedHost = host.toLowerCase();
  return trustedOrigins.some((trusted) => {
    try { return new URL(trusted).origin === normalized; } catch { return false; }
  }) || parsed.host.toLowerCase() === normalizedHost;
}
