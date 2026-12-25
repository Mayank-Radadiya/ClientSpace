"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useProjectDetail } from "./hooks/useProjectDetail";
import { useProjectPermissions } from "./hooks/useProjectPermissions";
import { useReducedMotion } from "./hooks/useReducedMotion";
import type {
  Project,
  Milestone,
  ProjectMember,
  Folder,
  Asset,
  Comment,
  Invoice,
  OrgRole,
  ActiveSection,
} from "./types";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc/client";
import { getUploadToken } from "@/features/files/server/actions";
import type {
  MilestoneStatus,
  UpdateMilestoneInput,
} from "@/features/projects/schemas";
import type { ActivityEventMetadata } from "@/db/schema";
import { differenceInDays } from "date-fns";
import { computeHealthScore } from "./lib/healthScore";
import { PresenceProvider } from "../presence/PresenceProvider";
import { PresenceAvatars } from "../presence/PresenceAvatars";
import type { PresenceUser } from "../presence/presenceTypes";
import { usePresenceContext } from "../presence/PresenceContext";

// Zone 0 — Preview bar
import { GuestPreviewBar } from "./components/v3/GuestPreviewBar";

// Zone 1 — Top bar + Health ring
import { ProjectTopBar } from "./components/v3/ProjectTopBar";
import { HealthScoreRing } from "./components/v3/HealthScoreRing";

// Zone 2 — Client approval
import { ClientApprovalCentre } from "./components/v3/ClientApprovalCentre";

// Zone 3 — Stats + Tab nav
import { HeroStatsBand } from "./components/v3/HeroStatsBand";
import { ProjectTabNav } from "./components/v3/ProjectTabNav";

// Zone 4 — Risk banner
import { RiskBanner } from "./components/v3/RiskBanner";

// Zone 5 — Tab content
import { MilestonesKanban } from "./components/v3/MilestonesKanban";
import { FilesAssetsTab } from "./components/v3/FilesAssetsTab";
import { InvoicesDetailTab } from "./components/v3/InvoicesDetailTab";
import { ActivityLogTab } from "./components/v3/ActivityLogTab";
import type { ActivityEntry } from "./types";

// Zone 6 — Right panel + overlays
import { ProjectRightPanel } from "./components/v3/ProjectRightPanel";
import { MilestoneCommandPanel } from "./components/v3/MilestoneCommandPanel";
import { ReportBuilderPanel } from "./components/v3/ReportBuilderPanel";
import { ProjectCommandPalette } from "./components/v3/ProjectCommandPalette";
import { mapEventTypeToCategory } from "../utils/mapEventTypeToCategory";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogClose,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  updateProjectSchema,
  type UpdateProjectInput,
  STATUS_LABELS,
  PRIORITY_LABELS,
  PROJECT_STATUSES,
  PROJECT_PRIORITIES,
} from "@/features/projects/schemas";

/* ────────────────────────────────────────────────────────────── */

interface ProjectDetailPageProps {
  orgId: string;
  projectId: string;
  role: OrgRole | undefined;
  initialProject: Project;
  initialMilestones: Milestone[];
  initialMembers: ProjectMember[];
  initialFolders: Folder[];
  initialAssets: Asset[];
  initialComments: Comment[];
  initialInvoices: Invoice[];
  initialActivity: Array<{
    id: string;
    eventType: string;
    metadata: ActivityEventMetadata;
    createdAt: string;
    actor: {
      id: string;
      name: string;
      email: string;
      avatarUrl: string | null;
    } | null;
    actorRole: string | null;
    project: { id: string; name: string } | null;
  }>;
  /** Current user info for presence tracking. Optional — presence is disabled if omitted. */
  currentUser?: PresenceUser;
}

