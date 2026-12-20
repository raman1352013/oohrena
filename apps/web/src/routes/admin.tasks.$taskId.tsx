import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { TaskPage } from "@/components/app/work/TaskPage";

export const Route = createFileRoute("/admin/tasks/$taskId")({
  head: ({ params }) => ({ meta: [{ title: `${params.taskId} — OOHRENA` }] }),
  component: Page,
});

function Page() {
  const { taskId } = Route.useParams();
  return (
    <main className="max-w-[1216px] mx-auto p-4 md:p-8 space-y-5">
      <Link
        to="/admin"
        search={{ tab: "tasks" }}
        className="text-[13px] text-mute flex items-center gap-1 hover:text-ink"
      >
        <ArrowLeft size={14} aria-hidden />
        Tasks
      </Link>
      <TaskPage key={taskId} taskId={taskId} />
    </main>
  );
}
