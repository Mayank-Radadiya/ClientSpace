import { redirect } from "next/navigation";
import { MessagesInbox } from "@/features/messages/components/MessagesInbox";
import { threadId } from "@/features/messages/schemas";
import { createTRPCContext } from "@/lib/trpc/init";

export const metadata = { title: "Messages" };

export default async function PortalMessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ thread?: string | string[] }>;
}) {
  const ctx = await createTRPCContext();
  if (!ctx) redirect("/login?next=%2Fportal%2Fmessages");
  if (ctx.role !== "client") redirect("/dashboard");
  const thread = threadId.safeParse((await searchParams).thread);
  return (
    <MessagesInbox
      key={`${ctx.orgId}:${ctx.userId}:${ctx.role}`}
      workspace={{ orgId: ctx.orgId, userId: ctx.userId, role: ctx.role }}
      portal
      initialThread={thread.data}
    />
  );
}
