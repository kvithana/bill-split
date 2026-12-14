/** The retro 80s palette: one bright colour per person, used on everything they claim. */
export const retroHighContrastPalette = [
  "#FF4242", // Bright Red
  "#00B4A6", // Deep Turquoise
  "#0096C7", // Strong Sky Blue
  "#FFB800", // Golden Yellow
  "#8338EC", // Rich Purple
  "#FF7043", // Deep Coral
  "#198754", // Forest Green
  "#2271B3", // Royal Blue
  "#D62828", // Dark Crimson
  "#2A9D8F", // Dark Mint
  "#F05E23", // Burnt Orange
  "#087F8C", // Deep Teal
]

export const getColorForPerson = (index: number): string => retroHighContrastPalette[index % retroHighContrastPalette.length]

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Ink or white, whichever reads better on this colour. */
export function textOn(hex: string): string {
  const l = luminance(hex)
  const onWhite = 1.05 / (l + 0.05)
  const onInk = (l + 0.05) / (luminance("#1b1a18") + 0.05)
  return onWhite >= onInk ? "#ffffff" : "#1b1a18"
}
