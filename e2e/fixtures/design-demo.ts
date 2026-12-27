import { randomBytes, randomUUID } from "node:crypto";
import { isolationPool } from "../../tests/isolation/database";
import { a, emailFor } from "../../tests/isolation/fixtures";
import type { ActivityEventMetadata } from "../../src/db/schema";
import {
  hashSurveyToken,
  issueSurveyToken,
} from "../../src/features/csat/server/token";
import { hashSigningToken } from "../../src/lib/contracts/signing-token";
import {
  createContractSignatureHash,
  createDocumentSnapshot,
  SIGNING_HASH_VERSION,
} from "../../src/lib/contracts/signing-hash";
import {
  createShareToken,
  hashSharePassword,
  hashShareToken,
} from "../../src/features/share-links/server/security";

export const demoSecret = randomUUID();
export const emptyOrgId = "10000000-0000-4000-8000-000000000501";
export const newUserId = "10000000-0000-4000-8000-000000000502";
const draftInvoiceId = "10000000-0000-4000-8000-000000000503";
const draftContractId = "10000000-0000-4000-8000-000000000504";
export const reviewProjectId = "10000000-0000-4000-8000-000000000505";
export const scopeOfWork =
  "Northwind will deliver a visual identity, packaging artwork and a handoff guide for the Spring collection.";
export const invoiceItem = {
  description: "Spring collection design deposit",
  quantity: 1,
  unitPriceCents: 240000,
};
export const signedContractTitle = "Brand strategy agreement";
const checklist = {
  itemKey: "brand-assets",
  title: "Upload existing brand assets",
};

