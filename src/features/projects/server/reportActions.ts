"use server";

import { createElement } from "react";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth/session";
import { getResend } from "@/lib/resend/server";
import {
  checkSharedRateLimit,
  RATE_LIMIT_UNAVAILABLE,
} from "@/lib/rate-limit-availability";
import { getMutationRateLimiter } from "@/lib/redis";
import {
  formatReportAmount,
  partitionInvoicesByCurrency,
} from "@/features/reports/lib/report-format";
import { PRIORITY_LABELS, STATUS_LABELS } from "../schemas";
import {
  getCachedMilestones,
  getProjectReportRecipient,
  getProjectActivity,
  getProjectAssets,
  getProjectInvoices,
} from "./cache";

const sectionSchema = z.enum([
  "overview",
  "milestones",
  "files",
  "invoices",
  "activity",
]);
const inputSchema = z.object({
  projectId: z.string().uuid(),
  sections: z.array(sectionSchema).min(1).max(5),
});

export type ProjectReportInput = z.input<typeof inputSchema>;

const sharedEvents = new Set([
  "project_created",
  "status_changed",
  "file_uploaded",
  "file_approved",
  "changes_requested",
  "invoice_created",
  "invoice_status_changed",
  "milestone_completed",
]);

async function buildReport(input: ProjectReportInput, forClient: boolean) {
  const request = inputSchema.safeParse(input);
  if (!request.success)
    return { error: "Select at least one valid report section." };
  const ctx = await getSessionContext();
  if (!ctx || ctx.role === "client")
    return { error: "You do not have access to generate this report." };

  const { projectId, sections } = request.data;
  const project = await getProjectReportRecipient(ctx, projectId);
  if (!project) return { error: "Project or active client not found." };
  if (!z.email().safeParse(project.email).success)
    return { error: "The project client has no valid email address." };
  if (forClient) {
    try {
      if (!(await checkSharedRateLimit(getMutationRateLimiter, ctx.userId)))
        return { error: "Too many attempts. Try again shortly." };
    } catch {
      return { error: RATE_LIMIT_UNAVAILABLE };
    }
  }

  const [milestones, files, invoices, activity] = await Promise.all([
    sections.includes("milestones")
      ? getCachedMilestones(ctx, projectId)
      : undefined,
    sections.includes("files") ? getProjectAssets(ctx, projectId) : undefined,
    sections.includes("invoices")
      ? getProjectInvoices(
          ctx,
          projectId,
          forClient ? project.clientId : undefined,
        )
      : undefined,
    sections.includes("activity")
      ? getProjectActivity(ctx, projectId, 50)
      : undefined,
  ]);

  const { Document, Page, Text, View, StyleSheet, renderToBuffer } =
    await import("@react-pdf/renderer");
  const styles = StyleSheet.create({
    page: {
      padding: 40,
      fontFamily: "Helvetica",
      fontSize: 10,
      lineHeight: 1.35,
    },
    title: { fontSize: 23, fontWeight: "bold", marginBottom: 4 },
    subtitle: { color: "#4b5563", marginBottom: 12 },
    sectionTitle: {
      fontSize: 14,
      fontWeight: "bold",
      marginTop: 14,
      marginBottom: 6,
    },
    row: { marginBottom: 4 },
  });
  const today = new Date().toISOString().slice(0, 10);
  const clientName = project.companyName || project.contactName || "Client";
  function section(title: string, lines: string[]) {
    return createElement(
      View,
      { key: title },
      createElement(Text, { style: styles.sectionTitle }, title),
      ...lines.map((line, index) =>
        createElement(Text, { key: index, style: styles.row }, line),
      ),
    );
  }

  const invoiceGroups = partitionInvoicesByCurrency(
    (invoices ?? []).map((invoice) => ({
      currency: invoice.currency,
      status: invoice.status,
      amountCents: invoice.amount_cents,
    })),
  );
  const activityLines = activity
    ?.filter(({ eventType }) => !forClient || sharedEvents.has(eventType))
    .map(
      ({ eventType, createdAt }) =>
        `${createdAt.slice(0, 10)}  ${eventType.replace(/[._]/g, " ")}`,
    );

  const doc = createElement(
    Document,
    null,
    createElement(
      Page,
      { size: "A4", style: styles.page },
      createElement(Text, { style: styles.title }, project.name),
      createElement(
        Text,
        { style: styles.subtitle },
        `${clientName} · Project status as of ${today}`,
      ),
      sections.includes("overview") &&
        section("Project Overview", [
          `Status: ${STATUS_LABELS[project.status]}`,
          `Priority: ${PRIORITY_LABELS[project.priority]}`,
          `Deadline: ${project.deadline}`,
          ...(!forClient && project.description ? [project.description] : []),
        ]),
      milestones &&
        section("Milestone Summary", [
          `Total: ${milestones.length}`,
          `Completed: ${milestones.filter((row) => row.completed).length}`,
          `In progress: ${milestones.filter((row) => row.status === "in_progress").length}`,
          `Overdue: ${milestones.filter((row) => !row.completed && row.due_date && row.due_date < today).length}`,
        ]),
      files &&
        section("Files & Approvals", [
          `Files: ${files.length}`,
          `Approved: ${files.filter((file) => file.approval_status === "approved").length}`,
          `Pending review: ${files.filter((file) => file.approval_status === "pending_review").length}`,
          `Changes requested: ${files.filter((file) => file.approval_status === "changes_requested").length}`,
        ]),
      invoices &&
        section(
          "Invoice Summary",
          invoiceGroups.length
            ? invoiceGroups.flatMap(
                ({ currency, paidCents, outstandingCents }) => [
                  `Paid: ${formatReportAmount(paidCents, currency)}`,
                  `Outstanding: ${formatReportAmount(outstandingCents, currency)}`,
                ],
              )
            : ["No invoices."],
        ),
      activityLines &&
        section(
          "Recent Activity (up to 50 events)",
          activityLines.length ? activityLines : ["No activity to report."],
        ),
    ),
  );

  return {
    buffer: await renderToBuffer(doc),
    filename: `${project.name.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase() || "project"}-report.pdf`,
    projectName: project.name,
    recipient: project.email,
    clientId: project.clientId,
    ctx,
  };
}

