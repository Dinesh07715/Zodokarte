import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { TextLink } from "@/components/section";
import { rupees } from "@/lib/format";
import { getSettings } from "@/features/settings/api";
import { getCategories } from "./categories";
import { eventPhoto, type CateredEvent } from "./events";

/** One card for each kind of event, which leads to the menus that suit it. */
export async function EventCards({ except }: { except?: string }) {
  const [all, { categoryPhotos }] = await Promise.all([getCategories(), getSettings()]);
  const categories = all.filter((c): c is typeof c & { event: CateredEvent } => !!c.event && c.slug !== except);
  return (
    <>
      <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map(({ slug, event, menus }) => {
          const Icon = event.icon;
          const { src, alt } = eventPhoto(event, categoryPhotos);
          return (
            <li key={slug} className="group relative flex flex-col overflow-hidden rounded-lg border border-line bg-white">
              <div className="relative aspect-[2/1] overflow-hidden bg-sand">
                <Image src={src} alt={alt} fill sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw" className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none" />
                <span className="absolute top-4 left-4 grid size-12 place-items-center rounded-md bg-green text-white">
                  <Icon aria-hidden />
                </span>
              </div>
              <div className="flex grow flex-col p-6">
                <h3 className="text-2xl text-green">{event.name}</h3>
                <p className="mt-2">{event.text}</p>
                <ul className="mt-4 mb-6 list-disc space-y-1 pl-5 text-muted marker:text-terracotta">
                  {menus.slice(0, 4).map((menu) => (
                    <li key={menu.slug}>
                      {menu.name}, {rupees(menu.pricePerPerson)} per person
                    </li>
                  ))}
                </ul>
                {/* The whole card can be tapped. */}
                <Link href={`/categories/${slug}`} className="mt-auto flex min-h-12 items-center justify-center gap-2 rounded-md bg-green px-5 font-semibold text-white after:absolute after:inset-0 group-hover:bg-charcoal">
                  See menus<span className="sr-only"> for {event.name.toLowerCase()}</span> <ArrowRight aria-hidden size={18} />
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
      {categories.some(({ slug }) => !categoryPhotos[slug]) && (
        <p className="mt-6 text-muted">
          Some photos are examples, not our own events. <TextLink href="/photo-credits">Photo credits</TextLink>
        </p>
      )}
    </>
  );
}
