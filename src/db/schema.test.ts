import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { contracts, invoices, stripeWebhookEvents } from "./schema";

describe("document and webhook schema", () => {
  it("keys receipts by event ID and permits unresolved references", () => {
    expect(stripeWebhookEvents.eventId).toMatchObject({
      name: "event_id",
      primary: true,
    });
    expect(stripeWebhookEvents.eventType.notNull).toBe(true);
    expect(stripeWebhookEvents.status.default).toBe("received");
    expect(stripeWebhookEvents.status.enumValues).toEqual([
      "received",
      "processed",
      "failed",
      "ignored",
    ]);
    expect(stripeWebhookEvents.processedAt.notNull).toBe(false);
    expect(stripeWebhookEvents.lastError.notNull).toBe(false);
    expect(stripeWebhookEvents.createdAt.hasDefault).toBe(true);
    expect(stripeWebhookEvents.invoiceId.notNull).toBe(false);
    expect(stripeWebhookEvents.orgId.notNull).toBe(false);
    expect(getTableConfig(stripeWebhookEvents).foreignKeys).toEqual([]);
  });

  it("preserves legacy rows with nullable snapshot and storage references", () => {
    expect(contracts.documentSnapshot).toMatchObject({
      name: "document_snapshot",
      notNull: false,
    });
    expect(contracts.signingHashVersion).toMatchObject({
      name: "signing_hash_version",
      notNull: false,
    });
    expect(invoices.pdfStorageBucket).toMatchObject({
      name: "pdf_storage_bucket",
      notNull: false,
    });
    expect(invoices.pdfStorageKey).toMatchObject({
      name: "pdf_storage_key",
      notNull: false,
    });
    expect(invoices.pdfUrl.name).toBe("pdf_url");
  });
});
