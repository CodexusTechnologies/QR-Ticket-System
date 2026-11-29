/** Inclusive serial-number ranges, e.g. [100, 250]. Compact for large inventories. */
export type Range = [start: number, end: number];

/** Sorts and merges overlapping or touching ranges. */
export function normalizeRanges(ranges: Range[]): Range[] {
  const sorted = ranges
    .map(([a, b]): Range => (a <= b ? [a, b] : [b, a]))
    .sort((x, y) => x[0] - y[0]);
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1] + 1) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

export function rangesFromSerials(serials: Iterable<number>): Range[] {
  return normalizeRanges([...serials].map((s): Range => [s, s]));
}

/** Binary search; ranges must be normalized. */
export function inRanges(ranges: Range[], serial: number): boolean {
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [start, end] = ranges[mid];
    if (serial < start) hi = mid - 1;
    else if (serial > end) lo = mid + 1;
    else return true;
  }
  return false;
}
