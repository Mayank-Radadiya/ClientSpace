import { PageLoader } from "@/components/global/PageLoader";

export default function Loading() {
  return (
    <main className="bg-card grid min-h-32 w-full place-items-center rounded-xl border p-6 shadow-(--shadow-panel)">
      <PageLoader />
    </main>
  );
}
