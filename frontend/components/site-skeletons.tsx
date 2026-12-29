import { DetailBlock } from "./details";
import { Amounts, Bar, ButtonBar, Card, Field, FieldsSkeleton, Lines, Pairs, Progress, SimpleRowsSkeleton, times, Title, widthOf } from "./skeletons";

/** Placeholders in the layout of the customers' pages. */

/** Bookings or snack orders. */
export const OwnListSkeleton = () => (
  <div className="grid gap-4 md:grid-cols-2">
    {times(4, (i) => (
      <div key={i} className="space-y-3 rounded-lg border border-line bg-white p-5">
        <Bar className="w-28" />
        <Bar className="h-6 w-full max-w-56" />
        <Bar className={widthOf(i)} />
        <Bar className="w-24" />
      </div>
    ))}
  </div>
);

export const OwnBookingSkeleton = () => (
  <div className="space-y-10">
    <div>
      <h2 className="mb-4 text-2xl text-green">Payment details</h2>
      <div className="max-w-2xl">
        <Amounts count={3} />
      </div>
    </div>
    <div className="grid gap-8 lg:grid-cols-2">
      <DetailBlock title="Progress">
        <Progress />
      </DetailBlock>
      <DetailBlock title="Event">
        <Bar className="mt-1 mb-4 h-5 w-full max-w-56" />
        <Lines count={4} />
      </DetailBlock>
      <DetailBlock title="Menu">
        <Pairs count={5} />
      </DetailBlock>
      <DetailBlock title="Price">
        <Amounts />
      </DetailBlock>
    </div>
  </div>
);

export const OwnOrderSkeleton = () => (
  <div className="grid gap-8 lg:grid-cols-2">
    <DetailBlock title="Progress">
      <Progress />
    </DetailBlock>
    <DetailBlock title="Delivery">
      <Lines count={4} />
    </DetailBlock>
    <DetailBlock title="Snacks">
      <SimpleRowsSkeleton count={2} />
    </DetailBlock>
    <DetailBlock title="Price">
      <Amounts count={2} />
    </DetailBlock>
  </div>
);

export const CartSkeleton = () => (
  <div className="grid items-start gap-10 *:min-w-0 lg:grid-cols-[1.6fr_1fr]">
    <div className="divide-y divide-line border-y border-line">
      {times(2, (i) => (
        <div key={i} className="flex gap-4 py-5">
          <Bar className="size-20 h-20 shrink-0 rounded-md" />
          <div className="min-w-0 grow space-y-3">
            <div className="flex justify-between gap-6">
              <Bar className="h-6 w-full max-w-40" />
              <Bar className="h-6 w-16 shrink-0" />
            </div>
            <Bar className="w-32" />
            <ButtonBar className="w-36" />
          </div>
        </div>
      ))}
    </div>
    <Card>
      <Title />
      <Field />
      <Amounts />
      <ButtonBar className="w-full" />
    </Card>
  </div>
);

export const CheckoutSkeleton = () => (
  <div className="grid items-start gap-10 *:min-w-0 lg:grid-cols-[1.6fr_1fr]">
    <div className="lg:order-2">
      <Card>
        <Title />
        <Amounts count={2} />
      </Card>
    </div>
    <FieldsSkeleton count={6} />
  </div>
);

/** The first step of booking an event. */
export const EventFormSkeleton = () => (
  <div className="space-y-10">
    <div>
      <Title className="w-36" />
      <div className="grid gap-5 sm:grid-cols-2">{times(2, (i) => <Field key={i} />)}</div>
    </div>
    <div>
      <Title className="w-40" />
      <div className="grid gap-3 sm:grid-cols-3">{times(3, (i) => <Bar key={i} className="h-14" />)}</div>
    </div>
    <div>
      <Title className="w-52" />
      <FieldsSkeleton count={4} />
    </div>
  </div>
);
/** With the names of the steps above it. */
export const BookingFormSkeleton = () => (
  <>
    <div className="mb-8 flex flex-wrap gap-x-8 gap-y-3">{times(3, (i) => <Bar key={i} className="h-5 w-36" />)}</div>
    <Title className="mb-8 h-9 w-52" />
    <EventFormSkeleton />
  </>
);
/** The last step: everything on the left, what comes next on the right. */
export const ReviewSkeleton = () => (
  <div className="grid items-start gap-10 *:min-w-0 lg:grid-cols-[1.3fr_1fr]">
    <div className="space-y-6 rounded-lg border border-line bg-white p-6">
      <Title />
      <Pairs count={6} />
      <Amounts />
    </div>
    <Card>
      <Title />
      <Lines count={3} />
      <ButtonBar className="w-44" />
    </Card>
  </div>
);
/** One month of dates. */
export const MonthSkeleton = () => <div className="grid grid-cols-7 gap-1">{times(35, (i) => <Bar key={i} className="h-12 rounded-md" />)}</div>;

/** What to do with each dish of a menu. */
export const CustomiseSkeleton = () => (
  <div className="grid items-start gap-10 *:min-w-0 lg:grid-cols-[1.5fr_1fr]">
    <div>
      <Title className="w-64" />
      <SimpleRowsSkeleton count={6} withButton />
    </div>
    <Card>
      <Title className="w-56" />
      <Lines count={3} />
      <ButtonBar className="w-48" />
    </Card>
  </div>
);

export const ProductsSkeleton = () => (
  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
    {times(5, (i) => (
      <div key={i} className="rounded-lg border border-line bg-white p-2 sm:p-3">
        <Bar className="aspect-square h-auto" />
        <div className="space-y-3 pt-3">
          <Bar className="h-6 w-3/4" />
          <Bar className="w-1/2" />
          <Bar className="w-5/6" />
        </div>
      </div>
    ))}
  </div>
);

export const DayMenuSkeleton = () => (
  <>
    <Bar className="h-6 w-full max-w-56" />
    <div className="mt-4">
      {times(4, (i) => (
        <div key={i} className="grid gap-x-6 gap-y-2 border-t border-line py-4 sm:grid-cols-[12rem_1fr]">
          <Bar className="w-24" />
          <Bar className={`h-5 ${widthOf(i)}`} />
        </div>
      ))}
    </div>
  </>
);

/** One or two buttons to sign in with. */
export const SignInSkeleton = () => (
  <div className="max-w-md space-y-5">
    <ButtonBar className="w-full max-w-72" />
    <ButtonBar className="w-full max-w-72" />
  </div>
);
export const AddressesSkeleton = () => (
  <div className="grid gap-4 md:grid-cols-2">
    {times(2, (i) => (
      <div key={i} className="space-y-3 rounded-lg border border-line bg-white p-5">
        <Bar className="h-6 w-32" />
        <Lines count={3} />
        <ButtonBar className="w-20" />
      </div>
    ))}
  </div>
);
