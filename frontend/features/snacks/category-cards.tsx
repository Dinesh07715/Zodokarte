import { Cookie } from "lucide-react";
import type { StaticImageData } from "next/image";
import { CategoryCard, CategoryPhoto } from "@/components/category-card";
import { Section, TextLink } from "@/components/section";
import { LeafMeal } from "@/features/catering/leaf-meal";
import { getSettings } from "@/features/settings/api";
import { rupees } from "@/lib/format";
import { getProducts, getSnackCategories } from "./api";
import fried from "./category-photos/fried.jpg";
import traditional from "./category-photos/traditional.jpg";
import type { Product } from "./schemas";

/** Examples, for as long as the owner has no photo of their own. */
const EXAMPLES: Record<string, { src: StaticImageData; alt: string }> = {
  "fried-snacks": { src: fried, alt: "A bowl of fried vadas with lemon" },
  "traditional-andhra-snacks": { src: traditional, alt: "Lentil vadas on a banana leaf" },
};

/** The owner's photos are kept with those of the catering categories, which can have the same names. */
export const photoKey = (slug: string) => `snacks-${slug}`;

const summary = ({ name, fromPrice, packs, inStock }: Product) => `${name}, ${packs.length > 1 ? "from " : ""}${rupees(fromPrice)} for ${packs[0]}${inStock ? "" : " (out of stock)"}`;

/** One card for each snack category that has something in it, or nothing at all. */
export async function SnackCategories({ tone }: { tone?: "sand" }) {
  const [products, categories, { categoryPhotos }] = await Promise.all([getProducts(), getSnackCategories(), getSettings()]);
  const cards = categories
    .map(({ slug, name }) => {
      const contents = products.filter((product) => product.category === name);
      const own = categoryPhotos[photoKey(slug)] ?? contents.find(({ image }) => image)?.image?.url;
      return { slug, name, contents, photo: own ? { src: own, alt: "" } : EXAMPLES[slug], isExample: !own && slug in EXAMPLES };
    })
    .filter(({ contents }) => contents.length > 0);
  if (cards.length === 0) return null;
  return (
    <Section title="Snack categories" intro="Choose a kind of snack to see what we make." tone={tone}>
      <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(({ slug, name, contents, photo }) => (
          <CategoryCard
            key={slug}
            icon={Cookie}
            name={name}
            contents={contents.slice(0, 4).map((product) => ({ key: product.slug, text: summary(product) }))}
            href={`/snacks?category=${encodeURIComponent(slug)}#snacks-list`}
            link={<>See snacks<span className="sr-only"> in {name}</span></>}
            picture={photo ? <CategoryPhoto {...photo} /> : <LeafMeal dishes={contents.map(asStarter)} label="Drawing of snacks on a banana leaf" className="size-full" />}
          />
        ))}
      </ul>
      {cards.some(({ isExample }) => isExample) && (
        <p className="mt-6 text-muted">
          Some photos are examples, not our own food. <TextLink href="/photo-credits">Photo credits</TextLink>
        </p>
      )}
    </Section>
  );
}

const asStarter = ({ name }: Product) => ({ name, description: null, image: null, course: { slug: "starters", name: "Starters" }, rotatesDaily: false });
