import type { Metadata, Viewport } from "next"
import { Caveat, IBM_Plex_Mono } from "next/font/google"
import "./globals.css"
import { Toaster } from "@/components/ui/toaster"
import { Analytics } from "@vercel/analytics/next"
import { PwaLifecycle } from "@/components/pwa-lifecycle"
// Everything on the receipt is printed in this.
const mono = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
})

// What people write on the receipt: names, ticks, notes.
const hand = Caveat({
  variable: "--font-hand",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  display: "swap",
})

const APP_NAME = "Split // it"
const APP_DEFAULT_TITLE = "Split // it"
const APP_TITLE_TEMPLATE = "%s - Split // it"
const APP_DESCRIPTION = "Split bills with friends. No fuss."

export const metadata: Metadata = {
  metadataBase: new URL("https://split.kal.lol"),
  applicationName: APP_NAME,
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-96x96.png", sizes: "96x96", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  title: {
    default: APP_DEFAULT_TITLE,
    template: APP_TITLE_TEMPLATE,
  },
  description: APP_DESCRIPTION,
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: APP_DEFAULT_TITLE,
    // startUpImage: [],
  },
  formatDetection: {
    telephone: false,
  },
  openGraph: {
    type: "website",
    siteName: APP_NAME,
    title: {
      default: APP_DEFAULT_TITLE,
      template: APP_TITLE_TEMPLATE,
    },
    images: [
      {
        url: "/og_image.png",
        width: 1200,
        height: 630,
        alt: "Split // it - Split bills with friends",
      },
    ],
    description: APP_DESCRIPTION,
  },
  twitter: {
    card: "summary",
    title: {
      default: APP_DEFAULT_TITLE,
      template: APP_TITLE_TEMPLATE,
    },
    images: ["/og_image.png"],
    description: APP_DESCRIPTION,
    creator: "@kvithana",
  },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e2ddd2" },
    { media: "(prefers-color-scheme: dark)", color: "#171614" },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <body className={`${mono.variable} ${hand.variable}`}>
        {children}
        <Toaster />
        <PwaLifecycle />
        <Analytics />
      </body>
    </html>
  )
}
