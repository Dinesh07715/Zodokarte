import Image from "next/image";
import Link from "next/link";
import { ButtonLink } from "@/components/button-link";
import { JsonLd } from "@/components/json-ld";
import { Section, TextLink } from "@/components/section";
import { byCourse, getDishes, getMenus, getPopularDishes, type Dish, type Menu } from "@/features/catering/api";
import { getCategories, isMenuCategory } from "@/features/catering/categories";
import { EventCards, MenuCategoryCards } from "@/features/catering/category-cards";
import { LeafMeal } from "@/features/catering/leaf-meal";
import { MenuGrid } from "@/features/catering/menu-card";
import { TodaysMenu } from "@/features/catering/todays-menu";
import { Offers } from "@/features/home/offers";
import { Reviews } from "@/features/home/reviews";
import { ContactButtons } from "@/features/contact/contact-buttons";
import { getSettings, type Settings } from "@/features/settings/api";
import { getDeliveryZones, getProducts } from "@/features/snacks/api";
import { DeliveryBands } from "@/features/snacks/delivery-bands";
import { SnackCategories } from "@/features/snacks/category-cards";
import { ProductGrid } from "@/features/snacks/product-grid";
import { KITCHEN, SITE_NAME } from "@/lib/brand";
import { businessData, websiteData } from "@/lib/business-data";
import { rupees } from "@/lib/format";
import { pageMetadata } from "@/lib/metadata";

const TITLE = `${SITE_NAME} | South Indian catering in Hyderabad`;

export const metadata = {
  ...pageMetadata(
    "/",
    TITLE,
    "Home-style South Indian vegetarian catering in Hyderabad for weddings, house-warmings and office lunches, plus traditional snacks.",
  ),
  title: { absolute: TITLE },
};

export default async function HomePage() {
  const [settings, featured, allMenus, zones, products, allProducts, categories] = await Promise.all([
    getSettings(),
    getMenus({ featured: true }),
    getMenus(),
    getDeliveryZones(),
    getProducts({ featured: true }),
    getProducts(),
    getCategories(),
  ]);
  // Every menu on sale, those the owner has marked first.
  const menus = [...featured, ...allMenus.filter(({ slug }) => !featured.some((marked) => marked.slug === slug))];
  const menu = featured.at(-1) ?? menus[0];
  return (
    <>
      <Offers offers={settings.offers} />
      <JsonLd data={businessData(settings)} />
      <JsonLd data={websiteData(settings)} />
      <Hero settings={settings} menu={menu} dishes={menu ? menu.dishes : byCourse(await getDishes()).flatMap(({ dishes }) => dishes.slice(0, 2)).slice(0, 12)} />
      <Reviews />

      <Section title="Events" intro="Choose your event to see its menus, or make your own menu." tone="sand">
        <EventCards />
      </Section>
      {menus.length > 0 && (
        <Section
          title="Popular catering menus"
          intro="Fully vegetarian, cooked the morning of your event and delivered hot."
          link={{ href: "/catering", label: "See every menu" }}
        >
          <MenuGrid menus={menus} />
        </Section>
      )}
      {categories.some(isMenuCategory) && (
        <Section title="Menu categories">
          <MenuCategoryCards />
        </Section>
      )}
      <SnackCategories tone="sand" />

      {settings.showTodaysMenu && <Section title="Today's kitchen menu" intro="The dal, curry and sambar change every day." tone="sand" link={{ href: "/today-menu", label: "Today's menu page" }}>
        <TodaysMenu />
      </Section>}

      <HowItWorks settings={settings} />

      <Section
        title="Snacks, sent as far as they stay good"
        intro={allProducts.length > 0 ? "What we can send depends on how far you are from our kitchen." : "What we can send depends on how far you are from our kitchen. Our online snacks list is on its way."}
        tone="green"
      >
        {products.length > 0 && <div className="mb-14"><ProductGrid products={products} /></div>}
        <DeliveryBands zones={zones} />
        <ButtonLink href="/snacks" variant="light" className="mt-10">
          Explore Snacks
        </ButtonLink>
      </Section>

      <PopularDishes />
      <WhyUs settings={settings} />
      <Section title="Already ordered?" intro="Sign in, and see how far your orders and bookings have come. No order number needed." tone="sand" link={{ href: "/track", label: "Track your order" }} />
      <TalkToUs settings={settings} />
    </>
  );
}

