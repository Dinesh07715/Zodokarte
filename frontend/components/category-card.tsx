import { ArrowRight, type LucideIcon } from "lucide-react";
import Image, { type ImageProps } from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

export function CategoryPhoto(photo: Pick<ImageProps, "src" | "alt">) {
  return <Image {...photo} alt={photo.alt} fill sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw" className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none" />;
}

interface Props {
  icon: LucideIcon;
  name: string;
  text?: string;
  /** Some of what is in it. */
  contents?: { key: string; text: string }[];
  href: string;
  link: ReactNode;
  picture: ReactNode;
  isWide?: boolean;
}

export function CategoryCard({ icon: Icon, name, text, contents, href, link, picture, isWide }: Props) {
  return (
    <li className={`group relative flex flex-col overflow-hidden rounded-lg border border-line bg-white ${isWide ? "sm:col-span-full sm:flex-row" : ""}`}>
      <div className={`relative aspect-[2/1] overflow-hidden bg-sand ${isWide ? "sm:w-1/2 sm:shrink-0" : ""}`}>
        {picture}
        <span className="absolute top-4 left-4 grid size-12 place-items-center rounded-md bg-green text-white">
          <Icon aria-hidden />
        </span>
      </div>
      <div className={`flex grow flex-col p-6 ${isWide ? "sm:justify-center sm:p-8" : ""}`}>
        <h3 className="text-2xl text-green">{name}</h3>
        {text && <p className="mt-2">{text}</p>}
        {contents && (
          <ul className="mt-4 list-disc space-y-1 pl-5 text-muted marker:text-terracotta">
            {contents.map(({ key, text }) => (
              <li key={key}>{text}</li>
            ))}
          </ul>
        )}
        <div className={isWide ? "mt-6" : "mt-auto pt-6"}>
          {/* The whole card can be tapped. */}
          <Link href={href} className="flex min-h-12 items-center justify-center gap-2 rounded-md bg-green px-5 font-semibold text-white after:absolute after:inset-0 group-hover:bg-charcoal">
            <span>{link}</span> <ArrowRight aria-hidden size={18} />
          </Link>
        </div>
      </div>
    </li>
  );
}
