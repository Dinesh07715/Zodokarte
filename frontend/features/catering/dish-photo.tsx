import Image from "next/image";
import type { Dish } from "./api";

/** A small picture beside the name, which says what it is. Nothing without a photograph. */
export const DishPhoto = ({ src }: { src?: string }) => src && <Image src={src} alt="" width={64} height={64} className="size-16 shrink-0 rounded-md object-cover" />;

/** Those dishes that have a photograph, larger. */
export function DishPhotos({ dishes }: { dishes: Dish[] }) {
  const pictured = dishes.filter((dish) => dish.image);
  if (pictured.length === 0) return null;
  return (
    <ul className="mb-10 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
      {pictured.map((dish) => (
        <li key={dish.name}>
          <div className="relative aspect-square overflow-hidden rounded-lg bg-sand">
            <Image src={dish.image!.url} alt="" fill sizes="(min-width: 1024px) 200px, (min-width: 640px) 33vw, 50vw" className="object-cover" />
          </div>
          <p className="mt-2 font-medium">{dish.name}</p>
        </li>
      ))}
    </ul>
  );
}
