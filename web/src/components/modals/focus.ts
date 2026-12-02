/**
 * Return the focusable-child index to focus when Tab would leave a dialog.
 * A null result means the browser can perform its normal in-dialog tab step.
 */
export function getFocusWrapTarget(currentIndex: number, count: number, backwards: boolean): number | null {
  if (count <= 0) return null;
  if (backwards && currentIndex <= 0) return count - 1;
  if (!backwards && (currentIndex < 0 || currentIndex >= count - 1)) return 0;
  return null;
}
