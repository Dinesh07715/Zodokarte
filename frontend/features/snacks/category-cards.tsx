import { Cookie } from "lucide-react";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { TextLink } from "@/components/section";
import { getSettings } from "@/features/settings/api";
import { getProducts, getSnackCategories } from "./api";
import { ALL_SNACKS_PHOTO, examplePhoto } from "./example-photos";
import { ALL_SNACKS, photoKey } from "./photo-keys";

interface Circle {
  key: string;
  name: string;
  href: string;
  own?: string;
  example?: StaticImageData;
}

/** A round picture for each snack category, after one for all snacks. A category without snacks is there once the owner gave it a photo. */
export async function SnackCategories({ tone }: { tone?: "sand" }) {
  const [products, categories, { categoryPhotos }] = await Promise.all([getProducts(), getSnackCategories(), getSettings()]);
  const filled = categories.map((category) => ({ ...category, products: products.filter((product) => product.category === category.name) })).filter((category) => category.products.length > 0 || categoryPhotos[photoKey(category.slug)]);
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
    <section className={`py-6 text-center sm:py-8 ${tone === "sand" ? "bg-sand" : ""}`}>
      <div className="container-page">
      <h2 className="mb-4 text-2xl text-green sm:text-3xl">Snack categories</h2>
      <ul className="flex flex-wrap justify-center gap-y-4">
        {circles.map((circle) => (
          <li key={circle.key} className="w-1/3 px-1 sm:w-32">
            <Link href={circle.href} className="group flex flex-col items-center gap-2 rounded-lg text-center text-base leading-tight font-semibold text-green hover:underline">
              <span className="relative block aspect-square w-full max-w-19 sm:max-w-22 overflow-hidden rounded-full border border-line bg-white">
                <Picture {...circle} />
              </span>
              {circle.name}
            </Link>
          </li>
        ))}
      </ul>
      {circles.some(({ own, example }) => !own && example) && (
        <p className="mt-4 text-sm text-muted">
          Some photos are examples, not our own food. <TextLink href="/photo-credits">Photo credits</TextLink>
        </p>
      )}
      </div>
    </section>
  );
}

function Picture({ own, example }: Circle) {
  const src = own ?? example;
  // The name below says what it is.
  if (src) return <Image src={src} alt="" fill sizes="88px" className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none" />;
  return (
    <span className="grid size-full place-items-center bg-green text-white">
      <Cookie aria-hidden className="size-1/3" />
    </span>
  );
}
