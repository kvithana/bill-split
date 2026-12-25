/**
 * Browsers built into other apps (Instagram, TikTok, …) keep their own storage, which the
 * app can clear whenever it likes and which your real browser never sees. A bill made in
 * one lives only on the device, so it can simply vanish: send people to a real browser.
 */

export type InAppBrowser = {
  /** The app, for "You're in Instagram's browser"; null when we can only tell it's an app. */
  app: string | null
  platform: "ios" | "android" | "other"
}

// Order matters: Messenger and Threads also carry Facebook's tokens.
const APPS: [RegExp, string][] = [
  [/Barcelona/, "Threads"],
  [/Messenger|MessengerForiOS|Orca-Android/, "Messenger"],
  [/Instagram/, "Instagram"],
  [/FBAN|FBAV|FB_IAB|FB4A|FBIOS/, "Facebook"],
  [/BytedanceWebview|musical_ly|trill_|TikTok/i, "TikTok"],
  [/Snapchat/, "Snapchat"],
  [/LinkedInApp/, "LinkedIn"],
  [/MicroMessenger/, "WeChat"],
  [/\bLine\//, "LINE"],
  [/Pinterest/, "Pinterest"],
  [/Twitter/, "X"],
]

export function detectInAppBrowser(userAgent: string): InAppBrowser | null {
  const platform = /iPhone|iPad|iPod/.test(userAgent) ? "ios" : /Android/.test(userAgent) ? "android" : "other"
  for (const [pattern, app] of APPS) if (pattern.test(userAgent)) return { app, platform }
  // Android's WebView, which apps embed to show pages, marks itself "; wv)"
  if (platform === "android" && /; wv\)/.test(userAgent)) return { app: null, platform }
  return null
}

/** Opens a page in Chrome from an Android in-app browser. */
export function chromeIntentUrl(href: string): string {
  const url = new URL(href)
  return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${url.protocol.replace(":", "")};package=com.android.chrome;end`
}
