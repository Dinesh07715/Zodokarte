import { BreadcrumbData } from "@/components/json-ld";
import { PageHeader } from "@/components/section";
import { OwnMenuForm } from "@/features/booking/own-menu-form";
import { byCourse, getDishes } from "@/features/catering/api";
import { ContactButtons } from "@/features/contact/contact-buttons";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata("/catering/make-your-own", "Make your own catering menu", "Choose every dish for your event from our South Indian vegetarian kitchen in Hyderabad. We tell you the price before you pay.");

export default async function MakeYourOwnPage() {
  const dishes = await getDishes();
  return (
    <>
      <BreadcrumbData trail={[["Catering", "/catering"], ["Make your own menu", "/catering/make-your-own"]]} />
      <PageHeader title="Make your own menu">
        <p>Choose the dishes you want. If a dish is not on our list, write its name. We check your menu and tell you the price before you pay.</p>
      </PageHeader>
      <div className="container-page pb-20">
        <OwnMenuForm photos={Object.fromEntries(dishes.flatMap((dish) => (dish.image ? [[dish.name, dish.image.url]] : [])))} courses={byCourse(dishes).map((course) => ({ name: course.name, dishes: [...new Set(course.dishes.map((dish) => dish.name))] }))} />
        <section className="mt-14 border-t border-line pt-8">
          <h2 className="mb-5 text-2xl text-green">Need help choosing?</h2>
          <ContactButtons reason="CATERING" />
        </section>
      </div>
    </>
  );
}
