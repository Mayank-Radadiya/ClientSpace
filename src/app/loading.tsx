import { PageLoader } from "@/components/global/PageLoader";

export default function Loading() {
  return (
    <div className="bg-background grid min-h-svh place-items-center px-4 py-6">
      <div className="bg-card rounded-xl border px-5 py-4 shadow-(--shadow-panel)">
        <PageLoader />
      </div>
    </div>
  );
}
