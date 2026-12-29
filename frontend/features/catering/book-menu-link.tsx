"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ButtonLink } from "@/components/button-link";
import { bookPath } from "@/lib/navigation";

const Book = ({ menu, event }: { menu: string; event?: string | null }) => <ButtonLink href={bookPath(menu, event)}>Book this menu</ButtonLink>;
const BookForEvent = ({ menu }: { menu: string }) => <Book menu={menu} event={useSearchParams().get("event")} />;

/** Takes along the kind of event the menu was found under. */
export const BookMenuLink = ({ menu }: { menu: string }) => (
  <Suspense fallback={<Book menu={menu} />}>
    <BookForEvent menu={menu} />
  </Suspense>
);
