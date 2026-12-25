import { isolationPool as sql } from "./database";

const uuid = (n: number) =>
  `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const makeOrg = (n: number, name: string) => ({
  name,
  id: uuid(n),
  owner: uuid(n + 1),
  admin: uuid(n + 2),
  member: uuid(n + 3),
  clientUser: uuid(n + 4),
  client: uuid(n + 5),
  project: uuid(n + 6),
  asset: uuid(n + 7),
  version: uuid(n + 8),
  comment: uuid(n + 9),
  note: uuid(n + 10),
  contact: uuid(n + 11),
  milestone: uuid(n + 12),
  invoice: uuid(n + 13),
  contract: uuid(n + 14),
  notification: uuid(n + 15),
  activity: uuid(n + 16),
  invite: uuid(n + 17),
  uploads: uuid(n + 18),
});

export const a = makeOrg(100, "Org A");
export const b = makeOrg(200, "Org B");
export const dualMember = uuid(301);
export const dualClient = uuid(302);
export const outsider = uuid(303);
export const secondaryProject = uuid(304);
export const secondaryClient = uuid(305);
export const foreignInvoice = uuid(306);
export const roleMatrix = [
  ...[a, b].flatMap(
    (org) =>
      [
        { userId: org.owner, org, role: "owner" },
        { userId: org.admin, org, role: "admin" },
        { userId: org.member, org, role: "member" },
        { userId: org.clientUser, org, role: "client" },
      ] as const,
  ),
  { userId: dualMember, org: a, role: "owner" },
  { userId: dualMember, org: b, role: "member" },
  { userId: dualClient, org: a, role: "owner" },
  { userId: dualClient, org: b, role: "client" },
] as const;

export const emailFor = (id: string) => `user-${id.slice(-3)}@example.invalid`;
export const storagePath = (org: typeof a) =>
  `${org.id}/${org.project}/fixture.pdf`;
const slackFixture =
  "https://hooks.slack.com/services/T00000000/B00000000/fixtureToken123";

export async function seedIsolationFixtures() {
  for (const id of new Set([
    ...roleMatrix.map(({ userId }) => userId),
    outsider,
  ])) {
    await sql`INSERT INTO users (id, email, name) VALUES (${id}, ${emailFor(id)}, ${emailFor(id)})`;
  }
  for (const org of [a, b]) {
    await sql`INSERT INTO organizations (id, name, slug, owner_id, custom_email_domain, custom_email_domain_id, slack_webhook_url)
      VALUES (${org.id}, ${org.name}, ${org.name.toLowerCase().replaceAll(" ", "-")}, ${org.owner},
      ${org === b ? "org-b.example.invalid" : null}, ${org === b ? "domain-b" : null}, ${org === b ? slackFixture : null})`;
  }
  for (const { userId, org, role } of roleMatrix) {
    await sql`INSERT INTO org_memberships (user_id, org_id, role) VALUES (${userId}, ${org.id}, ${role})`;
  }
  for (const org of [a, b]) {
    await sql`INSERT INTO clients (id, org_id, user_id, email, company_name)
      VALUES (${org.client}, ${org.id}, ${org.clientUser}, ${emailFor(org.clientUser)}, ${org.name})`;
    await sql`INSERT INTO projects (id, org_id, client_id, name, description, deadline)
      VALUES (${org.project}, ${org.id}, ${org.client}, ${org.name}, 'Fixture project', '2030-01-01')`;
    await sql`INSERT INTO project_members (project_id, user_id) VALUES (${org.project}, ${org.member})`;
    await sql`INSERT INTO folders (id, org_id, project_id, name) VALUES (${org.uploads}, ${org.id}, ${org.project}, 'Client Uploads')`;
    await sql`INSERT INTO assets (id, org_id, project_id, name, type)
      VALUES (${org.asset}, ${org.id}, ${org.project}, ${org.name}, 'application/pdf')`;
    await sql`INSERT INTO file_versions (id, org_id, asset_id, version_number, storage_path, size, uploaded_by)
      VALUES (${org.version}, ${org.id}, ${org.asset}, 1, ${storagePath(org)}, 500, ${org.owner})`;
    await sql`UPDATE assets SET current_version_id = ${org.version} WHERE id = ${org.asset}`;
    await sql`INSERT INTO comments (id, org_id, project_id, asset_id, author_id, body)
      VALUES (${org.comment}, ${org.id}, ${org.project}, ${org.asset}, ${dualMember}, ${org.name})`;
    await sql`INSERT INTO client_notes (id, org_id, client_id, author_id, content)
      VALUES (${org.note}, ${org.id}, ${org.client}, ${dualMember}, ${org.name})`;
    await sql`INSERT INTO project_notes (id, org_id, project_id, content)
      VALUES (${org.note}, ${org.id}, ${org.project}, ${org.name})`;
    await sql`INSERT INTO contacts (id, org_id, client_id, name, email)
      VALUES (${org.contact}, ${org.id}, ${org.client}, ${org.name}, ${emailFor(org.clientUser)})`;
    await sql`INSERT INTO milestones (id, org_id, project_id, title, "order")
      VALUES (${org.milestone}, ${org.id}, ${org.project}, ${org.name}, 1)`;
    await sql`INSERT INTO invoices (id, org_id, project_id, client_id, number, status, amount_cents, pdf_status, pdf_storage_bucket, pdf_storage_key)
      VALUES (${org.invoice}, ${org.id}, ${org.project}, ${org.client}, 1, 'sent', ${org === a ? 1200 : 3500},
      'ready', 'invoices-pdf', ${`${org.id}/${org.invoice}/invoice.pdf`})`;
    await sql`INSERT INTO contracts (id, org_id, project_id, client_id, title, status, pdf_url)
      VALUES (${org.contract}, ${org.id}, ${org.project}, ${org.client}, ${org.name}, 'signed',
      ${`${org.id}/${org.contract}/signed.pdf`})`;
    await sql`INSERT INTO notifications (id, org_id, user_id, title, type)
      VALUES (${org.notification}, ${org.id}, ${dualMember}, ${org.name}, 'invoice.overdue')`;
    await sql`INSERT INTO activity_logs (id, org_id, project_id, actor_id, event_type, metadata)
      VALUES (${org.activity}, ${org.id}, ${org.project}, ${org.owner}, 'project_created', '{}')`;
    await sql`INSERT INTO invitations (id, org_id, client_id, email, type, token_hash, expires_at)
      VALUES (${org.invite}, ${org.id}, ${org.client}, ${emailFor(org.clientUser)}, 'client', ${org.invite}, '2030-01-01')`;
    await sql`INSERT INTO storage.objects (bucket_id, name) VALUES ('project-files', ${storagePath(org)})`;
  }
  await sql`INSERT INTO project_members (project_id, user_id) VALUES (${b.project}, ${dualMember})`;
  await sql`INSERT INTO clients (id, org_id, user_id, email, company_name)
    VALUES (${secondaryClient}, ${b.id}, ${dualClient}, ${emailFor(dualClient)}, 'Other client in B')`;
  await sql`INSERT INTO projects (id, org_id, client_id, name, description, deadline)
    VALUES (${secondaryProject}, ${b.id}, ${secondaryClient}, 'Restricted project', 'Fixture project', '2030-01-01')`;
  await sql`INSERT INTO invoices (id, org_id, project_id, client_id, number, status, amount_cents)
    VALUES (${foreignInvoice}, ${b.id}, ${secondaryProject}, ${secondaryClient}, 2, 'sent', 900)`;
}
