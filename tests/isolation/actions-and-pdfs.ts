import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { GET as invoicePdf } from "@/app/api/invoices/[invoiceId]/pdf/route";
import { GET as contractPdf } from "@/app/api/contracts/[contractId]/pdf/route";
import {
  inviteClientAction,
  resendInviteAction,
  revokeInviteAction,
} from "@/features/clients/server/actions";
import {
  createCommentAction,
  deleteCommentAction,
  editCommentAction,
} from "@/features/comments/server/actions";
import {
  createFileVersion,
  deleteAssetAction,
  getUploadToken,
} from "@/features/files/server/actions";
import {
  createInvoice,
  deleteInvoices,
  updateInvoice,
  updateInvoiceStatus,
} from "@/features/invoices/server/actions";
import { updateAssetStatusAction } from "@/features/portal/server/actions";
import {
  createProjectAction,
  deleteProjectAction,
  updateProjectAction,
} from "@/features/projects/server/actions";
import {
  removeLogoAction,
  updateBrandingAction,
  uploadLogoAction,
} from "@/features/settings/server/brandingActions";
import {
  removeAvatarAction,
  updateProfileAction,
  uploadAvatarAction,
} from "@/features/settings/server/profileActions";
import {
  a,
  b,
  dualClient,
  dualMember,
  outsider,
  storagePath,
} from "./fixtures";
import { become, integrations } from "./runtime";
import { isolationPool as sql } from "./database";
import { invoiceInput, uploadInput } from "./inputs";

function form(values: Record<string, string>) {
  const body = new FormData();
  for (const [key, value] of Object.entries(values)) body.set(key, value);
  return body;
}

const projectForm = (clientId: string) =>
  form({
    name: "Project fixture",
    description: "Project fixture",
    clientId,
    deadline: "2030-01-01",
  });
const logoForm = () => {
  const body = new FormData();
  const pixel = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMwSJgAAAHkASHKbNIyAAAAAElFTkSuQmCC",
    "base64",
  );
  body.set("file", new File([pixel], "image.png", { type: "image/png" }));
  return body;
};

