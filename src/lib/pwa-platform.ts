/**
 * Cross-platform PWA OS detector for tailored one-click install / guide UX.
 */
export type PwaPlatform = "android" | "ios" | "windows" | "mac";

export function detectPwaPlatform(userAgent: string, maxTouchPoints = 0): PwaPlatform {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return "ios";
  // iPadOS 13+ sends a Macintosh UA while reporting multi-touch support
  if (/macintosh/.test(ua) && maxTouchPoints > 1) return "ios";
  if (/android/.test(ua)) return "android";
  if (/mac os x|macintosh/.test(ua)) return "mac";
  return "windows";
}
