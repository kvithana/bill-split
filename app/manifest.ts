import type { MetadataRoute } from "next"

/** Installed, it opens like an app: the counter colour behind a receipt, straight to your bills. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Split // it",
    short_name: "Split",
    description: "Scan a receipt. Everyone ticks what they had.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    theme_color: "#e2ddd2",
    background_color: "#e2ddd2",
    categories: ["finance", "utilities", "food"],
    icons: [
      { src: "/icon192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon512_rounded.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon512_maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "New bill", short_name: "New bill", description: "Scan a receipt", url: "/create", icons: [{ src: "/icon192.png", sizes: "192x192" }] }],
    // Share a photo of a receipt to Split from the share sheet (Android, desktop Chrome).
    share_target: {
      action: "/share-target",
      method: "POST",
      enctype: "multipart/form-data",
      params: { files: [{ name: "receipt", accept: ["image/*"] }] },
    },
    launch_handler: { client_mode: "navigate-existing" },
  } as MetadataRoute.Manifest
}
