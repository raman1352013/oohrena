import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { SalesLeadPage } from "@/components/app/crm/SalesLeadPage";

export const Route = createFileRoute("/admin/sales/$salesLeadId")({
  head: ({ params }) => ({ meta: [{ title: `${params.salesLeadId} — OOHRENA` }] }),
  component: Page,
});

function Page() {
  const { salesLeadId } = Route.useParams();
  return (
    <main className="max-w-[1216px] mx-auto p-4 md:p-8 space-y-5">
      <Link
        to="/admin"
        search={{ tab: "crm" }}
        className="text-[13px] text-mute flex items-center gap-1 hover:text-ink"
      >
        <ArrowLeft size={14} aria-hidden />
        Sales leads
      </Link>
      <SalesLeadPage key={salesLeadId} id={salesLeadId} />
    </main>
  );
}
