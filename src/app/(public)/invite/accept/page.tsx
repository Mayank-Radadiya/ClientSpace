import { getInvitationByToken } from "@/features/clients/server/queries";
import { AcceptInviteForm } from "@/features/clients/components/AcceptInviteForm";
import {
  InvitationPageFrame,
  InvitationUnavailable,
} from "../../_components/InvitationPageFrame";

export const metadata = {
  title: "Accept Invitation",
  description: "Accept your client portal invitation",
};

type PageProps = {
  searchParams: Promise<{ token?: string }>;
};

export default async function AcceptInvitePage({ searchParams }: PageProps) {
  const params = await searchParams;
  const token = params.token;

  if (!token || typeof token !== "string") {
    return <InvitationUnavailable missingToken />;
  }

  const invitation = await getInvitationByToken(token);

  if (!invitation) {
    return <InvitationUnavailable />;
  }

  return (
    <InvitationPageFrame>
      <AcceptInviteForm invitation={invitation} token={token} />
    </InvitationPageFrame>
  );
}
