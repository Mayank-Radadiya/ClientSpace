import { sql } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { CLIENT_VISIBLE_ACTIVITY_EVENTS } from "@/lib/activity/visibility";

type ClientScope = { orgId: string; userId: string; clientId: string };
type Activity = { id: string; eventType: string; createdAt: Date | string };

/** Scope the trusted activity projection to a current, owned client record. */
export function portalActivityQuery({ orgId, userId, clientId }: ClientScope) {
  return sql`
    select a.id, a.event_type as "eventType", a.created_at as "createdAt"
    from activity_logs a
    join projects p on p.id = a.project_id and p.org_id = a.org_id
    join clients c on c.id = p.client_id and c.org_id = a.org_id
    where a.org_id = ${orgId}
      and c.user_id = ${userId}
      and c.id = ${clientId}
      and c.status = 'active'
      and a.event_type in (${sql.join(
        CLIENT_VISIBLE_ACTIVITY_EVENTS.map((event) => sql`${event}`),
        sql`, `,
      )})
    order by a.created_at desc, a.id desc
    limit 10
  `;
}

/** Read only client-visible event labels and timestamps from the team audit table. */
export function listPortalActivity(scope: ClientScope) {
  return withSystemRLS((tx) =>
    tx.execute<Activity>(portalActivityQuery(scope)),
  );
}
