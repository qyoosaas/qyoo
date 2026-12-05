import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Qyoo · Finance flows forward" },
    { name: "description", content: "Qyoo finance workspace for manufacturing and distribution businesses." },
    { property: "og:title", content: "Qyoo · Finance flows forward" },
    { property: "og:description", content: "Sales, purchases, inventory and accounting in one Qyoo workspace." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  beforeLoad: () => {
    throw redirect({ to: "/overview" });
  },
  component: () => null,
});
