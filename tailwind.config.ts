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
        // A scanner line sweeping down a photo, there and back.
        scan: { "0%": { transform: "translateY(0)" }, "100%": { transform: "translateY(100%)" } },
        "print-line": { from: { clipPath: "inset(0 100% 0 0)" }, to: { clipPath: "inset(0 0 0 0)" } },
        // A receipt printing: revealed top to bottom a line at a time while the paper feeds down.
        // The clip stops outside the edges so the drop shadow shows once it's printed.
        "print-reveal": { from: { clipPath: "inset(-8px -40px 100% -40px)" }, to: { clipPath: "inset(-8px -40px -80px -40px)" } },
        "paper-feed": { from: { transform: "translateY(-16px)" }, to: { transform: "translateY(0)" } },
        // Leaving: the receipt drops away out of the bottom of the screen.
        "paper-out": {
          from: { transform: "translateY(0) rotate(0deg)" },
          to: { transform: "translateY(110vh) rotate(5deg)" },
        },
        // A slip laid on top: slides up from the bottom edge and settles flat.
        "sheet-in": {
          "0%": { transform: "translateY(100%) rotate(-1.5deg)" },
          "70%": { transform: "translateY(-0.6%) rotate(0.2deg)" },
          "100%": { transform: "translateY(0) rotate(0deg)" },
        },
        "sheet-out": { from: { transform: "translateY(0) rotate(0deg)" }, to: { transform: "translateY(105%) rotate(1.5deg)" } },
        "stub-in": { from: { transform: "translateY(110%)" }, to: { transform: "translateY(0)" } },
        "ink-in": { from: { opacity: "0", transform: "scale(0.85)" }, to: { opacity: "1", transform: "scale(1)" } },
      },
      animation: {
        "pen-stroke": "pen-stroke 280ms ease-out both",
        "stamp-in": "stamp-in 260ms cubic-bezier(.2,.9,.3,1.2) both",
        scan: "scan 1.6s cubic-bezier(.45,0,.55,1) infinite alternate",
        "print-line": "print-line 900ms steps(24) infinite",
        "print-in": "print-reveal 640ms steps(20, end) both, paper-feed 640ms cubic-bezier(.2,.8,.2,1) both",
        "print-panel": "print-reveal 320ms steps(10, end) both",
        "paper-out": "paper-out 300ms cubic-bezier(.55,0,.85,.35) both",
        "sheet-in": "sheet-in 380ms cubic-bezier(.2,.8,.2,1) both",
        "sheet-out": "sheet-out 240ms cubic-bezier(.4,0,1,1) both",
        "stub-in": "stub-in 320ms cubic-bezier(.2,.8,.2,1) both",
        "ink-in": "ink-in 180ms cubic-bezier(.2,.8,.2,1.3) both",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config
