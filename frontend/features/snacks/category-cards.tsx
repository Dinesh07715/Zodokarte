import { Cookie } from "lucide-react";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { Section, TextLink } from "@/components/section";
import { getSettings } from "@/features/settings/api";
import { getProducts, getSnackCategories } from "./api";
import { ALL_SNACKS_PHOTO, examplePhoto } from "./example-photos";

/** The owner's photos are kept with those of the catering categories, which can have the same names. */
export const photoKey = (slug: string) => `snacks-${slug}`;
/** The picture for all snacks. No category has this slug, as it has a capital letter. */
export const ALL_SNACKS = { key: photoKey("All"), name: "Shop All" };

interface Circle {
  key: string;
  name: string;
  href: string;
  own?: string;
  example?: StaticImageData;
}

/** A round picture for each snack category that has something in it, after one for all snacks. */
export async function SnackCategories({ tone }: { tone?: "sand" }) {
  const [products, categories, { categoryPhotos }] = await Promise.all([getProducts(), getSnackCategories(), getSettings()]);
  const filled = categories.map((category) => ({ ...category, products: products.filter((product) => product.category === category.name) })).filter((category) => category.products.length > 0);
  if (filled.length === 0) return null;
  const circles: Circle[] = [
    { ...ALL_SNACKS, href: "/snacks#snacks-list", own: categoryPhotos[ALL_SNACKS.key], example: ALL_SNACKS_PHOTO },
    ...filled.map(({ slug, name, products }) => ({
      key: photoKey(slug),
      name,
      href: `/snacks?category=${encodeURIComponent(slug)}#snacks-list`,
      own: categoryPhotos[photoKey(slug)] ?? products.find(({ image }) => image)?.image?.url,
      example: examplePhoto(name),
    })),
  ];
  return (
    <Section title="Snack categories" tone={tone}>
      <ul className="grid grid-cols-3 gap-x-4 gap-y-8 sm:grid-cols-4 sm:gap-x-8 lg:grid-cols-6">
        {circles.map((circle) => (
          <li key={circle.key}>
            <Link href={circle.href} className="group flex flex-col items-center gap-3 rounded-lg text-center text-lg leading-snug font-semibold text-green hover:underline">
              <span className="relative block aspect-square w-full max-w-40 overflow-hidden rounded-full border border-line bg-white">
                <Picture {...circle} />
              </span>
              {circle.name}
            </Link>
          </li>
        ))}
      </ul>
      {circles.some(({ own, example }) => !own && example) && (
        <p className="mt-10 text-muted">
          Some photos are examples, not our own food. <TextLink href="/photo-credits">Photo credits</TextLink>
        </p>
      )}
    </Section>
  );
}

function Picture({ own, example }: Circle) {
  const src = own ?? example;
  // The name below says what it is.
  if (src) return <Image src={src} alt="" fill sizes="160px" className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none" />;
  return (
    <span className="grid size-full place-items-center bg-green text-white">
      <Cookie aria-hidden className="size-1/3" />
    </span>
  );
}
