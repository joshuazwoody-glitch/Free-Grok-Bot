/** Require an explicit configured Origin for cookie-authenticated WebSockets. */
export function isAllowedVncOrigin(origin: string | undefined, trustedOrigins: readonly string[]): boolean {
  return !!origin && trustedOrigins.includes(origin);
}
