import { PageLayout } from "@/app/(dashboard)/_components/PageLayout";
import { DashboardSkeleton } from "@/features/dashboard/components/DashboardSkeleton";

export default function Loading() {
  return (
    <PageLayout bleed>
      <DashboardSkeleton />
    </PageLayout>
  );
}
