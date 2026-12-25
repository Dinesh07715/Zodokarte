import type { Hours } from "@/features/settings/api";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** "18:30" → "6:30 pm" */
export const plainTime = (time: string) => new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "UTC" }).format(new Date(`1970-01-01T${time}Z`));

/** Neighbouring days with the same hours share a line: "Monday to Friday, 9:00 am to 6:00 pm". */
export function describeHours(hours: Hours): string[] {
  const groups: { from: number; to: number; text: string }[] = [];
  hours.forEach((day, i) => {
    const text = day ? `${plainTime(day.start)} to ${plainTime(day.end)}` : "closed";
    const last = groups.at(-1);
    if (last?.text === text) last.to = i;
    else groups.push({ from: i, to: i, text });
  });
  return groups.map(({ from, to, text }) => `${DAYS[from]}${to > from ? ` to ${DAYS[to]}` : ""}, ${text}`);
}

/** Hours on a calendar day (YYYY-MM-DD); null when closed. */
export const hoursOn = (hours: Hours, day: string) => hours[(new Date(day).getUTCDay() + 6) % 7] ?? null;
