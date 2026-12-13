import type { Config } from "tailwindcss"

const rgb = (name: string) => `rgb(var(--${name}) / <alpha-value>)`

export default {
  darkMode: "media",
  content: ["./components/**/*.{js,ts,jsx,tsx,mdx}", "./app/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        // Product palette (see app/globals.css)
        page: rgb("page"),
        ink: rgb("ink"),
        subtle: rgb("subtle"),
        line: rgb("line"),
        zone: rgb("zone"),
        brand: { DEFAULT: rgb("brand"), text: rgb("brand-text"), strip: rgb("strip") },
        danger: { DEFAULT: rgb("danger"), text: rgb("danger-text") },
        // shadcn/ui names, mapped onto the palette
        background: rgb("page"),
        foreground: rgb("ink"),
        card: { DEFAULT: rgb("page"), foreground: rgb("ink") },
        popover: { DEFAULT: rgb("page"), foreground: rgb("ink") },
        primary: { DEFAULT: rgb("brand"), foreground: "rgb(255 255 255 / <alpha-value>)" },
        secondary: { DEFAULT: rgb("zone"), foreground: rgb("ink") },
        muted: { DEFAULT: rgb("zone"), foreground: rgb("subtle") },
        accent: { DEFAULT: rgb("zone"), foreground: rgb("ink") },
        destructive: { DEFAULT: rgb("danger"), foreground: "rgb(255 255 255 / <alpha-value>)" },
        border: rgb("line"),
        input: rgb("line"),
        ring: rgb("brand"),
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        display: ["var(--font-display)", "var(--font-sans)", "system-ui", "sans-serif"],
      },
      fontSize: {
        // Nothing smaller than 13px anywhere in the product.
        xs: ["0.8125rem", { lineHeight: "1.15rem" }],
      },
      borderRadius: {
        lg: "0.75rem",
        md: "0.5rem",
        sm: "0.375rem",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config