export function ProjectDetailPage({
  orgId,
  projectId,
  role,
  initialProject,
  initialMilestones,
  initialMembers,
  initialFolders,
  initialAssets,
  initialComments,
  initialInvoices,
  initialActivity,
  currentUser,
}: ProjectDetailPageProps) {
  const permissions = useProjectPermissions(role);
  const reduced = useReducedMotion();
  const effectiveRole: OrgRole = role ?? "member";
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const utils = trpc.useUtils();

  const { milestones, files, milestoneQuery } = useProjectDetail({
    projectId,
    orgId,
    initialMilestones,
    initialDiscussions: initialComments,
    initialFiles: initialAssets,
  });

  const refreshMilestones = () =>
    Promise.all([
      utils.milestones.list.invalidate({ projectId }),
      utils.project.getAll.invalidate(),
      utils.project.getBootstrap.invalidate(),
    ]);

  const createMilestone = trpc.milestones.create.useMutation({
    onSuccess: async () => {
      await refreshMilestones();
      toast.success("Milestone added.");
    },
    onError: () => toast.error("Could not add the milestone. Try again."),
  });
  const updateMilestoneStatus = trpc.milestones.updateStatus.useMutation({
    onSuccess: refreshMilestones,
    onError: () => toast.error("Could not move the milestone. Try again."),
  });
  const updateMilestone = trpc.milestones.update.useMutation({
    onSuccess: async () => {
      await refreshMilestones();
      setSelectedMilestone(null);
      toast.success("Milestone saved.");
    },
    onError: () => toast.error("Could not save the milestone. Try again."),
  });
  const deleteMilestone = trpc.milestones.delete.useMutation({
    onSuccess: async () => {
      await refreshMilestones();
      setSelectedMilestone(null);
      toast.success("Milestone deleted.");
    },
    onError: () => toast.error("Could not delete the milestone. Try again."),
  });

  const invalidateProjectList = () =>
    Promise.all([
      utils.project.getAll.invalidate(),
      utils.project.getBootstrap.invalidate(),
    ]);
  const archiveProject = trpc.projects.archive.useMutation({
    onSuccess: async () => {
      await invalidateProjectList();
      toast.success("Project archived.");
      router.push("/projects");
    },
    onError: () => toast.error("Could not archive the project. Try again."),
  });
  const restoreProject = trpc.projects.restore.useMutation({
    onSuccess: async () => {
      await invalidateProjectList();
      setIsArchiveDialogOpen(false);
      router.refresh();
      toast.success("Project restored.");
    },
    onError: () => toast.error("Could not restore the project. Try again."),
  });

  const updateProject = trpc.projects.update.useMutation({
    onSuccess: async (updated) => {
      utils.projects.byId.setData({ id: projectId }, (old) => {
        if (!old) return undefined;
        return { ...old, ...updated };
      });
      await invalidateProjectList();
      setIsEditing(false);
      router.refresh();
      toast.success("Project updated.");
    },
    onError: () => toast.error("Failed to save changes."),
  });

  const deleteProject = trpc.projects.delete.useMutation({
    onSuccess: () => {
      toast.success("Project permanently deleted.");
      router.push("/projects");
    },
    onError: () => toast.error("Failed to delete project."),
  });

  const inviteMember = trpc.projects.inviteMember.useMutation({
    onSuccess: () => {
      toast.success("Team member added.");
      router.refresh();
      setIsInviteOpen(false);
      utils.projects.byId.invalidate({ id: projectId });
    },
    onError: (err) =>
      setInviteError(err.message ?? "Could not add the team member."),
  });

  const createFile = trpc.files.create.useMutation({
    onSuccess: () => {
      utils.files.list.invalidate({ projectId });
      toast.success("File uploaded successfully.");
      setUploadProgress(null);
    },
    onError: () => {
      toast.error("Upload failed. Please try again.");
      setUploadProgress(null);
    },
  });

  const deleteFile = trpc.files.delete.useMutation({
    onSuccess: () => {
      utils.files.list.invalidate({ projectId });
      toast.success("Asset removed.");
      setIsDeletingAsset(null);
    },
    onError: () => {
      toast.error("Failed to delete asset.");
      setIsDeletingAsset(null);
    },
  });

  const invoicesTotal = initialInvoices.reduce(
    (acc, inv) => acc + inv.amount_cents,
    0,
  );

  // ── Computed Data ──────────────────────────────────────────
  const completionPct = useMemo(() => {
    if (milestones.length === 0) return 0;
    return Math.round(
      (milestones.filter((m) => m.completed).length / milestones.length) * 100,
    );
  }, [milestones]);

  const daysRemaining = useMemo(() => {
    if (!initialProject.deadline) return null;
    return differenceInDays(new Date(initialProject.deadline), new Date());
  }, [initialProject.deadline]);

  const totalDays = useMemo(() => {
    if (!initialProject.start_date || !initialProject.deadline) return null;
    return differenceInDays(
      new Date(initialProject.deadline),
      new Date(initialProject.start_date),
    );
  }, [initialProject.start_date, initialProject.deadline]);

  const health = useMemo(
    () =>
      computeHealthScore({
        completionPct,
        daysRemaining,
        totalDays,
        budgetUsed: invoicesTotal,
        budgetTotal: initialProject.budget,
      }),
    [
      completionPct,
      daysRemaining,
      totalDays,
      invoicesTotal,
      initialProject.budget,
    ],
  );

  // ── UI State ───────────────────────────────────────────────
  const [activeSection, setActiveSection] =
    useState<ActiveSection>("milestones");
  const [selectedMilestone, setSelectedMilestone] = useState<Milestone | null>(
    null,
  );
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [reportPanelOpen, setReportPanelOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(
    () => effectiveRole !== "client" && searchParams.get("edit") === "1",
  );
  const [isArchiveDialogOpen, setIsArchiveDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isDeletingAsset, setIsDeletingAsset] = useState<string | null>(null);

  const editForm = useForm<UpdateProjectInput>({
    resolver: zodResolver(updateProjectSchema) as any,
    defaultValues: {
      name: initialProject.name,
      description: initialProject.description ?? "",
      status: initialProject.status,
      priority: initialProject.priority,
      budget: initialProject.budget ?? 0,
    },
  });

  // Check for ?preview=guest on mount
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("preview") === "guest") {
        setIsPreviewMode(true);
      }
    } catch {
      // SSR safe
    }
  }, []);

  const exitPreview = useCallback(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("preview");
    const newUrl =
      params.size > 0 ? `${pathname}?${params.toString()}` : pathname;
    router.replace(newUrl, { scroll: false });
    setIsPreviewMode(false);
  }, [router, searchParams, pathname]);

  // Effective role for rendering (preview mode forces "client")
  const renderRole = isPreviewMode ? "client" : effectiveRole;
  const isClient = renderRole === "client";

  // ── Transform activity data to v3 format ──────────────────
  const activityEntries: ActivityEntry[] = initialActivity.map((a) => ({
    id: a.id,
    eventType: a.eventType,
    description:
      (a.metadata as Record<string, string>)?.description ||
      a.eventType.replace(/\./g, " "),
    actor: a.actor?.name || "System",
    timestamp: a.createdAt,
    category: mapEventTypeToCategory(a.eventType),
    color: (a.eventType.includes("complete")
      ? "green"
      : a.eventType.includes("overdue")
        ? "red"
        : a.eventType.includes("warning")
          ? "amber"
          : "blue") as ActivityEntry["color"],
  }));

  // ── Handlers ──────────────────────────────────────────────
  const handleEdit = () => setIsEditing(true);
  const handleArchive = () => setIsArchiveDialogOpen(true);

  const handleProjectSave = editForm.handleSubmit((values) => {
    updateProject.mutate({ id: projectId, data: values });
  });
  const handleDelete = () => setIsDeleteDialogOpen(true);
  const handleCreateInvoice = () =>
    router.push(`/invoices/create?projectId=${projectId}`);

  const onUpload = async (uploadedFiles: File[]) => {
    for (const file of uploadedFiles) {
      setUploadProgress(0);
      const upload = await getUploadToken({
        projectId,
        fileName: file.name,
        fileSize: file.size,
        fileType: file.type,
      });
      const { signedUrl, storagePath } = upload.data ?? {};
      if (typeof signedUrl !== "string" || typeof storagePath !== "string") {
        toast.error(upload.error ?? `Failed to upload ${file.name}`);
        setUploadProgress(null);
        continue;
      }

      try {
        const result = await fetch(signedUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type },
          body: file,
        });
        if (!result.ok) throw new Error("File upload failed.");
      } catch {
        toast.error(`Failed to upload ${file.name}`);
        setUploadProgress(null);
        continue;
      }

      setUploadProgress(100);
      await createFile
        .mutateAsync({
          projectId,
          storagePath,
          fileSize: file.size,
          fileType: file.type,
          fileName: file.name,
        })
        .catch(() => undefined);
    }
  };

  const onDelete = (assetId: string) => {
    setIsDeletingAsset(assetId);
    deleteFile.mutate({ projectId, assetId });
  };

  const handleAddMember = () => setIsInviteOpen(true);

  const handleAddMilestone = (
    status: MilestoneStatus = "todo",
    title = "New milestone",
  ) => {
    if (createMilestone.isPending) return;
    createMilestone.mutate({
      projectId,
      title,
      status,
      priority: "medium",
      order: Math.max(-1, ...milestones.map(({ order }) => order)) + 1,
    });
  };

  const handleUpdateMilestone = (input: UpdateMilestoneInput) =>
    updateMilestone.mutate(input);
  const handleDeleteMilestone = (id: string) => deleteMilestone.mutate({ id });
  const handleMoveMilestone = (id: string, status: MilestoneStatus) => {
    if (!updateMilestoneStatus.isPending)
      updateMilestoneStatus.mutate({ id, status });
  };
  const archived = initialProject.status === "archived";
  const canManageProject = !isClient && permissions.canArchiveDelete;
  const canEditMilestones = !isClient && permissions.canEdit;

  // ── Tab counts ────────────────────────────────────────────
  const counts = {
    milestones: milestones.length,
    files: files.length,
    invoices: initialInvoices.length,
    activity: activityEntries.length,
  };

  // ── Pending assets for client approval ────────────────────
  const pendingAssets = useMemo(
    () =>
      files.filter(
        (f) =>
          (f as Asset & { approval_status?: string }).approval_status ===
          "pending",
      ),
    [files],
  );

  // ── Client email for report builder ───────────────────────
  const clientEmail = initialProject.client?.email ?? null;

  // ── Render active section ─────────────────────────────────
  const renderSection = () => {
    switch (activeSection) {
      case "milestones":
        if (milestoneQuery.isError)
          return (
            <div role="alert" className="space-y-3 rounded-xl border p-5">
              <p>Could not load milestones.</p>
              <Button
                variant="outline"
                onClick={() => void milestoneQuery.refetch()}
              >
                Retry
              </Button>
            </div>
          );
        return (
          <MilestonesKanban
            milestones={milestones}
            onMilestoneClick={setSelectedMilestone}
            onAddMilestone={canEditMilestones ? handleAddMilestone : undefined}
            onMoveMilestone={
              canEditMilestones ? handleMoveMilestone : undefined
            }
          />
        );
      case "files":
        return (
          <FilesAssetsTab
            projectId={projectId}
            files={files}
            onUpload={onUpload}
            onDelete={onDelete}
            uploadProgress={uploadProgress}
            isDeletingAsset={isDeletingAsset}
          />
        );
      case "invoices":
        return (
          <InvoicesDetailTab
            invoices={initialInvoices}
            onCreateInvoice={handleCreateInvoice}
            isCreatingInvoice={false}
            hasClient={!!initialProject.client_id}
          />
        );
      case "activity":
        return <ActivityLogTab activity={activityEntries} />;
      default:
        return null;
    }
  };

  // ── Presence ───────────────────────────────────────────────
  // If currentUser is provided, wrap the whole page in PresenceProvider
  // so all children can access onlineUsers via usePresenceContext().
  const presenceUser = currentUser
    ? { ...currentUser, activeTab: activeSection }
    : null;

  const pageContent = (
    <>
      <div className="flex min-h-screen flex-col bg-gray-50 text-gray-900 dark:bg-[#0A0A0A] dark:text-gray-100">
        {/* ═══ Zone 0 — Guest Preview Bar ═══════════════════════ */}
        {isPreviewMode && <GuestPreviewBar onExitPreview={exitPreview} />}

        {/* ═══ Zone 1 — Top Bar + Health Ring ═══════════════════ */}
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <ProjectTopBar
              project={initialProject}
              onEdit={canEditMilestones ? handleEdit : undefined}
              onAddMilestone={
                canEditMilestones ? () => handleAddMilestone() : undefined
              }
              onArchive={canManageProject ? handleArchive : undefined}
              onDelete={canManageProject ? handleDelete : undefined}
              onGenerateReport={
                !isClient ? () => setReportPanelOpen(true) : undefined
              }
              presenceSlot={
                presenceUser ? <PresenceAvatarsConnected /> : undefined
              }
              isEditing={isEditing}
              isUpdating={updateProject.isPending}
              editForm={editForm}
              onSave={handleProjectSave}
              onCancelEdit={() => {
                editForm.reset();
                setIsEditing(false);
              }}
              statusOptions={PROJECT_STATUSES}
              statusLabels={STATUS_LABELS}
              priorityOptions={PROJECT_PRIORITIES}
              priorityLabels={PRIORITY_LABELS}
            />
          </div>
        </div>

        {/* ═══ Zone 2 — Client Approval Centre ════════════════ */}
        {isClient && (
          <ClientApprovalCentre
            pendingAssets={pendingAssets}
            projectId={projectId}
            previewMode={
              isPreviewMode &&
              (effectiveRole === "owner" || effectiveRole === "admin")
            }
          />
        )}

        {/* ═══ Zone 3 — Stats Band + Tab Nav ══════════════════ */}
        <HeroStatsBand
          project={initialProject}
          milestones={milestones}
          invoicesTotal={invoicesTotal}
          health={health.score}
        />

        {/* ═══ Zone 4 — Risk Banner ═══════════════════════════ */}
        {!isClient && (
          <RiskBanner
            milestones={milestones}
            deadline={initialProject.deadline}
            projectId={projectId}
          />
        )}

        <ProjectTabNav
          activeTab={activeSection}
          onTabChange={setActiveSection}
          counts={counts}
          hideInvoices={isClient}
        />

        {/* ═══ Zone 5+6 — Main Content + Right Panel ══════════ */}
        <div
          className="relative flex flex-1 px-8 pt-6 pb-8"
          style={{ gap: 24 }}
        >
          {/* Main content area */}
          <main className="min-w-0 flex-1">
            {/* Command palette trigger */}
            <div className="mb-4 flex items-center justify-between">
              <ProjectCommandPalette
                projectId={projectId}
                role={renderRole}
                onNavigate={setActiveSection}
                onMilestoneCreated={() => void refreshMilestones()}
                onGenerateReport={
                  !isClient ? () => setReportPanelOpen(true) : undefined
                }
              />
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={activeSection}
                initial={reduced ? false : { opacity: 0, y: 2 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
              >
                {renderSection()}
              </motion.div>
            </AnimatePresence>
          </main>

          {/* Right panel — 288px sticky */}
          <ProjectRightPanel
            project={initialProject}
            members={initialMembers}
            role={renderRole}
            onCreateInvoice={handleCreateInvoice}
            onArchive={canManageProject ? handleArchive : undefined}
            onDelete={canManageProject ? handleDelete : undefined}
            onEdit={canEditMilestones ? handleEdit : undefined}
            onAddMember={
              !isClient && permissions.canManageTeam
                ? handleAddMember
                : undefined
            }
          />

          {/* Milestone Command Panel — position: absolute inside this relative wrapper */}
          <MilestoneCommandPanel
            milestone={selectedMilestone}
            onClose={() => setSelectedMilestone(null)}
            onUpdate={canEditMilestones ? handleUpdateMilestone : undefined}
            onDelete={canEditMilestones ? handleDeleteMilestone : undefined}
            isSaving={updateMilestone.isPending || deleteMilestone.isPending}
          />

          {/* Report Builder Panel — position: absolute inside this relative wrapper */}
          <ReportBuilderPanel
            open={reportPanelOpen}
            onClose={() => setReportPanelOpen(false)}
            projectId={projectId}
            projectName={initialProject.name}
            clientName={
              initialProject.client?.company_name ??
              initialProject.client?.contact_name ??
              "Client"
            }
            clientEmail={clientEmail}
            clientId={initialProject.client_id ?? null}
            milestonesSummary={{
              total: milestones.length,
              done: milestones.filter((m) => m.completed).length,
              inProgress: milestones.filter((m) => m.status === "in_progress")
                .length,
              overdue: milestones.filter(
                (m) =>
                  !m.completed &&
                  m.due_date != null &&
                  new Date(m.due_date) < new Date(),
              ).length,
            }}
            invoicesSummary={{
              totalCents: invoicesTotal,
              paidCents: initialInvoices
                .filter((i) => i.status === "paid")
                .reduce((s, i) => s + i.amount_cents, 0),
              pendingCents: initialInvoices
                .filter((i) => i.status === "sent" || i.status === "draft")
                .reduce((s, i) => s + i.amount_cents, 0),
            }}
            filesCount={files.length}
          />
        </div>
      </div>

      {/* Archive confirmation dialog */}
      <AlertDialog
        open={isArchiveDialogOpen}
        onOpenChange={setIsArchiveDialogOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {archived ? "Restore" : "Archive"} {initialProject.name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {archived
                ? "This project will return to the active list with the In progress status."
                : "This project will move to the Archived filter. You can restore it from the project page."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose
              render={<Button variant="outline">Cancel</Button>}
            />
            <Button
              onClick={() =>
                archived
                  ? restoreProject.mutate({ projectId })
                  : archiveProject.mutate({ projectId })
              }
              disabled={archiveProject.isPending || restoreProject.isPending}
            >
              {(archiveProject.isPending || restoreProject.isPending) && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              {archived ? "Restore project" : "Archive project"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete confirmation dialog — requires typing the project name */}
      <Dialog
        open={isDeleteDialogOpen}
        onOpenChange={(open) => {
          setIsDeleteDialogOpen(open);
          if (!open) setDeleteConfirmText("");
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Permanently delete project?</DialogTitle>
            <DialogDescription>
              This action is irreversible. All milestones, files, comments, and
              invoices linked to this project will be permanently removed. Type
              the project name to confirm.
            </DialogDescription>
          </DialogHeader>
          <div className="px-6 pb-2">
            <Input
              placeholder={initialProject.name}
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              autoComplete="off"
            />
          </div>
          <DialogFooter>
            <DialogClose
              render={
                <Button
                  variant="outline"
                  onClick={() => setDeleteConfirmText("")}
                >
                  Cancel
                </Button>
              }
            />
            <Button
              variant="destructive"
              disabled={
                deleteConfirmText !== initialProject.name ||
                deleteProject.isPending
              }
              onClick={() => deleteProject.mutate({ id: projectId })}
            >
              {deleteProject.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Delete permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Invite member dialog */}
      <Dialog
        open={isInviteOpen}
        onOpenChange={(open) => {
          setIsInviteOpen(open);
          if (!open) {
            setInviteEmail("");
            setInviteError(null);
          }
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Add team member</DialogTitle>
            <DialogDescription>
              Enter the email address of an existing organisation member to add
              them to this project.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 px-6 pb-2">
            <Input
              id="invite-email"
              type="email"
              placeholder="colleague@example.com"
              value={inviteEmail}
              autoComplete="email"
              onChange={(e) => {
                setInviteEmail(e.target.value);
                setInviteError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.form?.requestSubmit();
              }}
            />
            {inviteError && (
              <p className="text-destructive text-sm">{inviteError}</p>
            )}
          </div>
          <DialogFooter>
            <DialogClose
              render={
                <Button
                  variant="outline"
                  onClick={() => {
                    setInviteEmail("");
                    setInviteError(null);
                  }}
                >
                  Cancel
                </Button>
              }
            />
            <Button
              disabled={
                !inviteEmail.includes("@") ||
                inviteEmail.trim() === "" ||
                inviteMember.isPending
              }
              onClick={() => {
                setInviteError(null);
                inviteMember.mutate({ projectId, email: inviteEmail.trim() });
              }}
            >
              {inviteMember.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Add team member
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );

  // Wrap with PresenceProvider if we have a current user
  if (presenceUser) {
    return (
      <PresenceProvider
        projectId={projectId}
        currentUser={presenceUser}
        activeTab={activeSection}
      >
        {pageContent}
      </PresenceProvider>
    );
  }

  return pageContent;
}

/* ── Inner component that reads from PresenceContext ─────────── */
// Defined inside the module to keep co-location clean.

function PresenceAvatarsConnected() {
  const ctx = usePresenceContext();
  if (!ctx || ctx.onlineUsers.length === 0) return null;

  return (
    <PresenceAvatars onlineUsers={ctx.onlineUsers} maxVisible={4} size="md" />
  );
}
