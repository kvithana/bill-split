import { describe, expect, it } from "vitest"
import { chromeIntentUrl, detectInAppBrowser } from "../in-app-browser"

const UA = {
  safari: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  chromeIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  // Installed to the home screen on iPhone: no "Safari/" token, and it isn't an app's browser
  iosHomeScreen: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  chromeAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  desktop: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  instagramIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 361.0.0.35.82 (iPhone15,2; iOS 18_2; en_AU; en; scale=3.00; 1179x2556; 674117118)",
  facebookIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/494.0.0.40.108;FBBV/672612345;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.2;FBSS/3;FBCR/;FBID/phone;FBLC/en_AU;FBOP/80]",
  messengerIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/490.0.0.38.109;FBBV/668123456;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.2]",
  threadsIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Barcelona 361.0.0.35.82 (iPhone15,2; iOS 18_2; en_AU)",
  instagramAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240805.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.39 Mobile Safari/537.36 Instagram 361.0.0.46.88 Android (34/14; 420dpi; 1080x2400; Google; Pixel 8; shiba; shiba; en_AU; 674675155)",
  tiktokAndroid: "Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.39 Mobile Safari/537.36 trill_370104 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/musical_ly app_version/37.1.4 ByteLocale/en BytedanceWebview/d8a21c6",
  otherAndroidWebView: "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240805.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.39 Mobile Safari/537.36",
}

describe("detectInAppBrowser", () => {
  it("leaves real browsers and the installed app alone", () => {
    for (const ua of [UA.safari, UA.chromeIos, UA.iosHomeScreen, UA.chromeAndroid, UA.desktop]) expect(detectInAppBrowser(ua)).toBeNull()
  })

  it("names the app whose browser this is", () => {
    expect(detectInAppBrowser(UA.instagramIos)).toEqual({ app: "Instagram", platform: "ios" })
    expect(detectInAppBrowser(UA.facebookIos)).toEqual({ app: "Facebook", platform: "ios" })
    expect(detectInAppBrowser(UA.messengerIos)).toEqual({ app: "Messenger", platform: "ios" })
    expect(detectInAppBrowser(UA.threadsIos)).toEqual({ app: "Threads", platform: "ios" })
    expect(detectInAppBrowser(UA.instagramAndroid)).toEqual({ app: "Instagram", platform: "android" })
    expect(detectInAppBrowser(UA.tiktokAndroid)).toEqual({ app: "TikTok", platform: "android" })
  })

  it("catches other apps' Android WebViews without a name", () => {
    expect(detectInAppBrowser(UA.otherAndroidWebView)).toEqual({ app: null, platform: "android" })
  })
})

describe("chromeIntentUrl", () => {
  it("opens the same page in Chrome", () => {
    expect(chromeIntentUrl("https://split.kal.lol/create?x=1")).toBe("intent://split.kal.lol/create?x=1#Intent;scheme=https;package=com.android.chrome;end")
  })
})
