import type { Refs } from './api';

/** Deadline rangi (H ustuni bo'yicha): Sozlamalar G:H */
export function deadlineColor(endTime: any, colors: Refs['colors'] | undefined, now = Date.now()): string | undefined {
  if (!endTime || !colors) return undefined;
  const t = new Date(endTime).getTime();
  if (isNaN(t)) return undefined;
  const diff = t - now, kun = 86400000;
  if (diff < 0) return colors.expired;
  if (diff <= 3600000) return colors.h1;
  if (diff <= kun) return colors.d1;
  if (diff <= 2 * kun) return colors.d2;
  if (diff <= 3 * kun) return colors.d3;
  return colors.d4;
}
export function textOn(bg?: string) {
  if (!bg) return undefined;
  const m = bg.replace('#', '');
  const r = parseInt(m.slice(0, 2), 16), g = parseInt(m.slice(2, 4), 16), b = parseInt(m.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 140 ? '#ffffff' : undefined;
}
