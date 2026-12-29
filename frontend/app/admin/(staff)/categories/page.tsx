import { redirect } from "next/navigation";

/** The categories are on the page of the menus. */
export default function Page() {
  redirect("/admin/menus#dish-categories");
}
