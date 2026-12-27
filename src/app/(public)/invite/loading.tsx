import { PageLoader } from "@/components/global/PageLoader";
import { InvitationPageFrame } from "../_components/InvitationPageFrame";

export default function Loading() {
  return (
    <InvitationPageFrame>
      <div className="bg-card grid min-h-32 place-items-center rounded-xl border p-6 shadow-(--shadow-panel)">
        <PageLoader message="Loading invitation…" />
      </div>
    </InvitationPageFrame>
  );
}
