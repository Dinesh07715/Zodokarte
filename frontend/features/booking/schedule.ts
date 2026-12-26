import type { ScheduleInput } from "./api";

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const clock = (value: number) => `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;

/** Every half hour from the first time to the last, which is always among them. */
export function timesBetween(first: string, last: string): string[] {
  const times: string[] = [];
  for (let at = minutes(first); at < minutes(last); at += 30) times.push(clock(at));
  return [...times, last];
}

/** The same rules as the API's `scheduleProblem`, said beside the field that has to change. */
export function scheduleErrors({ eventStart, delivery, serving, setup }: Partial<ScheduleInput>): Partial<Record<keyof ScheduleInput, string>> {
  if (!serving) return {};
  return {
    ...(delivery && serving < delivery ? { serving: "The food cannot be served before it is delivered." } : eventStart && serving < eventStart ? { serving: "The food cannot be served before the event starts." } : {}),
    ...(setup && setup > serving && { setup: "Setting up has to come before the food is served." }),
  };
}
