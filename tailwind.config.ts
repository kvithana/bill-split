import type { Config } from "tailwindcss"

const rgb = (name: string) => `rgb(var(--${name}) / <alpha-value>)`

export default {
  darkMode: "media",
  content: ["./components/**/*.{js,ts,jsx,tsx,mdx}", "./app/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    // Thermal paper has corners, not curves. Only circles (full) stay round.
    borderRadius: {
      none: "0",
      sm: "1px",
      DEFAULT: "2px",
      md: "2px",
      lg: "2px",
      xl: "3px",
      "2xl": "3px",
      full: "9999px",
    },
    extend: {
      colors: {
        // Receipt palette (see app/globals.css)
        counter: { DEFAULT: rgb("counter"), ink: rgb("counter-ink") },
        page: rgb("page"),
        ink: rgb("ink"),
        subtle: rgb("subtle"),
        line: rgb("line"),
        zone: rgb("zone"),
        highlight: rgb("highlight"),
        brand: { DEFAULT: rgb("brand"), text: rgb("brand-text"), strip: rgb("strip") },
        danger: { DEFAULT: rgb("danger"), text: rgb("danger-text") },
        // shadcn/ui names, mapped onto the palette
        background: rgb("page"),
        foreground: rgb("ink"),
        card: { DEFAULT: rgb("page"), foreground: rgb("ink") },
        popover: { DEFAULT: rgb("page"), foreground: rgb("ink") },
        primary: { DEFAULT: rgb("brand"), foreground: rgb("page") },
        secondary: { DEFAULT: rgb("zone"), foreground: rgb("ink") },
        muted: { DEFAULT: rgb("zone"), foreground: rgb("subtle") },
        accent: { DEFAULT: rgb("zone"), foreground: rgb("ink") },
        destructive: { DEFAULT: rgb("danger"), foreground: rgb("page") },
        border: rgb("line"),
        input: rgb("line"),
        ring: rgb("ink"),
      },
      fontFamily: {
        // Everything is printed in one monospace; people write in handwriting.
        sans: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
        display: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
        hand: ["var(--font-hand)", "Bradley Hand", "cursive"],
      },
      fontSize: {
        // Nothing smaller than 13px anywhere in the product.
        xs: ["0.8125rem", { lineHeight: "1.15rem" }],
      },
      keyframes: {
        "pen-stroke": { from: { strokeDashoffset: "1" }, to: { strokeDashoffset: "0" } },
        "stamp-in": {
          "0%": { opacity: "0", transform: "scale(1.6) rotate(var(--stamp-rotate, -8deg))" },
          "60%": { opacity: "1", transform: "scale(0.96) rotate(var(--stamp-rotate, -8deg))" },
          "100%": { opacity: "1", transform: "scale(1) rotate(var(--stamp-rotate, -8deg))" },
        },
        "print-line": { from: { clipPath: "inset(0 100% 0 0)" }, to: { clipPath: "inset(0 0 0 0)" } },
        // A receipt feeding out of the printer: slides up into place as it settles
        "receipt-in": { from: { opacity: "0", transform: "translateY(24px)" }, to: { opacity: "1", transform: "translateY(0)" } },
        "stub-in": { from: { transform: "translateY(110%)" }, to: { transform: "translateY(0)" } },
        "ink-in": { from: { opacity: "0", transform: "scale(0.85)" }, to: { opacity: "1", transform: "scale(1)" } },
      },
      animation: {
        "pen-stroke": "pen-stroke 280ms ease-out both",
        "stamp-in": "stamp-in 260ms cubic-bezier(.2,.9,.3,1.2) both",
        "print-line": "print-line 900ms steps(24) infinite",
        "receipt-in": "receipt-in 420ms cubic-bezier(.2,.8,.2,1) both",
        "stub-in": "stub-in 320ms cubic-bezier(.2,.8,.2,1) both",
        "ink-in": "ink-in 180ms cubic-bezier(.2,.8,.2,1.3) both",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config
