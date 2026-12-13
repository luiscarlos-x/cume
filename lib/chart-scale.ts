// All values, including axis limits, use cents.
export function chartScale(values: number[], bars = false) {
  const low = bars ? 0 : Math.min(...values);
  const high = Math.max(...values);
  const padding = bars ? 0 : Math.max(1, (high - low) * 0.1, Math.max(Math.abs(low), Math.abs(high)) * 0.025);
  const lo = bars ? 0 : low - padding,
    hi = high + padding;
  const raw = Math.max(1, (hi - lo) / 3);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = Math.ceil(([1, 2, 2.5, 5, 10].find((n) => n * power >= raw) ?? 10) * power);
  const min = Math.floor(lo / step) * step;
  const max = Math.max(min + step, Math.ceil(hi / step) * step);
  return {
    ticks: Array.from({ length: 1 + (max - min) / step }, (_, i) => min + i * step),
    position: (value: number) => (max - value) / (max - min),
  };
}
