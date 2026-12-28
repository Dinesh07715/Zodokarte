import Image from "next/image";
import Link from "next/link";
import { getCategoryTiles } from "./category-tiles";
import { PlateIcon } from "./leaf-meal";

/** One round picture for each category that is not an event, which leads to its menus or snacks. */
export async function CategoryRow({ current }: { current?: string }) {
  return (
    <nav aria-label="Categories">
      <ul className="flex flex-wrap justify-center gap-x-3 gap-y-8 sm:gap-x-6">
        {(await getCategoryTiles()).map(({ key, href, name, photoUrl, dishes, isNew }, i) => (
          <li key={key} className="w-[calc((100%-1.5rem)/3)] sm:w-32">
            <Link href={href} aria-current={href === current ? "page" : undefined} className="group flex flex-col items-center gap-3 rounded-lg text-center font-medium hover:text-terracotta aria-[current=page]:text-terracotta aria-[current=page]:underline aria-[current=page]:underline-offset-4">
              <span className="block size-24 transition-transform duration-200 group-hover:-translate-y-1 motion-reduce:transition-none sm:size-28">
                {photoUrl ? (
                  <span className="relative block size-full overflow-hidden rounded-full bg-sand">
                    <Image src={photoUrl} alt="" fill sizes="112px" className="object-cover" />
                  </span>
                ) : (
                  <PlateIcon dishes={dishes} tone={i} isNew={isNew} />
                )}
              </span>
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