/** `dishes` lie on the leaf: those of the menu or, while none is on sale, of the kitchen. */
function Hero({ settings, menu, dishes }: { settings: Settings; menu?: Menu; dishes: Dish[] }) {
  const facts = [
    ["Starting at", `${rupees(settings.startingPrice)} per plate`],
    ["We cater for", `${settings.minGuests}–${settings.maxGuests} guests`],
    ["Notice needed", `${settings.noticeHours} hours`],
  ];
  return (
    <section className="overflow-hidden">
      <div className="container-page grid items-center gap-12 py-12 sm:py-16 lg:grid-cols-[1fr_1.05fr] lg:py-24">
        <div>
          <h1 className="text-4xl text-green sm:text-[3.5rem]">Authentic South Indian Flavours for Every Celebration</h1>
          <p className="mt-3 font-display text-2xl text-terracotta">by {KITCHEN}</p>
          <p className="mt-5 max-w-md text-xl">{settings.tagline}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/catering">Explore Catering</ButtonLink>
            <ButtonLink href="/snacks" variant="secondary">
              Order Snacks
            </ButtonLink>
          </div>
          <dl className="mt-10 flex flex-wrap gap-x-10 gap-y-4">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted">{label}</dt>
                <dd className="text-lg font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        {settings.heroImage ? (
          <div className="relative aspect-[4/3] overflow-hidden rounded-lg">
            <Image src={settings.heroImage.url} alt={settings.heroImage.alt} fill preload sizes="(min-width: 1024px) 560px, 100vw" className="object-cover" />
          </div>
        ) : (
          dishes.length > 0 && (
            // The cut end of the leaf runs off the edge of the screen.
            <figure className="-mr-5 sm:-mr-8 lg:mr-[calc(-50vw+min(50vw,36rem)-2rem)]">
              <LeafMeal dishes={dishes} label={menu ? `Drawing of the ${menu.name} served on a banana leaf` : "Drawing of a meal served on a banana leaf"} className="w-full" />
              {menu && (
                <figcaption className="mt-3 pr-5 lg:pl-16">
                  On the leaf:{" "}
                  <Link href={`/catering/${menu.slug}`} className="font-semibold text-terracotta underline underline-offset-4">
                    {menu.name}
                  </Link>
                  , {rupees(menu.pricePerPerson)} per person
                </figcaption>
              )}
            </figure>
          )
        )}
      </div>
    </section>
  );
}

function HowItWorks({ settings: { noticeHours } }: { settings: Settings }) {
  const steps = [
    ["Select Event Date", `Choose the meal and the day, at least ${noticeHours} hours ahead.`],
    ["Choose Your Menu", "Pick a set menu, or make your own and we tell you the price."],
    ["Confirm and Pay", "Check your order, choose when it is delivered, and pay the full amount."],
  ];
  return (
    <Section title="Booking takes three steps">
      <ol className="grid gap-8 md:grid-cols-3">
        {steps.map(([title, text], i) => (
          <li key={title} className="flex gap-4">
            <span aria-hidden className="font-display text-5xl leading-none text-terracotta">{i + 1}</span>
            <div>
              <h3 className="text-xl text-green">{title}</h3>
              <p className="mt-2">{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <ButtonLink href="/catering/book" className="mt-10">Book an Event</ButtonLink>
    </Section>
  );
}

async function PopularDishes() {
  const dishes = await getPopularDishes();
  if (dishes.length === 0) return null;
  return (
    <Section title="Popular dishes" tone="sand">
      <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
        {dishes.map((dish) => (
          <li key={dish.name}>
            {dish.image && (
              <div className="relative mb-3 aspect-square overflow-hidden rounded-lg">
                <Image src={dish.image.url} alt={dish.image.alt} fill sizes="(min-width: 1024px) 260px, (min-width: 640px) 50vw, 100vw" className="object-cover" />
              </div>
            )}
            <h3 className="text-xl text-green">{dish.name}</h3>
            {dish.description && <p className="mt-1 text-muted">{dish.description}</p>}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function WhyUs({ settings }: { settings: Settings }) {
  const reasons = [
    ["Only vegetarian", "Every dish we cook, from the everyday meal to the wedding spread."],
    ["Cooked that morning", "Your food is made on the day of your event, not the night before."],
    ["Small gatherings welcome", `We cater from ${settings.minGuests} guests up to ${settings.maxGuests}.`],
    ["One clear price", "Each menu has one price per person, with taxes included."],
  ];
  return (
    <Section title={`Why choose ${KITCHEN}?`}>
      <dl className="grid gap-x-12 sm:grid-cols-2">
        {reasons.map(([title, text]) => (
          <div key={title} className="border-t border-line py-5">
            <dt className="font-display text-xl text-green">{title}</dt>
            <dd className="mt-1">{text}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

function TalkToUs({ settings: { instagramUrl, whatsapp, phone, callbacks } }: { settings: Settings }) {
  const canTalk = !!whatsapp || !!phone || callbacks.enabled;
  if (!instagramUrl && !canTalk) return null;
  return (
    <Section title="See our food, or ask us anything" tone="sand">
      <div className="grid gap-10 md:grid-cols-2">
        {canTalk && (
          <div>
            <p className="mb-5 max-w-md text-lg">Large weddings, special diets and repeat orders are easiest to discuss directly.</p>
            <ContactButtons reason="CATERING" />
          </div>
        )}
        {instagramUrl && (
          <div>
            <p className="mb-5 max-w-md text-lg">We post reels from our events on Instagram: the spread, the kitchen and the plating.</p>
            <ButtonLink href={instagramUrl} variant="secondary">See our Instagram</ButtonLink>
          </div>
        )}
      </div>
      <p className="mt-10"><TextLink href="/contact">All contact details</TextLink></p>
    </Section>
  );
}
