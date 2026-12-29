/** The owner's photos are kept with those of the catering categories, which can have the same names. The API uses the same key. */
export const photoKey = (slug: string) => `snacks-${slug}`;
/** The picture for all snacks. No category has this slug, as it has a capital letter. */
export const ALL_SNACKS = { key: photoKey("All"), name: "Shop All" };
