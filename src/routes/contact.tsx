import { createFileRoute } from "@tanstack/react-router";
import { ContactPage } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";
export const Route = createFileRoute("/contact")({
  head: () =>
    pageHead("Contact", "Expert database and cloud consulting from Unity Database Group."),
  component: Page,
});
function Page() {
  return <ContactPage />;
}
