import { DetailBlock } from "@/components/details";
import { Amounts, Bar, ButtonBar, Card, Field, FieldsSkeleton, Lines, Pairs, Progress, SimpleRowsSkeleton, times, Title, widthOf } from "@/components/skeletons";

/** Placeholders in the layout of the admin pages. */

const StatusCard = () => (
  <div className="mb-10 max-w-3xl">
    <Card>
      <Field />
      <div className="flex flex-wrap gap-3">
        <ButtonBar className="w-40" />
        <ButtonBar className="w-36" />
      </div>
    </Card>
  </div>
);
const Contacts = () => <div className="mb-8 flex flex-wrap gap-3">{times(3, (i) => <ButtonBar key={i} className="w-28" />)}</div>;

/** A list in three columns, as of bookings, orders, customers and payments. */
export const RowsSkeleton = ({ count = 6 }: { count?: number }) => (
  <div className="divide-y divide-line">
    {times(count, (i) => (
      <div key={i} className="grid gap-x-6 gap-y-3 py-4 sm:grid-cols-[1.4fr_1.4fr_1fr]">
        <div className="space-y-2.5">
          <Bar className="h-5 w-full max-w-48" />
          <Bar className={widthOf(i)} />
        </div>
        <div className="space-y-2.5">
          <Bar className={widthOf(i + 1)} />
          <Bar className={widthOf(i + 2)} />
        </div>
        <div className="space-y-2.5">
          <Bar className="w-28" />
          <Bar className="w-20" />
        </div>
      </div>
    ))}
  </div>
);
export const BookingSkeleton = () => (
  <>
    <Bar className="mb-8 h-5 w-40" />
    <div className="mb-8 w-full max-w-80 space-y-3 rounded-md border-2 border-line bg-white p-3">
      <Bar className="w-full max-w-56" />
      <div className="flex gap-2">
        <Bar className="h-7 w-28" />
        <Bar className="h-7 w-28" />
      </div>
    </div>
    <StatusCard />
    <Contacts />
    <div className="grid gap-8 lg:grid-cols-2">
      <DetailBlock title="Progress">
        <Progress />
      </DetailBlock>
      <DetailBlock title="Event">
        <Bar className="mt-1 mb-4 h-5 w-full max-w-56" />
        <Lines count={2} />
        <div className="mt-4">
          <Lines count={2} />
        </div>
      </DetailBlock>
      <DetailBlock title="Menu">
        <Pairs count={5} />
      </DetailBlock>
      <DetailBlock title="Price">
        <Amounts />
      </DetailBlock>
    </div>
  </>
);

export const OrderSkeleton = () => (
  <>
    <Bar className="mb-8 h-5 w-40" />
    <StatusCard />
    <Contacts />
    <div className="grid gap-8 lg:grid-cols-2">
      <DetailBlock title="Progress">
        <Progress />
      </DetailBlock>
      <DetailBlock title="Delivery">
        <Lines count={4} />
      </DetailBlock>
      <DetailBlock title="Snacks">
        <SimpleRowsSkeleton count={3} />
      </DetailBlock>
      <DetailBlock title="Price">
        <Amounts count={2} />
      </DetailBlock>
    </div>
  </>
);

export const CustomerSkeleton = () => (
  <>
    <Title className="h-9 w-64" />
    <Contacts />
    <div className="grid gap-8 lg:grid-cols-2">
      <DetailBlock title="Profile">
        <Pairs count={4} />
      </DetailBlock>
      <DetailBlock title="Saved addresses">
        <Lines />
      </DetailBlock>
      <DetailBlock title="Bookings">
        <SimpleRowsSkeleton count={3} />
      </DetailBlock>
      <DetailBlock title="Snack orders">
        <SimpleRowsSkeleton count={3} />
      </DetailBlock>
    </div>
  </>
);

/** A payment or a callback request. */
export const RecordSkeleton = () => (
  <div className="max-w-3xl space-y-8">
    <div>
      <Title className="h-9 w-56" />
      <Bar className="w-32" />
    </div>
    <Pairs count={6} />
    <Card>
      <Field />
      <ButtonBar />
    </Card>
  </div>
);

/** The page of one menu or product. */
export const EditorSkeleton = () => (
  <>
    <Title className="h-9 w-72" />
    <Bar className="mb-8 w-56" />
    <Card>
      <div className="flex flex-wrap gap-3">
        <ButtonBar />
        <ButtonBar />
      </div>
    </Card>
    <div className="mt-10">
      <Title />
      <FieldsSkeleton count={6} />
    </div>
    <div className="mt-12">
      <Title />
      <SimpleRowsSkeleton count={3} withButton />
    </div>
  </>
);

