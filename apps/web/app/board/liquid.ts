// The leading and trailing springs can cross on a reversal. Keep the outline
// continuous, and limit the wake to one more button even on a full-width jump.
export function liquidShape(front: number, tail: number, width: number, height: number) {
  const gap = front - tail;
  const stretch = Math.min(Math.abs(gap), width);
  const left = front - (gap > 0 ? stretch : 0);
  const w = width + stretch;
  if (stretch < .1 || width <= 0 || height <= 0) {
    return { left: front, width, clip: "none", shine: 50 };
  }

  const pull = stretch / width;
  const r = Math.min(width * .42, height * (.36 + pull * .12));
  const waist = height * .19 * pull;
  const mid = w / 2;
  const span = (mid - r) * .52;
  // A smooth waist between the two rounded ends. Tangents at the join
  // stay horizontal as the trailing end catches up.
  const path = [
    `M ${r} 0`,
    `C ${r+span} 0 ${mid-span} ${waist} ${mid} ${waist}`,
    `S ${w-r-span} 0 ${w-r} 0`,
    `Q ${w} 0 ${w} ${r} V ${height-r} Q ${w} ${height} ${w-r} ${height}`,
    `C ${w-r-span} ${height} ${mid+span} ${height-waist} ${mid} ${height-waist}`,
    `S ${r+span} ${height} ${r} ${height}`,
    `Q 0 ${height} 0 ${height-r} V ${r} Q 0 0 ${r} 0 Z`,
  ].join(" ");
  return { left, width: w, clip: `path("${path}")`, shine: 50 + Math.sign(gap) * pull * 30 };
}
