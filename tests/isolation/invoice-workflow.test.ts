import {
  beforeAll,
  afterAll,
  beforeEach,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { become, integrations, resetRuntime } from "./runtime";
import {
  hasPostgres18,
  isolationPool as sql,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "./database";
import { a, b, seedIsolationFixtures } from "./fixtures";
import { invoiceInput } from "./inputs";
import {
  bulkUpdateInvoiceStatus,
  deleteInvoices,
  updateInvoiceStatus,
  updateInvoice,
} from "@/features/invoices/server/actions";
import { invoicesRouter } from "@/features/invoices/server/invoicesRouter";
import { applyPaymentEvent } from "@/inngest/functions/stripe/payment-events";
import { formatInvoiceListCsv } from "@/features/invoices/lib/invoice-list";
import { generatePdf } from "@/inngest/functions/invoices/generatePdf";
import { findPdfRetries } from "@/inngest/functions/invoices/retryFailedPdfs";

vi.mock("@react-pdf/renderer", () => ({
  renderToBuffer: async () => Buffer.from("pdf"),
}));
vi.mock("@/features/invoices/components/InvoicePDF", () => ({
  InvoicePDF: () => null,
}));
const rpc = invoicesRouter.createCaller({
  orgId: a.id,
  userId: a.owner,
  role: "owner",
  availableOrgs: [],
});
const job = { orgId: a.id, invoiceId: a.invoice, revision: 1 };
async function read() {
  return (await sql`select * from invoices where id=${a.invoice}`)[0]!;
}
describe.runIf(hasPostgres18)("invoice workflow", () => {
  beforeAll(async () => {
    await startIsolationDatabase();
    await seedIsolationFixtures();
  }, 30000);
  afterAll(stopIsolationDatabase);
  beforeEach(async () => {
    resetRuntime();
    become(a.owner);
    await sql`delete from invoices where org_id=${a.id}`;
    await sql`insert into invoices(id,org_id,project_id,client_id,number,status,amount_cents)
      values (${a.invoice},${a.id},${a.project},${a.client},1,'draft',1200)`;
  });
  it("rejects invalid input before a write and persists exact cents and a leap day", async () => {
    const halfCent = {
      description: "Work",
      quantity: 0.29,
      unitPriceCents: 50,
    };
    const valid = { ...invoiceInput, items: [halfCent], dueDate: "2028-02-29" };
    for (const input of [
      { ...valid, dueDate: "2026-02-30" },
      {
        ...valid,
        items: [{ ...halfCent, quantity: 2, unitPriceCents: 1_100_000_000 }],
      },
    ]) {
      await expect(rpc.create(input)).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      expect(await updateInvoice({ ...input, id: a.invoice })).toHaveProperty(
        "fieldErrors",
      );
    }
    for (const patch of [
      { status: "draft" },
      { status: "overdue" },
      { status: "sent", pdfUrl: "invalid" },
    ]) {
      await expect(
        rpc.update({ id: a.invoice, ...patch } as Parameters<
          typeof rpc.update
        >[0]),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    expect(await read()).toMatchObject({
      amount_cents: 1200,
      status: "draft",
      pdf_revision: 0,
    });
    expect((await rpc.list({})).totalCount).toBe(1);
    expect(await rpc.create(valid)).toMatchObject({
      amountCents: 15,
      dueDate: valid.dueDate,
    });
    expect(await updateInvoice({ ...valid, id: a.invoice })).toMatchObject({
      success: true,
    });
    expect(await read()).toMatchObject({
      amount_cents: 15,
      due_date: valid.dueDate,
    });
  });
  it.each(["rpc", "action"])(
    "recovers after a %s dispatch outage without a second issuance",
    async (transport) => {
      integrations.send.mockRejectedValueOnce(new Error("offline"));
      const issue = () =>
        transport === "rpc"
          ? rpc.update({ id: a.invoice, status: "sent" })
          : updateInvoiceStatus({ invoiceId: a.invoice, status: "sent" });
      await expect(issue()).resolves.toMatchObject(
        transport === "rpc" ? { status: "sent" } : { success: true },
      );
      expect(integrations.send).toHaveBeenCalledWith(
        expect.objectContaining({ data: job }),
      );
      expect(await read()).toMatchObject({
        pdf_revision: 1,
        pdf_status: "pending",
        status: "sent",
      });
      await expect(issue()).resolves.toMatchObject(
        transport === "rpc" ? { status: "sent" } : { success: true },
      );
      expect((await read()).pdf_revision).toBe(1);
      await sql`update invoices set updated_at=now()-interval '1 hour' where id=${a.invoice}`;
      expect(await findPdfRetries()).toContainEqual(job);
      await Promise.all([generatePdf(job), generatePdf(job)]);
      expect(integrations.upload).toHaveBeenCalledOnce();
      expect((await read()).pdf_status).toBe("ready");
    },
  );
  it("invalidates old references on edit and prevents a late upload from replacing the new PDF", async () => {
    await rpc.update({ id: a.invoice, status: "sent" });
    await generatePdf(job);
    expect((await read()).pdf_status).toBe("ready");
    const edit = (notes: string) =>
      updateInvoice({
        ...invoiceInput,
        id: a.invoice,
        notes,
        dueDate: "2028-02-29",
      });
    await edit("A");
    expect(await read()).toMatchObject({
      pdf_revision: 2,
      pdf_storage_key: null,
      pdf_status: "pending",
      due_date: "2028-02-29",
    });
    expect(integrations.remove).toHaveBeenCalledWith([
      integrations.upload.mock.calls[0]![0],
    ]);
    let release!: () => void;
    const pause = new Promise<void>((resolve) => {
      release = resolve;
    });
    let signal!: () => void;
    const started = new Promise<void>((resolve) => {
      signal = resolve;
    });
    integrations.upload.mockImplementationOnce(async () => {
      signal();
      await pause;
      return { error: null };
    });
    const slow = generatePdf({ ...job, revision: 2 });
    await started;
    await edit("B");
    await generatePdf({ ...job, revision: 3 });
    const key = (await read()).pdf_storage_key;
    release();
    await slow;
    expect(key).toContain("invoice-3-");
    expect(await read()).toMatchObject({
      pdf_storage_key: key,
      pdf_status: "ready",
      notes: "B",
    });
    expect(integrations.remove).toHaveBeenCalledWith([
      integrations.upload.mock.calls[1]![0],
    ]);
    expect(integrations.upload.mock.calls[1]![2]).toMatchObject({
      upsert: false,
    });
  });
  it.each(["upload", "finalize"])(
    "recovers from %s errors and expired leases",
    async (stage) => {
      await rpc.update({ id: a.invoice, status: "sent" });
      if (stage === "upload")
        integrations.upload.mockResolvedValueOnce({
          error: new Error("upload"),
        });
      else
        await sql`alter table invoices add constraint unavailable check(number<>1 or pdf_status<>'ready') NOT VALID`;
      try {
        await expect(generatePdf(job)).rejects.toThrow();
      } finally {
        await sql`alter table invoices drop constraint if exists unavailable`;
      }
      expect(await read()).toMatchObject({
        pdf_status: "failed",
        pdf_lease_until: null,
      });
      expect(await findPdfRetries()).toContainEqual(job);
      await sql`update invoices set pdf_status='generating',pdf_lease_until=now()+interval '1 hour' where id=${a.invoice}`;
      expect(await findPdfRetries()).not.toContainEqual(job);
      await sql`update invoices set pdf_lease_until=now()-interval '1 minute' where id=${a.invoice}`;
      expect(await findPdfRetries()).toContainEqual(job);
      await generatePdf(job);
      expect((await rpc.byId({ id: a.invoice })).pdfStatus).toBe("ready");
    },
  );
  it("reads fresh settlement, PDF and financial status after warming RPC reads", async () => {
    await sql`update invoices set status='sent',due_date='2001-01-01',stripe_payment_intent_id='pi_test',pdf_revision=1 where id=${a.invoice}`;
    const detail = () => rpc.byId({ id: a.invoice });
    const amounts = () => rpc.getProjectFinancials({ projectId: a.project });
    expect((await detail()).status).toBe("overdue");
    expect((await amounts()).overdueAmount).toBe(1200);
    expect((await rpc.list({ status: "overdue" })).items).toHaveLength(1);
    await generatePdf(job);
    expect((await detail()).pdfStatus).toBe("ready");
    const data = {
      invoiceId: a.invoice,
      paymentIntentId: "pi_test",
      amount: 1200,
      currency: "usd",
    };
    await applyPaymentEvent({
      outcome: "payment_failed",
      data: { ...data, errorMessage: "failed" },
    });
    expect((await detail()).status).toBe("overdue");
    integrations.revokeCache.mockClear();
    await applyPaymentEvent({
      outcome: "succeeded",
      data: { ...data, paymentMethod: "card" },
    });
    expect((await detail()).status).toBe("paid");
    expect((await rpc.list({ status: "overdue" })).items).toHaveLength(0);
    expect(await amounts()).toMatchObject({
      totalPaid: 1200,
      overdueAmount: 0,
    });
    for (const suffix of ["activity", "invoices", "invoice-" + a.invoice])
      expect(integrations.revokeCache).toHaveBeenCalledWith(
        "org-" + a.id + "-" + suffix,
        { expire: 0 },
      );
  });
  it("keeps billed, paid and overdue project amounts in their original currencies", async () => {
    await sql`UPDATE invoices SET currency='USD', status='paid' WHERE id=${a.invoice}`;
    await sql`INSERT INTO invoices (org_id, project_id, client_id, number, status, amount_cents, currency, due_date)
      VALUES (${a.id}, ${a.project}, ${a.client}, 2, 'sent', 500, 'EUR', '2001-01-01'),
             (${a.id}, ${a.project}, ${a.client}, 3, 'paid', 300, 'EUR', NULL)`;

    expect(await rpc.getProjectFinancials({ projectId: a.project })).toEqual({
      totalBilled: null,
      totalPaid: null,
      outstanding: null,
      overdueAmount: null,
      invoiceCount: 3,
      summaries: [
        {
          currency: "EUR",
          totalBilled: 800,
          totalPaid: 300,
          outstanding: 500,
          overdueAmount: 500,
          invoiceCount: 2,
        },
        {
          currency: "USD",
          totalBilled: 1200,
          totalPaid: 1200,
          outstanding: 0,
          overdueAmount: 0,
          invoiceCount: 1,
        },
      ],
    });
  });
  it("pages tied timestamps, filters before paging and exports all matches", async () => {
    await sql`insert into invoices(org_id,client_id,number,status,amount_cents,created_at)
 select ${a.id},${a.client},n,'sent',100,'2025-05-01T12:00:00.123456Z' from generate_series(100,200) n`;
    await sql`update invoices set pdf_status='failed' where org_id=${a.id} and status='sent'`;
    const first = await findPdfRetries();
    expect(first).toHaveLength(100);
    const last = await findPdfRetries(first.at(-1)!.invoiceId);
    expect(last).toHaveLength(1);
    expect(new Set([...first, ...last].map((row) => row.invoiceId)).size).toBe(
      101,
    );
    const filters = {
      status: "sent" as const,
      from: "2025-05-01T00:00:00Z",
      to: "2025-05-02T00:00:00Z",
    };
    const page = await rpc.list(filters);
    expect(page.totalCount).toBe(101);
    expect(page.summaries[0]).toMatchObject({ outstandingCents: 10100 });
    const next = await rpc.list({ ...filters, cursor: page.nextCursor! });
    expect(next.nextCursor).toBeNull();
    const rows = [...page.items, ...next.items];
    expect(new Set(rows.map((row) => row.id)).size).toBe(101);
    expect(formatInvoiceListCsv(rows).split("\r\n")).toHaveLength(102);
    const oldest = next.items.at(-1)!;
    expect(
      (
        await rpc.list({ ...filters, search: "INV-" + oldest.number })
      ).items.map((r) => r.id),
    ).toEqual([oldest.id]);
    expect(
      (
        await rpc.list({
          ...filters,
          from: filters.to,
          to: "2025-05-03T00:00:00Z",
        })
      ).items,
    ).toHaveLength(0);
  });
  it("validates the complete selection before marking any invoices paid", async () => {
    await rpc.update({ id: a.invoice, status: "sent" });
    for (const invoiceIds of [
      [],
      [a.invoice, "bad-id"],
      Array<string>(101).fill(a.invoice),
    ]) {
      expect(
        await bulkUpdateInvoiceStatus({ invoiceIds, status: "paid" }),
      ).toMatchObject({
        error: expect.any(String),
        updatedIds: [],
        failed: [],
      });
      expect((await read()).status).toBe("sent");
    }
    expect(
      await bulkUpdateInvoiceStatus({
        invoiceIds: [a.invoice, b.invoice],
        status: "paid",
      }),
    ).toMatchObject({
      updatedIds: [a.invoice],
      failed: [{ id: b.invoice, number: null, reason: "Invoice not found." }],
    });
    expect((await read()).status).toBe("paid");
  });
  it("deduplicates transitions and reports conflicts without partially deleting a mixed batch", async () => {
    const [paid] =
      await sql`insert into invoices(org_id,client_id,number,status,amount_cents) values (${a.id},${a.client},99,'paid',100) returning id`;
    const ids = [a.invoice, a.invoice, paid!.id];
    expect(
      await bulkUpdateInvoiceStatus({ invoiceIds: ids, status: "sent" }),
    ).toMatchObject({
      updatedIds: [a.invoice],
      failed: [
        { id: paid!.id, number: 99, reason: expect.stringContaining("paid") },
      ],
    });
    expect(await deleteInvoices(ids)).toMatchObject({
      error: expect.stringContaining("Paid"),
    });
    expect((await read()).status).toBe("sent");
    expect(await deleteInvoices([a.invoice, b.invoice])).toHaveProperty(
      "error",
    );
    expect((await read()).status).toBe("sent");
  });
  it("rolls back the entire delete when issued time is linked and cascades eligible rows", async () => {
    const [issued] =
      await sql`insert into invoices(org_id,project_id,client_id,number,status,amount_cents) values (${a.id},${a.project},${a.client},15,'sent',100) returning id`;
    const id = issued!.id;
    await sql`insert into invoice_line_items(invoice_id,description,quantity,unit_price_cents) values (${id},'Work',1,100),(${a.invoice},'Draft',1,1200)`;
    await sql`insert into time_entries(org_id,project_id,user_id,duration_minutes,hourly_rate_cents,currency,entry_date,billed_invoice_id,description) values (${a.id},${a.project},${a.owner},60,100,'USD',current_date,${id},'Work')`;
    expect(await deleteInvoices([a.invoice, id])).toMatchObject({
      error: expect.stringContaining("billed time"),
    });
    expect(
      await sql`select id from invoice_line_items where invoice_id in (${a.invoice},${id})`,
    ).toHaveLength(2);
    await sql`delete from time_entries where billed_invoice_id=${id}`;
    expect(await deleteInvoices([a.invoice, id])).toEqual({ success: true });
    expect(
      await sql`select id from invoice_line_items where invoice_id in (${a.invoice},${id})`,
    ).toHaveLength(0);
  });
});