export const DashboardSkeleton = () => (
  <>
    <div className="mb-12 grid gap-6 lg:grid-cols-2">
      <Card>
        <Title />
        <Lines count={3} />
      </Card>
      <div className="space-y-4 rounded-lg bg-green p-6 *:opacity-25">
        <Title />
        <Lines count={3} />
      </div>
    </div>
    <div className="mb-12 grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
      {times(4, (i) => (
        <div key={i} className="space-y-3 border-t border-line pt-3">
          <Bar className="w-3/4" />
          <Bar className="h-8 w-16" />
        </div>
      ))}
    </div>
    <div className="grid gap-12 lg:grid-cols-2">
      {["Upcoming bookings", "Recent activity"].map((title) => (
        <div key={title}>
          <h2 className="mb-3 text-2xl text-green">{title}</h2>
          <SimpleRowsSkeleton count={4} />
        </div>
      ))}
    </div>
  </>
);

export const DeliverySkeleton = () => (
  <div className="space-y-12">
    {["Catering delivery settings", "Snacks delivery settings"].map((title) => (
      <div key={title} className="overflow-hidden rounded-lg border-2 border-green">
        <p className="bg-green px-5 py-5 font-display text-2xl text-white sm:px-6">{title}</p>
        <div className="space-y-6 p-5 sm:p-6">
          <Title />
          <div className="grid gap-5 sm:grid-cols-3">{times(3, (i) => <Field key={i} />)}</div>
          <ButtonBar className="w-52" />
          <Field className="max-w-md" />
        </div>
      </div>
    ))}
  </div>
);

export const SettingsSkeleton = () => (
  <>
    <div className="grid gap-6 lg:grid-cols-2">
      {times(2, (i) => (
        <Card key={i}>
          <Title className="w-56" />
          <ButtonBar className="w-44" />
        </Card>
      ))}
    </div>
    <Title className="mt-12" />
    {times(5, (i) => (
      <div key={i} className="grid gap-x-8 gap-y-3 border-t border-line py-5 md:grid-cols-[1fr_1.2fr]">
        <div className="space-y-2.5">
          <Bar className="h-5 w-40" />
          <Bar className={widthOf(i)} />
        </div>
        <Bar className="h-12 w-full" />
      </div>
    ))}
  </>
);

const HEIGHTS = ["h-1/3", "h-2/3", "h-1/2", "h-5/6", "h-2/5", "h-3/4", "h-1/4"];
export const ReportsSkeleton = () => (
  <div className="space-y-12">
    <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
      {times(2, (i) => (
        <div key={i} className="space-y-3 border-t border-line pt-3">
          <Bar className="w-32" />
          <Bar className="h-8 w-16" />
          <Bar className={widthOf(i)} />
        </div>
      ))}
    </div>
    <div className="rounded-lg border border-line bg-white p-4 sm:p-6">
      <Title />
      <div className="flex h-56 items-end gap-2 border-b border-line">{times(14, (i) => <Bar key={i} className={`grow ${HEIGHTS[i % HEIGHTS.length]}`} />)}</div>
    </div>
    <div className="grid gap-12 *:min-w-0 xl:grid-cols-2">
      <SimpleRowsSkeleton count={3} />
      <SimpleRowsSkeleton count={3} />
    </div>
  </div>
);

export const CalendarSkeleton = () => (
  <div className="grid gap-12 *:min-w-0 xl:grid-cols-[1.5fr_1fr]">
    <div>
      <Title className="mx-auto" />
      <div className="grid grid-cols-7 gap-1">{times(35, (i) => <Bar key={i} className="h-16 w-full" />)}</div>
    </div>
    <Card>
      <Title />
      <Field />
      <Field />
    </Card>
  </div>
);

export const DailyMenuSkeleton = () => (
  <>
    <div className="mb-10 flex gap-2 overflow-hidden">{times(8, (i) => <Bar key={i} className="h-16 w-32 shrink-0" />)}</div>
    <DishesSkeleton />
  </>
);
/** Dishes to tick, course by course. */
export const DishesSkeleton = () => (
  <>
    <Title className="w-72" />
    <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
      {times(4, (i) => (
        <div key={i} className="space-y-4 border-t border-line pt-4">
          <Bar className="h-5 w-28" />
          <Lines count={4} />
        </div>
      ))}
    </div>
  </>
);
