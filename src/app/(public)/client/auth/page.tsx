import { getInvitationByToken } from "@/features/clients/server/queries";
import { ClientAuthForm } from "@/features/client-auth/components/ClientAuthForm";
import {
  InvitationPageFrame,
  InvitationUnavailable,
} from "../../_components/InvitationPageFrame";

export const metadata = {
  title: "Client Portal Access",
  description: "Access your client portal invitation",
};

type PageProps = {
  searchParams: Promise<{ token?: string }>;
};

export default async function ClientAuthPage({ searchParams }: PageProps) {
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
      <ClientAuthForm invitation={invitation} token={token} />
    </InvitationPageFrame>
  );
}
