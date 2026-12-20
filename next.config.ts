import withSerwistInit from "@serwist/next"

// starts a command line process to get the git hash
const commitHash = require("child_process")
  .execSync('git log --pretty=format:"%h" -n1')
  .toString()
  .trim()

const withSerwist = withSerwistInit({
  swSrc: "app/sw.ts",
  swDest: "public/sw.js",
  // Serwist injects webpack; skip in dev so `next dev --turbopack` works (Next 16 default).
  disable: process.env.NODE_ENV !== "production",
  // The app's screens, saved at install so they open offline. Bills themselves live on the device.
  additionalPrecacheEntries: ["/", "/view", "/create", "/offline"].map((url) => ({ url, revision: commitHash })),
  // Keep pages you've been to (shared bills at /s/…) for next time you're offline.
  cacheOnNavigation: true,
  // Never reload by itself when the connection returns: queued changes send on their own,
  // and a reload would throw away whatever you're typing.
  reloadOnOnline: false,
})

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    COMMIT_HASH: commitHash,
  },
}

export default withSerwist(nextConfig)