/** Generate a PDF from sections selected for a project the caller can access. */
export async function generateProjectPdf(input: ProjectReportInput) {
  try {
    const report = await buildReport(input, false);
    if (!report.buffer) return { success: false, error: report.error };
    return {
      success: true,
      buffer: Array.from(report.buffer),
      filename: report.filename,
    };
  } catch {
    return {
      success: false,
      error: "Could not generate the project report. Try again.",
    };
  }
}

/** Send the selected sections to the project's assigned client. */
export async function sendReportToClient(input: ProjectReportInput) {
  try {
    const report = await buildReport(input, true);
    if (!report.buffer || !report.recipient)
      return { success: false, error: report.error };
    // Rendering may take long enough for the client assignment or access to change.
    const current = await getProjectReportRecipient(
      report.ctx,
      input.projectId,
    );
    if (
      !current ||
      current.clientId !== report.clientId ||
      current.email !== report.recipient
    )
      return {
        success: false,
        error: "The project client changed. Try again.",
      };
    const { error } = await getResend().emails.send({
      from:
        process.env.RESEND_FROM_EMAIL ??
        process.env.DEFAULT_FROM_EMAIL ??
        "noreply@clientspace.qzz.io",
      to: report.recipient,
      subject: `Project report: ${report.projectName}`,
      text: "Your project report is attached.",
      attachments: [
        {
          filename: report.filename,
          content: report.buffer.toString("base64"),
          contentType: "application/pdf",
        },
      ],
    });
    return error
      ? {
          success: false,
          error: "Could not send the project report. Try again.",
        }
      : { success: true };
  } catch {
    return {
      success: false,
      error: "Could not send the project report. Try again.",
    };
  }
}