export function testActionAndPdfIsolation() {
  it("rejects foreign invite, comment, invoice and project actions", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
    become(dualMember, a.id);
    await expect(resendInviteAction(b.invite)).resolves.toEqual({
      error: "Invitation not found.",
    });
    await expect(revokeInviteAction(b.invite)).resolves.toEqual({
      error: "Invitation not found.",
    });
    await expect(
      createCommentAction({ body: "Wrong tenant", assetId: b.asset }),
    ).resolves.toEqual({ error: "Asset not found." });
    await expect(
      editCommentAction({ commentId: b.comment, body: "Wrong tenant" }),
    ).resolves.toEqual({ error: "Comment not found." });
    await expect(
      deleteCommentAction({ commentId: b.comment }),
    ).resolves.toEqual({ error: "Comment not found." });
    await expect(
      createInvoice({ ...invoiceInput, projectId: b.project }),
    ).resolves.toMatchObject({
      error: "Project not found in your organization.",
    });
    await expect(
      updateInvoice({ ...invoiceInput, id: a.invoice, clientId: b.client }),
    ).resolves.toMatchObject({
      error: "Client not found in your organization.",
    });
    await expect(
      updateInvoiceStatus({ invoiceId: b.invoice, status: "paid" }),
    ).resolves.toEqual({ error: "Invoice not found." });
    await deleteInvoices([b.invoice]);
    await expect(
      createProjectAction({}, projectForm(b.client)),
    ).resolves.toEqual({ error: "Client not found in this organization." });
    await expect(
      updateProjectAction(a.project, {}, projectForm(b.client)),
    ).resolves.toEqual({ error: "Client not found in this organization." });
    await expect(
      updateProjectAction(b.project, {}, projectForm(a.client)),
    ).resolves.toHaveProperty("error");
    await expect(deleteProjectAction(b.project)).resolves.toHaveProperty(
      "error",
    );
    expect(
      await sql`SELECT status FROM invitations WHERE id = ${b.invite}`,
    ).toEqual([{ status: "pending" }]);
    expect(
      await sql`SELECT body, deleted_at FROM comments WHERE id = ${b.comment}`,
    ).toEqual([{ body: b.name, deleted_at: null }]);
    expect(
      await sql`SELECT status FROM invoices WHERE id = ${b.invoice}`,
    ).toEqual([{ status: "sent" }]);
    expect(
      await sql`SELECT client_id FROM projects WHERE id = ${b.project}`,
    ).toEqual([{ client_id: b.client }]);
  });

  it("checks the actor's active values before server action mutations", async () => {
    become(dualMember, b.id);
    await expect(
      inviteClientAction({
        email: "new@example.invalid",
        companyName: "Fixture",
        contactName: "Fixture",
      }),
    ).resolves.toEqual({ error: "Only admins can invite clients." });
    await expect(
      deleteCommentAction({ commentId: b.comment }),
    ).resolves.toEqual({ error: "Only admins can hide comments." });
    await expect(
      updateInvoiceStatus({ invoiceId: b.invoice, status: "paid" }),
    ).resolves.toMatchObject({ error: expect.stringContaining("Owners") });
    await expect(deleteProjectAction(b.project)).resolves.toMatchObject({
      error: expect.stringContaining("Owners"),
    });
    await expect(
      updateAssetStatusAction({
        projectId: b.project,
        assetId: b.asset,
        status: "approved",
        previewMode: true,
      }),
    ).resolves.toEqual({ error: "Access denied." });
    expect(integrations.send).not.toHaveBeenCalled();
  });

  it("binds file issuance, finalization and deletion to the authorized upload destination", async () => {
    become(dualMember, a.id);
    await expect(
      getUploadToken({ ...uploadInput, projectId: b.project }),
    ).resolves.toEqual({ error: "Project not found." });
    await expect(
      getUploadToken({ ...uploadInput, folderId: b.uploads }),
    ).resolves.toEqual({ error: "Folder not found in this project." });
    await expect(
      createFileVersion({
        ...uploadInput,
        existingAssetId: b.asset,
        storagePath: storagePath(b),
      }),
    ).resolves.toEqual({ error: "Asset not found in this project." });
    await expect(deleteAssetAction(a.project, b.asset)).resolves.toEqual({
      error: "File not found.",
    });
    expect(integrations.remove).not.toHaveBeenCalled();
    expect(integrations.signUpload).not.toHaveBeenCalled();

    become(a.clientUser, a.id);
    await expect(getUploadToken(uploadInput)).resolves.toMatchObject({
      error: expect.stringContaining("Client Uploads"),
    });
    const issued = await getUploadToken({
      ...uploadInput,
      folderId: a.uploads,
    });
    expect(issued.success).toBe(true);
    const key = issued.data?.storagePath;
    expect(key).toEqual(
      expect.stringMatching(new RegExp(`^${a.id}/${a.project}/`)),
    );
    expect(integrations.signUpload).toHaveBeenCalledExactlyOnceWith(key);
    await expect(deleteAssetAction(a.project, a.asset)).resolves.toEqual({
      error: "Clients cannot delete files.",
    });

    become(b.clientUser, b.id);
    await expect(
      createFileVersion({
        ...uploadInput,
        folderId: a.uploads,
        storagePath: key,
      }),
    ).resolves.toEqual({ error: "Project not found." });
    expect(integrations.objectInfo).not.toHaveBeenCalled();
  });

  it("limits portal approval to the active client and its own files", async () => {
    become(dualClient, b.id);
    await expect(
      updateAssetStatusAction({
        projectId: b.project,
        assetId: b.asset,
        status: "approved",
      }),
    ).resolves.toEqual({ error: "Access denied." });
    await expect(
      updateAssetStatusAction({
        projectId: a.project,
        assetId: a.asset,
        status: "approved",
        previewMode: true,
      }),
    ).resolves.toEqual({ error: "Access denied." });
    become(dualMember, a.id);
    await expect(
      updateAssetStatusAction({
        projectId: b.project,
        assetId: b.asset,
        status: "approved",
        previewMode: true,
      }),
    ).resolves.toEqual({ error: "Access denied." });
    expect(
      await sql`SELECT approval_status FROM assets WHERE id = ${b.asset}`,
    ).toEqual([{ approval_status: "pending_review" }]);
  });

  it("writes branding only to the authorized organization and profile changes only to self", async () => {
    become(a.admin, b.id);
    await expect(
      updateBrandingAction(form({ brandName: "Brand action" })),
    ).resolves.toEqual({ success: true });
    await expect(uploadLogoAction(logoForm())).resolves.toMatchObject({
      success: true,
    });
    expect(integrations.upload).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`^${a.id}/logo-`)),
      expect.anything(),
      expect.anything(),
    );
    await expect(removeLogoAction("logo")).resolves.toEqual({ success: true });

    const targetBefore =
      await sql`SELECT name, avatar_url FROM users WHERE id = ${b.owner}`;
    await expect(
      updateProfileAction(
        form({ name: "Own profile", userId: b.owner, orgId: b.id }),
      ),
    ).resolves.toEqual({ success: true });
    await expect(uploadAvatarAction(logoForm())).resolves.toMatchObject({
      success: true,
    });
    expect(integrations.upload).toHaveBeenLastCalledWith(
      expect.stringMatching(new RegExp(`^avatars/${a.admin}/`)),
      expect.anything(),
      expect.anything(),
    );
    await expect(removeAvatarAction()).resolves.toEqual({ success: true });
    expect(
      await sql`SELECT name, avatar_url FROM users WHERE id = ${a.admin}`,
    ).toEqual([{ name: "Own profile", avatar_url: null }]);
    expect(
      await sql`SELECT name, avatar_url FROM users WHERE id = ${b.owner}`,
    ).toEqual(targetBefore);
    expect(
      await sql`SELECT brand_name, logo_url FROM organizations WHERE id = ${b.id}`,
    ).toEqual([{ brand_name: null, logo_url: null }]);
  });

  it.each([
    [a.owner, "approved"],
    [a.admin, "changes_requested"],
  ] as const)(
    "allows an authorized team actor to review their asset in guest preview",
    async (userId, status) => {
      become(userId, a.id);
      await expect(
        updateAssetStatusAction({
          projectId: a.project,
          assetId: a.asset,
          status,
          previewMode: true,
        }),
      ).resolves.toEqual({ success: true });
      expect(
        await sql`SELECT approval_status FROM assets WHERE id = ${a.asset}`,
      ).toEqual([{ approval_status: status }]);
    },
  );

  it("lets an assigned team member delete their own project file", async () => {
    integrations.remove.mockImplementationOnce((paths: string[]) =>
      sql.begin(async (tx) => {
        await tx`SET LOCAL ROLE service_role`;
        const rows =
          await tx`DELETE FROM storage.objects WHERE name = ANY(${paths}::text[]) RETURNING name`;
        expect(rows).toEqual([{ name: storagePath(a) }]);
        return { error: null };
      }),
    );
    become(a.member, a.id);
    await expect(deleteAssetAction(a.project, a.asset)).resolves.toEqual({
      success: true,
    });
    expect(integrations.remove).toHaveBeenCalledExactlyOnceWith([
      storagePath(a),
    ]);
    expect(await sql`SELECT name FROM storage.objects ORDER BY name`).toEqual([
      { name: storagePath(b) },
    ]);
    expect(
      await sql`SELECT deleted_at IS NOT NULL AS deleted FROM assets WHERE id = ${a.asset}`,
    ).toEqual([{ deleted: true }]);
    expect(
      await sql`SELECT deleted_at FROM assets WHERE id = ${b.asset}`,
    ).toEqual([{ deleted_at: null }]);
  });

  it.each(["invoice", "contract"] as const)(
    "scopes the %s PDF redirect to the active tenant and authorized client",
    async (kind) => {
      const requestPdf = async (id: string, host?: string) => {
        const request = new NextRequest(
          `http://localhost/api/${kind}s/${id}/pdf`,
          {
            headers: host ? { "x-org-id": host } : {},
          },
        );
        return kind === "invoice"
          ? invoicePdf(request, { params: Promise.resolve({ invoiceId: id }) })
          : contractPdf(request, {
              params: Promise.resolve({ contractId: id }),
            });
      };

      become(dualMember, a.id);
      const across = await requestPdf(b[kind]);
      expect(across.status).toBe(404);
      expect(across.headers.get("cache-control")).toBe("private, no-store");
      expect(across.headers.get("location")).toBeNull();
      become(a.owner, a.id);
      expect((await requestPdf(b[kind], b.id)).status).toBe(401);
      become(dualClient, b.id);
      expect([403, 404]).toContain((await requestPdf(b[kind])).status);
      become(outsider, a.id);
      expect((await requestPdf(a[kind])).status).toBe(401);
      expect(integrations.signDownload).not.toHaveBeenCalled();

      become(b.clientUser, b.id);
      const own = await requestPdf(b[kind], b.id);
      expect(own.status).toBe(302);
      expect(own.headers.get("cache-control")).toBe("private, no-store");
      expect(own.headers.get("location")).toBe(
        "https://storage.example.invalid/signed",
      );
      expect(integrations.signDownload).toHaveBeenCalledOnce();
    },
  );
}
