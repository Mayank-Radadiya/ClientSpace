import { redirect } from "next/navigation";
import { MessagesInbox } from "@/features/messages/components/MessagesInbox";
import { threadId } from "@/features/messages/schemas";
import { createTRPCContext } from "@/lib/trpc/init";

export const metadata = { title: "Messages" };

export default async function AgencyMessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ thread?: string | string[] }>;
}) {
  const ctx = await createTRPCContext();
  if (!ctx) redirect("/login");
  if (ctx.role === "client") redirect("/portal/messages");
  const thread = threadId.safeParse((await searchParams).thread);
  return (
    <MessagesInbox
      key={`${ctx.orgId}:${ctx.userId}:${ctx.role}`}
      workspace={{ orgId: ctx.orgId, userId: ctx.userId, role: ctx.role }}
      portal={false}
      initialThread={thread.data}
    />
  );
}
