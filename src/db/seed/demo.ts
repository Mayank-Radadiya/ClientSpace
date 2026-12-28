import type { Sql } from "postgres";
import { planEnum } from "../schema";

const owner = "0d3d64d8-b48c-41aa-9298-e20c61642000";
const org = "0d3d64d8-b48c-41aa-9298-e20c61642001";
const client = "0d3d64d8-b48c-41aa-9298-e20c61642002";
const project = "0d3d64d8-b48c-41aa-9298-e20c61642003";
const invoice = "0d3d64d8-b48c-41aa-9298-e20c61642004";

/** Provision the local catalog and a synthetic workspace in a single transaction. */
export async function seedDemo(sql: Sql) {
  await sql.begin(async (tx) => {
    for (const plan of planEnum.enumValues) {
      await tx`INSERT INTO plan_limits (plan, max_projects, max_clients, max_storage_gb, max_members)
        VALUES (${plan}, 0, 0, 0, 0) ON CONFLICT (plan) DO NOTHING`;
    }
    const plans = await tx`SELECT plan FROM plan_limits`;
    if (
      !planEnum.enumValues.every((tier) =>
        plans.some((row) => row.plan === tier),
      )
    ) {
      throw new Error("Plan catalog is incomplete.");
    }

    // Do not attach demo records to an unrelated owner or a partial workspace.
    const [existing] = await tx`SELECT o.id FROM organizations o
      JOIN users u ON u.id = o.owner_id
      JOIN org_memberships m ON m.org_id = o.id AND m.user_id = u.id
      JOIN clients c ON c.org_id = o.id
      JOIN projects p ON p.org_id = o.id AND p.client_id = c.id
      JOIN invoices i ON i.org_id = o.id AND i.client_id = c.id AND i.project_id = p.id
      WHERE o.id = ${org} AND o.slug = 'clientspace-demo'
        AND u.id = ${owner} AND m.role = 'owner' AND c.id = ${client}
        AND p.id = ${project} AND i.id = ${invoice}`;
    if (existing) return;

    await tx`INSERT INTO users (id, email, name)
      VALUES (${owner}, 'owner@example.invalid', 'Demo Owner')`;
    await tx`INSERT INTO organizations (id, name, slug, owner_id, next_invoice_number)
      VALUES (${org}, 'Demo Studio', 'clientspace-demo', ${owner}, 1002)`;
    await tx`INSERT INTO org_memberships (org_id, user_id, role)
      VALUES (${org}, ${owner}, 'owner')`;
    await tx`INSERT INTO clients (id, org_id, email, company_name)
      VALUES (${client}, ${org}, 'client@example.invalid', 'Demo Client')`;
    await tx`INSERT INTO projects (id, org_id, client_id, name, description, deadline)
      VALUES (${project}, ${org}, ${client}, 'Brand refresh', 'Review design concepts', current_date + 14)`;
    await tx`INSERT INTO assets (org_id, project_id, name, type)
      VALUES (${org}, ${project}, 'Design brief', 'application/pdf')`;
    await tx`INSERT INTO invoices (id, org_id, client_id, project_id, number, amount_cents)
      VALUES (${invoice}, ${org}, ${client}, ${project}, 1001, 50000)`;
    await tx`INSERT INTO invoice_line_items (invoice_id, description, quantity, unit_price_cents)
      VALUES (${invoice}, 'Design concepts', 1, 50000)`;
    await tx`INSERT INTO activity_logs (org_id, project_id, actor_id, event_type, metadata)
      VALUES (${org}, ${project}, ${owner}, 'project.created', '{"event":"project.created","projectName":"Brand refresh"}')`;
  });
}
