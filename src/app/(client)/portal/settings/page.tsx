import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { withRLS } from "@/db/createDrizzleClient";
import { users } from "@/db/schema";
import { getSessionContext } from "@/lib/auth/session";
import { SettingsPageClient } from "./SettingsPageClient";

export const metadata = { title: "Settings" };

export default async function PortalSettingsPage() {
  const session = await getSessionContext();
  if (!session) redirect("/login");

  const profile = await withRLS(session, (tx) =>
    tx.query.users.findFirst({
      where: eq(users.id, session.userId),
      columns: { email: true, name: true, avatarUrl: true, phone: true },
    }),
  );
  if (!profile) throw new Error("Your profile couldn’t load. Try again.");

  return <SettingsPageClient profile={profile} />;
}
