import Image from "next/image";
import Link from "next/link";
import { getSnackCategories, getProducts } from "@/features/snacks/api";
import type { Dish } from "./api";
import { getCategories, type Category } from "./categories";
import { PlateIcon } from "./leaf-meal";

const photoOf = ({ dishes, menus }: Category) => (dishes.length > 0 ? dishes : menus).find((one) => one.image)?.image;
/** Snacks have no courses. They are drawn as what they mostly are: fried. */
const SNACK: Dish = { name: "Snack", description: null, image: null, course: { slug: "starters", name: "" }, rotatesDaily: false };

/** One round picture for each category, which leads to its menus or snacks. */
export async function CategoryRow({ current }: { current?: string }) {
  const [categories, snackCategories, snacks] = await Promise.all([getCategories(), getSnackCategories(), getProducts()]);
  const tiles = [
    { href: "/catering", name: "All menus", photo: undefined, dishes: categories.flatMap((c) => c.dishes.slice(0, 1)).filter((d) => ["rice", "curries", "sweets"].includes(d.course.slug)) },
    ...categories.map((c) => ({ href: `/categories/${c.slug}`, name: c.name, photo: photoOf(c), dishes: c.dishes.length > 0 ? c.dishes.slice(0, 1) : (c.menus[0]?.dishes ?? []) })),
    ...snackCategories
      .filter((c) => snacks.some((s) => s.category === c.name))
      .map((c) => ({ href: `/snacks?category=${encodeURIComponent(c.slug)}`, name: c.name, photo: snacks.find((s) => s.category === c.name && s.image)?.image, dishes: [SNACK] })),
    { href: "/catering/make-your-own", name: "Make your own menu", photo: undefined, dishes: [], isNew: true },
  ];
  return (
    <nav aria-label="Categories">
      <ul className="flex flex-wrap justify-center gap-x-3 gap-y-8 sm:gap-x-6">
        {tiles.map(({ href, name, photo, dishes, ...rest }, i) => (
          <li key={href} className="w-[calc((100%-1.5rem)/3)] sm:w-32">
            <Link href={href} aria-current={href === current ? "page" : undefined} className="group flex flex-col items-center gap-3 rounded-lg text-center font-medium hover:text-terracotta aria-[current=page]:text-terracotta aria-[current=page]:underline aria-[current=page]:underline-offset-4">
              <span className="block size-24 transition-transform duration-200 group-hover:-translate-y-1 motion-reduce:transition-none sm:size-28">
                {photo ? (
                  <span className="relative block size-full overflow-hidden rounded-full">
                    <Image src={photo.url} alt="" fill sizes="112px" className="object-cover" />
                  </span>
                ) : (
                  <PlateIcon dishes={dishes} tone={i} {...rest} />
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
