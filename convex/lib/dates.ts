export const today = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

export function isIsoDate(value: string) {
  const time = Date.parse(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(time) && today(time) === value;
}

/** Inclusive date ranges. */
export const overlaps = (aStart: string, aEnd: string, bStart: string, bEnd: string) =>
  aStart <= bEnd && bStart <= aEnd;
