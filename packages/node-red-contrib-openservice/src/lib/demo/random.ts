/** Small helpers for the demo simulations — randomness and wall-clock time. */

export const DAY_MS = 24 * 60 * 60 * 1000;
export const DEMO_TIMEZONE = "Europe/Berlin";

/** `true` with probability `percent` (0–100). */
export function chance(percent: number, random = Math.random): boolean {
  return random() * 100 < percent;
}

/** One entry of a list, uniformly. */
export function pick<T>(
  list: readonly T[],
  random = Math.random,
): T | undefined {
  if (list.length === 0) return undefined;
  return list[Math.floor(random() * list.length)];
}

/** One entry, drawn by `weight`. */
export function pickWeighted<T extends { weight: number }>(
  list: readonly T[],
  random = Math.random,
): T | undefined {
  const total = list.reduce((sum, entry) => sum + Math.max(0, entry.weight), 0);
  if (total <= 0) return undefined;
  let roll = random() * total;
  for (const entry of list) {
    roll -= Math.max(0, entry.weight);
    if (roll < 0) return entry;
  }
  return list[list.length - 1];
}

/** An integer in `[min, max]`. */
export function between(min: number, max: number, random = Math.random) {
  return Math.round(min + random() * (max - min));
}

/** Weekday (0 = Sunday) and hour of `date` in Berlin wall time. */
export function berlinClock(date: Date): { weekday: number; hour: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: DEMO_TIMEZONE,
    weekday: "short",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(date);
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
    parts.find((part) => part.type === "weekday")?.value ?? "",
  );
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  return { weekday, hour };
}

/** Monday to Friday, 06:00–22:00 Berlin — when a maintenance team works. */
export function isWorkingTime(date = new Date()): boolean {
  const { weekday, hour } = berlinClock(date);
  return weekday >= 1 && weekday <= 5 && hour >= 6 && hour < 22;
}

/**
 * `days` from `from` at `hour` o'clock Berlin wall time, as an ISO string with
 * the offset in force on that day — the shape the plan editor writes, so the
 * plan keeps its wall time across daylight saving.
 */
export function berlinIso(from: Date, days: number, hour: number): string {
  const day = new Date(from.getTime() + days * DAY_MS);
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: DEMO_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(day);
  // Noon UTC of that day is safely away from both DST switches.
  const offsetName =
    new Intl.DateTimeFormat("en-US", {
      timeZone: DEMO_TIMEZONE,
      timeZoneName: "longOffset",
    })
      .formatToParts(new Date(`${ymd}T12:00:00Z`))
      .find((part) => part.type === "timeZoneName")?.value ?? "GMT+01:00";
  const offset =
    offsetName === "GMT" ? "+00:00" : offsetName.replace("GMT", "");
  return `${ymd}T${String(hour).padStart(2, "0")}:00:00${offset}`;
}