export async function seedDesignDemo() {
  const body = scopeOfWork;
  const signedAt = new Date();
  const signerName = "Sam Chen";
  const signerEmail = emailFor(a.clientUser);
  const signedSnapshot = createDocumentSnapshot({
    title: signedContractTitle,
    bodyHtml: `<p>${body}</p>`,
    bodyPlainText: body,
    canonical: true,
  });
  const signatureHash = createContractSignatureHash({
    contractId: a.contract,
    documentSnapshot: signedSnapshot,
    signerName,
    signerEmail,
    signedAt,
  });
  const readyTitle = "Spring collection scope of work";
  const readySnapshot = createDocumentSnapshot({
    title: readyTitle,
    bodyHtml: `<p>${body}</p>`,
    bodyPlainText: body,
    canonical: true,
  });
  const invite = randomBytes(32).toString("hex");
  const sign = randomUUID();
  const signed = randomUUID();
  const share = createShareToken();
  const lockedShare = createShareToken();
  const password = await hashSharePassword("design-demo");
  const target = { orgId: a.id, projectId: a.project, clientId: a.client };
  process.env.INTERNAL_API_SECRET = demoSecret;
  const survey = issueSurveyToken(target);
  const submittedSurvey = issueSurveyToken(target);
  const expiredSurvey = issueSurveyToken(
    target,
    new Date(Date.now() - 8 * 86400000),
  );
  const threadId = randomUUID();

  await isolationPool.begin(async (sql) => {
    await sql`INSERT INTO users (id, email, name) VALUES (${newUserId}, ${emailFor(newUserId)}, 'Morgan Reed')`;
    await sql`UPDATE users SET name = 'Alex Rivera' WHERE id = ${a.owner}`;
    await sql`UPDATE users SET name = 'Sam Chen' WHERE id = ${a.clientUser}`;
    await sql`UPDATE organizations SET name = 'Northwind Studio', address = '24 Market Lane, Portland, OR',
      next_invoice_number = 1005 WHERE id = ${a.id}`;
    await sql`INSERT INTO organizations (id, name, slug, owner_id)
      VALUES (${emptyOrgId}, 'Fieldwork Studio', 'fieldwork-studio', ${a.owner})`;
    await sql`INSERT INTO org_memberships (user_id, org_id, role)
      VALUES (${a.owner}, ${emptyOrgId}, 'owner')`;

    await sql`UPDATE clients SET company_name = 'Juniper Goods', contact_name = 'Sam Chen' WHERE id = ${a.client}`;
    await sql`INSERT INTO clients (org_id, company_name, contact_name, email, lifecycle_status, status) VALUES
      (${a.id}, 'Harbor Ceramics', 'Avery Brooks', 'avery@example.invalid', 'prospect', 'active'),
      (${a.id}, 'Linden Press', 'Jamie Fox', 'jamie@example.invalid', 'on_hold', 'active'),
      (${a.id}, 'Copperline Coffee', 'Drew Bell', 'drew@example.invalid', 'churned', 'revoked'),
      (${a.id}, 'Moss & Grain', 'Jo Ellis', 'jo@example.invalid', 'archived', 'revoked')`;
    await sql`UPDATE contacts SET name = 'Sam Chen', company = 'Juniper Goods' WHERE id = ${a.contact}`;
    await sql`INSERT INTO contacts (org_id, name, company, email, category) VALUES
      (${a.id}, 'Avery Brooks', 'Harbor Ceramics', 'avery@example.invalid', 'lead'),
      (${a.id}, 'Casey Stone', 'Pine Printworks', 'casey@example.invalid', 'vendor'),
      (${a.id}, 'Ren Park', 'Wayfinder Photo', 'ren@example.invalid', 'partner')`;

    await sql`UPDATE projects SET name = 'Juniper Spring Collection', description = ${body},
      status = 'in_progress', priority = 'high', start_date = CURRENT_DATE - 14,
      deadline = CURRENT_DATE + 28, budget = 480000, budget_minutes = 2400 WHERE id = ${a.project}`;
    await sql`INSERT INTO projects (id, org_id, client_id, name, description, status, priority, deadline) VALUES
      (DEFAULT, ${a.id}, ${a.client}, 'Retail Lookbook', 'Seasonal photography and layout', 'not_started', 'low', CURRENT_DATE + 60),
      (${reviewProjectId}, ${a.id}, ${a.client}, 'Packaging Proofs', 'Prepare print-ready artwork', 'review', 'urgent', CURRENT_DATE + 5),
      (DEFAULT, ${a.id}, ${a.client}, 'Brand Foundations', 'Brand strategy and visual identity', 'completed', 'medium', CURRENT_DATE - 7),
      (DEFAULT, ${a.id}, ${a.client}, 'Retail Launch Kit', 'Toolkit for shop partners', 'on_hold', 'medium', CURRENT_DATE + 30),
      (DEFAULT, ${a.id}, ${a.client}, 'Winter Campaign', 'Campaign and archive handoff', 'archived', 'low', CURRENT_DATE - 90)`;
    await sql`UPDATE milestones SET title = 'Review packaging concepts', status = 'in_progress',
      due_date = CURRENT_DATE + 5, assignee_id = ${a.owner} WHERE id = ${a.milestone}`;
    await sql`INSERT INTO milestones (org_id, project_id, title, status, completed, completed_at, due_date, "order") VALUES
      (${a.id}, ${a.project}, 'Approve creative brief', 'done', true, now(), CURRENT_DATE - 6, 0),
      (${a.id}, ${a.project}, 'Deliver production artwork', 'todo', false, null, CURRENT_DATE + 22, 2)`;
    await sql`UPDATE assets SET name = 'Packaging concepts v1.pdf' WHERE id = ${a.asset}`;
    await sql`INSERT INTO assets (org_id, project_id, name, type, approval_status) VALUES
      (${a.id}, ${a.project}, 'Creative brief.pdf', 'application/pdf', 'approved'),
      (${a.id}, ${a.project}, 'Print proof.pdf', 'application/pdf', 'changes_requested'),
      (${a.id}, ${reviewProjectId}, 'Carton dieline.pdf', 'application/pdf', 'pending_review')`;
    await sql`INSERT INTO folders (org_id, project_id, name)
      VALUES (${a.id}, ${reviewProjectId}, 'Client Uploads')`;
    await sql`UPDATE comments SET body = 'Can we see the wordmark on the shorter carton?' WHERE id = ${a.comment}`;
    await sql`UPDATE project_notes SET content = 'Print quantities are due after the concept review.' WHERE id = ${a.note}`;
    await sql`UPDATE client_notes SET content = 'Sam is the primary contact for approvals.' WHERE id = ${a.note}`;

    await sql`UPDATE invoices SET amount_cents = ${invoiceItem.unitPriceCents}, due_date = CURRENT_DATE + 7,
      notes = 'Deposit for spring collection design.' WHERE id = ${a.invoice}`;
    await sql`INSERT INTO invoices (id, org_id, project_id, client_id, number, status, amount_cents, due_date) VALUES
      (${draftInvoiceId}, ${a.id}, ${a.project}, ${a.client}, 1003, 'draft', 185000, CURRENT_DATE + 21)`;
    const [overdue] =
      await sql`INSERT INTO invoices (org_id, project_id, client_id, number, status, amount_cents, due_date)
      VALUES (${a.id}, ${a.project}, ${a.client}, 1004, 'overdue', 65000, CURRENT_DATE - 7) RETURNING id`;
    await sql`INSERT INTO invoice_line_items (invoice_id, description, quantity, unit_price_cents) VALUES
      (${a.invoice}, ${invoiceItem.description}, ${invoiceItem.quantity}, ${invoiceItem.unitPriceCents}),
      (${draftInvoiceId}, 'Packaging production files', 1, 185000),
      (${overdue!.id}, 'Print proofing', 2, 32500)`;
    const scheduleLines = sql.json([
      { description: "Design support", quantity: 1, unitPriceCents: 95000 },
    ]);
    await sql`INSERT INTO recurring_invoice_schedules (org_id, project_id, client_id, title, currency, cadence, next_run_at, line_items_json, active, created_by) VALUES
      (${a.id}, ${a.project}, ${a.client}, 'Monthly studio retainer', 'USD', 'monthly', now() + interval '14 days', ${scheduleLines}, true, ${a.owner}),
      (${a.id}, ${a.project}, ${a.client}, 'Quarterly print support', 'USD', 'quarterly', now() + interval '30 days', ${scheduleLines}, false, ${a.owner})`;
    await sql`INSERT INTO time_entries (org_id, project_id, user_id, description, duration_minutes, hourly_rate_cents, currency, billable, entry_date, billed_invoice_id) VALUES
      (${a.id}, ${a.project}, ${a.owner}, 'Carton layout exploration', 135, 12000, 'USD', true, CURRENT_DATE - 2, null),
      (${a.id}, ${a.project}, ${a.owner}, 'Studio handoff notes', 25, 0, 'USD', false, CURRENT_DATE, null),
      (${a.id}, ${a.project}, ${a.owner}, 'Creative kickoff', 90, 12000, 'USD', true, CURRENT_DATE - 7, ${a.invoice})`;

    await sql`UPDATE contracts SET title = ${signedContractTitle}, signing_token = ${hashSigningToken(signed)},
      signed_at = ${signedAt}, signer_name = ${signerName}, signer_email = ${signerEmail},
      document_snapshot = ${signedSnapshot}, signature_hash = ${signatureHash}, signing_hash_version = ${SIGNING_HASH_VERSION},
      body_html = ${`<p>${body}</p>`}, body_plain_text = ${body} WHERE id = ${a.contract}`;
    await sql`INSERT INTO contracts (id, org_id, project_id, client_id, title, status, body_html, body_plain_text)
      VALUES (${draftContractId}, ${a.id}, ${a.project}, ${a.client}, 'Photography addendum', 'draft', ${`<p>${body}</p>`}, ${body})`;
    await sql`INSERT INTO contracts (org_id, project_id, client_id, title, status, body_html, body_plain_text, signing_token, signing_token_expires_at, document_snapshot) VALUES
      (${a.id}, ${a.project}, ${a.client}, ${readyTitle}, 'viewed', ${`<p>${body}</p>`}, ${body}, ${hashSigningToken(sign)}, now() + interval '14 days', ${readySnapshot}),
      (${a.id}, ${a.project}, ${a.client}, 'Print supervision agreement', 'sent', ${`<p>${body}</p>`}, ${body}, null, null, null),
      (${a.id}, ${a.project}, ${a.client}, 'Retail consultation', 'declined', ${`<p>${body}</p>`}, ${body}, null, null, null),
      (${a.id}, ${a.project}, ${a.client}, 'Winter campaign extension', 'expired', ${`<p>${body}</p>`}, ${body}, null, null, null)`;
    await sql`INSERT INTO invitations (org_id, client_id, email, type, status, token_hash, expires_at)
      SELECT ${a.id}, id, email, 'client', 'pending', ${hashSigningToken(invite)}, now() + interval '7 days'
      FROM clients WHERE org_id = ${a.id} AND company_name = 'Harbor Ceramics'`;
    await sql`INSERT INTO share_links (org_id, entity_type, entity_id, token, token_hash, scope, created_by, password_hash) VALUES
      (${a.id}, 'project', ${a.project}, ${`hashed:${randomUUID()}`}, ${hashShareToken(share)}, 'read_only', ${a.owner}, null),
      (${a.id}, 'asset', ${a.asset}, ${`hashed:${randomUUID()}`}, ${hashShareToken(lockedShare)}, 'read_only', ${a.owner}, ${password})`;
    await sql`INSERT INTO csat_responses (org_id, project_id, client_id, score, comment, token_hash, expires_at, submitted_at)
      VALUES (${a.id}, ${a.project}, ${a.client}, 5, 'Clear handoffs and thoughtful presentation.',
      ${hashSurveyToken(submittedSurvey)}, now() + interval '7 days', now())`;
    await sql`INSERT INTO project_health (org_id, project_id, risk_score, summary, velocity_trend, overdue_count, unresolved_annotations, open_change_requests, milestone_completion_rate, model_used)
      VALUES (${a.id}, ${a.project}, 'medium', 'The brief is approved. Packaging review is the next decision.', 'stable', 0, 1, 0, 0.33, 'design-demo')`;
    await sql`INSERT INTO project_health (org_id, project_id, risk_score, summary, velocity_trend, overdue_count, unresolved_annotations, open_change_requests, milestone_completion_rate, model_used)
      SELECT ${a.id}, p.id, h.risk, h.summary, h.trend, h.overdue, 0, 0, h.completion, 'design-demo'
      FROM projects p JOIN (VALUES
        ('Brand Foundations', 'low', 'The approved identity was delivered.', 'improving', 0, 1.0),
        ('Packaging Proofs', 'high', 'Print approval is overdue.', 'declining', 1, 0.5),
        ('Retail Launch Kit', 'critical', 'The launch is paused pending retailer feedback.', 'declining', 2, 0.25)
      ) h(name, risk, summary, trend, overdue, completion) ON h.name = p.name
      WHERE p.org_id = ${a.id}`;

    await sql`INSERT INTO message_threads (id, org_id, client_id, project_id, subject, created_by)
      VALUES (${threadId}, ${a.id}, ${a.client}, ${a.project}, 'Packaging review next steps', ${a.owner})`;
    await sql`INSERT INTO messages (org_id, thread_id, sender_id, sender_role, body, created_at) VALUES
      (${a.id}, ${threadId}, ${a.owner}, 'team', 'The first carton concepts are ready to review in Files.', now() - interval '1 day'),
      (${a.id}, ${threadId}, ${a.clientUser}, 'client', 'Thanks. I will bring the shelf dimensions to our call.', now())`;
    await sql`INSERT INTO notifications (org_id, user_id, title, type, body, read, action_url) VALUES
      (${a.id}, ${a.owner}, 'Juniper sent a message', 'message.received', 'Packaging review next steps', false, '/messages'),
      (${a.id}, ${a.owner}, 'Invoice #1002 was paid', 'invoice.paid', 'Juniper Goods', true, '/invoices')`;
    const events = [
      {
        event: "asset.uploaded",
        assetName: "Packaging concepts v1.pdf",
        versionNumber: 1,
      },
      {
        event: "invoice.sent",
        invoiceNumber: 1,
        amountCents: invoiceItem.unitPriceCents,
      },
      { event: "milestone.completed", title: "Approve creative brief" },
    ] satisfies ActivityEventMetadata[];
    for (const event of events) {
      await sql`INSERT INTO activity_logs (org_id, project_id, actor_id, event_type, metadata)
        VALUES (${a.id}, ${a.project}, ${a.owner}, ${event.event}, ${sql.json(event)})`;
    }
    await sql`INSERT INTO status_digests (org_id, project_id, client_id, period_start, period_end, summary_markdown, status, sent_at, created_by) VALUES
      (${a.id}, ${a.project}, ${a.client}, CURRENT_DATE - 7, CURRENT_DATE - 1, 'The brief is approved and the first packaging concepts are ready for review.', 'sent', now(), ${a.owner}),
      (${a.id}, ${a.project}, ${a.client}, CURRENT_DATE, CURRENT_DATE + 6, 'Next week we will prepare production artwork.', 'draft', null, ${a.owner})`;
    await sql`INSERT INTO project_templates (org_id, name, description, milestones_json, folders_json, checklist_json, created_by)
      VALUES (${a.id}, 'Brand launch', 'A reusable setup for identity and packaging projects.',
      ${sql.json([{ title: "Approve creative brief" }])}, '["Production files"]'::jsonb,
      ${sql.json([checklist])}, ${a.owner})`;
    await sql`INSERT INTO contract_templates (org_id, name, description, body_html, created_by)
      VALUES (${a.id}, 'Design services agreement', 'Scope and approval terms for a design project.', ${`<p>${body}</p>`}, ${a.owner})`;
    await sql`INSERT INTO contract_clauses (org_id, title, category, body_html, created_by)
      VALUES (${a.id}, 'Review rounds', 'Scope', '<p>Two rounds of review are included.</p>', ${a.owner})`;
    await sql`INSERT INTO onboarding_checklist_items (org_id, project_id, client_id, item_key, title, action_url, status, completed_at, completed_by, sort_order) VALUES
      (${a.id}, ${a.project}, ${a.client}, ${checklist.itemKey}, ${checklist.title}, '/portal/documents', 'completed', now(), ${a.clientUser}, 0),
      (${a.id}, ${a.project}, ${a.client}, 'review-concepts', 'Review the first packaging concepts', '/portal/projects', 'pending', null, null, 1)`;
    await sql`INSERT INTO onboarding_checklist_items (org_id, project_id, client_id, item_key, title, status, required, sort_order)
      VALUES (${a.id}, ${a.project}, ${a.client}, 'schedule-kickoff', 'Schedule an optional kickoff call', 'skipped', false, 2)`;
  });

  return {
    ids: {
      client: a.client,
      project: a.project,
      reviewProject: reviewProjectId,
      asset: a.asset,
      invoice: a.invoice,
      draftInvoice: draftInvoiceId,
      contract: a.contract,
      draftContract: draftContractId,
      thread: threadId,
    },
    tokens: {
      invite,
      sign,
      signed,
      share,
      lockedShare,
      survey,
      submittedSurvey,
      expiredSurvey,
    },
  };
}
