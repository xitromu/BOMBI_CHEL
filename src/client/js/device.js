export function deviceProfile() {
  const coarse = globalThis.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  if (!coarse) return 'desktop';
  return Math.min(screen.width, screen.height) < 600 ? 'phone' : 'tablet';
}
export const isTouch = () => deviceProfile() !== 'desktop';
export const allowsTwoPlayers = () => deviceProfile() !== 'phone';
