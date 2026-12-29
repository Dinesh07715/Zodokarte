import { connection } from "next/server";
import { Suspense } from "react";
import { LoadingArea } from "@/components/loading";
import { RefreshButton } from "@/components/refresh-button";
import { DayMenuSkeleton } from "@/components/site-skeletons";
import { longDate } from "@/lib/format";
import { byCourse, getTodaysMenu } from "./api";
import { DishPhoto } from "./dish-photo";

/** Loaded per visit, so a page cached yesterday never shows yesterday's food. */
export function TodaysMenu() {
  return (
    <div className="min-h-32 rounded-lg border border-line bg-white p-6 sm:p-8">
      <Suspense fallback={<LoadingArea label="today's menu"><DayMenuSkeleton /></LoadingArea>}>
        <Dishes />
      </Suspense>
    </div>
  );
}

async function Dishes() {
  await connection();
  const today = await getTodaysMenu().catch((error: unknown) => {
    console.error("Could not load today's menu", error);
    return null;
  });
  if (!today) {
    return (
      <div role="alert" className="space-y-4">
        <p className="text-lg">Today&apos;s menu could not be loaded. Please try again.</p>
        <RefreshButton />
      </div>
    );
  }

  const { date, isPublished, note, dishes } = today;
  return (
    <>
      <p className="font-display text-xl text-terracotta">
        <time dateTime={date}>{longDate(date)}</time>
      </p>
      {!isPublished || dishes.length === 0 ? (
        <p className="mt-3 text-lg">The kitchen has not posted today&apos;s dishes yet. Please check back a little later.</p>
      ) : (
        <>
          <dl className="mt-4">
            {byCourse(dishes).map((course) => (
              <div key={course.name} className="grid gap-x-6 border-t border-line py-3 sm:grid-cols-[12rem_1fr]">
                <dt className="text-muted">{course.name}</dt>
                {course.dishes.map((dish) => (
                  <dd key={dish.name} className="flex items-center gap-3 py-0.5 text-lg font-medium sm:col-start-2">
                    <DishPhoto src={dish.image?.url} />
                    <span>{dish.isAvailable ? dish.name : <><s>{dish.name}</s> <span className="font-normal text-muted">(finished for today)</span></>}</span>
                  </dd>
                ))}
              </div>
            ))}
          </dl>
          {note && <p className="mt-4 border-t border-line pt-4">{note}</p>}
        </>
      )}
    </>
  );
}
