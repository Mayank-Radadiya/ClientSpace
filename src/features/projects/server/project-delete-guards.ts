import { sql } from "drizzle-orm";
import type { TransactionScope } from "@/db/rls";
import {
  activityLogs,
  assets,
  clients,
  comments,
  contracts,
  csatResponses,
  fileVersions,
  folders,
  invoices,
  milestones,
  projectHealth,
  projectNotes,
} from "@/db/schema";

export class ProjectDeleteConflict extends Error {}

/** Check direct and indirect project references after the caller locks the project. */
export async function assertProjectCanBeDeleted(
  tx: TransactionScope,
  projectId: string,
  orgId: string,
) {
  const [linked] = await tx.execute<{
    has_invoices: boolean;
    has_contracts: boolean;
  }>(sql`
    select
      exists (select 1 from ${invoices} where project_id = ${projectId}) as has_invoices,
      exists (select 1 from ${contracts} where project_id = ${projectId}) as has_contracts
  `);
  if (linked?.has_invoices || linked?.has_contracts) {
    throw new ProjectDeleteConflict(
      "This project has linked invoices or contracts. Archive it to keep those records.",
    );
  }

  // These locks also serialize new foreign-key references to assets and folders.
  await tx.execute(sql`
    select
      (select count(*) from (select 1 from ${folders} where project_id = ${projectId} for update) locked_folders),
      (select count(*) from (select 1 from ${assets} where project_id = ${projectId} for update) locked_assets)
  `);
  const projectComments = sql`project_id = ${projectId} or asset_id in (
    select id from ${assets} where project_id = ${projectId}
  )`;
  await tx.execute(sql`
    select count(*) from (
      select 1 from ${comments} where ${projectComments} for update
    ) locked_comments
  `);

  // Project-member links have no separate tenant. A CSAT response derives its
  // tenant from the associated client. Lock the affected rows while checking.
  const directTenantRows = [
    activityLogs,
    milestones,
    projectHealth,
    projectNotes,
  ].map(
    (table) => sql`
      select org_id from (select org_id from ${table} where project_id = ${projectId} for update) child
    `,
  );
  const [scope] = await tx.execute<{ has_foreign_rows: boolean }>(sql`
    select exists (
      select 1 from (
        ${sql.join(directTenantRows, sql` union all `)}
        union all select org_id from ${folders} where project_id = ${projectId}
        union all select org_id from ${assets} where project_id = ${projectId}
        union all select org_id from ${comments} where ${projectComments}
        union all select org_id from (
          select ${fileVersions.orgId} from ${fileVersions}
          where asset_id in (select id from ${assets} where project_id = ${projectId})
          for update
        ) versions
        union all select org_id from (
          select ${clients.orgId} from ${csatResponses}
          join ${clients} on ${csatResponses.clientId} = ${clients.id}
          where ${csatResponses.projectId} = ${projectId}
          for update of ${csatResponses}, ${clients}
        ) responses
      ) related
      where related.org_id is distinct from ${orgId}::uuid
    ) or exists (
      select 1 from ${assets}
      where folder_id in (select id from ${folders} where project_id = ${projectId})
        and project_id is distinct from ${projectId}::uuid
    ) or exists (
      select 1 from (
        select org_id, project_id from ${comments}
        where parent_id in (select id from ${comments} where ${projectComments})
          or asset_id in (select id from ${assets} where project_id = ${projectId})
        for update
      ) linked_comment
      where linked_comment.org_id is distinct from ${orgId}::uuid
        or linked_comment.project_id is distinct from ${projectId}::uuid
    ) as has_foreign_rows
  `);
  if (scope?.has_foreign_rows) {
    throw new ProjectDeleteConflict(
      "This project has records linked across organizations or projects. Archive it and contact support before deleting.",
    );
  }
}
