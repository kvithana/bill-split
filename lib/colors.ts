/**
 * Pen inks: each person "writes" on the receipt in their own colour. Every ink keeps at
 * least 4.5:1 contrast on the paper colour (#fdfbf5) so handwriting stays legible.
 */
export const penInks = [
  "#1d3fae", // ballpoint blue
  "#b3261e", // red
  "#1f6b3a", // green
  "#6b2fa0", // purple
  "#99480a", // rust
  "#0f6467", // teal
  "#a1195b", // magenta
  "#4a5a12", // olive
  "#7a4a1f", // brown
  "#3b4a63", // slate
]

export const getColorForPerson = (index: number): string => penInks[index % penInks.length]
