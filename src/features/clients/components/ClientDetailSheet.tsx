import { Mail, List, Loader2 } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import type { ClientListItem } from "../client.types";
import { STATUS_DOT, CUBIC_BEZIER } from "../constants";
import { statusLabel, formatRelative } from "../utils/formatters";
import {
  formatCurrencyAmount,
  formatCurrencyTotals,
} from "@/lib/analytics-format";
import { AnimatedCounter } from "./AnimatedCounter";
import { trpc, type RouterOutputs } from "@/trpc/client";

export type ClientSheetTab = "overview" | "projects" | "invoices" | "activity";

type ClientQueries = RouterOutputs["clients"];

type QueryState<T> = { data: T | undefined; isLoading: boolean };

type DetailSheetProps = {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  selectedClient: ClientListItem | null;
  tab: ClientSheetTab;
  setTab: (tab: ClientSheetTab) => void;
  projectsQuery: QueryState<ClientQueries["getClientProjects"]>;
  invoicesQuery: QueryState<ClientQueries["getClientInvoices"]>;
  activityQuery: QueryState<ClientQueries["getClientActivity"]>;
  onClientArchived: () => void;
};

export function ClientDetailSheet({
  isOpen,
  setIsOpen,
  selectedClient,
  tab,
  setTab,
  projectsQuery,
  invoicesQuery,
  activityQuery,
  onClientArchived,
}: DetailSheetProps) {
  const utils = trpc.useUtils();
  const reducedMotion = useReducedMotion();

  const archiveMutation = trpc.clients.archiveClient.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.clients.getBootstrap.invalidate(),
        utils.dashboard.getMetrics.invalidate(),
        utils.analytics.getDashboardStats.invalidate(),
      ]);
      onClientArchived();
      setIsOpen(false);
    },
  });

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetContent
        side="right"
        className="border-border bg-popover w-full max-w-[520px] border-l p-0 shadow-(--shadow-popover) focus-visible:outline-none"
      >
        <div className="flex h-full w-full flex-col overflow-y-auto pt-12">
          {selectedClient ? (
            <motion.div
              initial={reducedMotion ? false : "hidden"}
              animate="visible"
              variants={{
                hidden: { opacity: 0 },
                visible: {
                  opacity: 1,
                  transition: {
                    staggerChildren: reducedMotion ? 0 : 0.04,
                    delayChildren: reducedMotion ? 0 : 0.04,
                  },
                },
              }}
              className="px-6 pb-10 sm:px-8"
            >
              <motion.div
                variants={{
                  hidden: { y: 12, opacity: 0 },
                  visible: {
                    y: 0,
                    opacity: 1,
                    transition: {
                      ease: CUBIC_BEZIER,
                      duration: reducedMotion ? 0 : 0.18,
                    },
                  },
                }}
                className="mb-6 flex items-start gap-4"
              >
                {/* Typographic Avatar */}
                <div className="border-border bg-muted relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-(--radius-panel) border shadow-(--shadow-control)">
                  <span className="text-foreground text-xl font-semibold">
                    {(
                      selectedClient.companyName ||
                      selectedClient.contactName ||
                      selectedClient.email ||
                      "?"
                    )
                      .charAt(0)
                      .toUpperCase()}
                  </span>
                </div>

                <div className="flex min-w-0 flex-col justify-center">
                  <h2 className="text-foreground truncate text-2xl leading-tight font-semibold tracking-tight">
                    {selectedClient.companyName ??
                      selectedClient.contactName ??
                      selectedClient.email}
                  </h2>
                  <p className="text-muted-foreground mt-1.5 flex items-center gap-1.5 text-xs">
                    <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{selectedClient.email}</span>
                  </p>
                </div>
              </motion.div>

              <motion.div
                variants={{
                  hidden: { y: 12, opacity: 0 },
                  visible: {
                    y: 0,
                    opacity: 1,
                    transition: {
                      ease: CUBIC_BEZIER,
                      duration: reducedMotion ? 0 : 0.18,
                    },
                  },
                }}
                className="mb-6 grid grid-cols-2 gap-3"
              >
                <div className="border-border bg-card relative overflow-hidden rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)">
                  <p className="text-muted-foreground mb-1.5 text-xs font-medium">
                    Outstanding
                  </p>
                  <p className="text-accent-blue text-2xl leading-none font-semibold wrap-anywhere tabular-nums">
                    {formatCurrencyTotals(selectedClient.outstandingByCurrency)}
                  </p>
                </div>
                <div className="border-border bg-card rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)">
                  <p className="text-muted-foreground mb-1.5 text-xs font-medium">
                    Projects
                  </p>
                  <p className="text-foreground text-2xl leading-none font-semibold tabular-nums">
                    <AnimatedCounter
                      value={selectedClient.activeProjectCount}
                    />
                  </p>
                </div>
              </motion.div>

              {/* Custom Tabs */}
              <motion.div
                variants={{
                  hidden: { y: 12, opacity: 0 },
                  visible: {
                    y: 0,
                    opacity: 1,
                    transition: {
                      ease: CUBIC_BEZIER,
                      duration: reducedMotion ? 0 : 0.18,
                    },
                  },
                }}
                role="tablist"
                aria-label="Client details"
                className="border-border mb-5 flex w-full items-center gap-2 border-b"
              >
                {(
                  [
                    "overview",
                    "projects",
                    "invoices",
                    "activity",
                  ] as ClientSheetTab[]
                ).map((t) => (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === t}
                    key={t}
                    onClick={() => setTab(t)}
                    className={cn(
                      "transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-popover relative cursor-pointer rounded-t-lg px-2.5 py-2 text-sm font-medium capitalize focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:min-h-11",
                      tab === t
                        ? "text-accent-blue"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {t}
                    {tab === t && (
                      <motion.div
                        layoutId="sheet-tab-indicator"
                        transition={
                          reducedMotion
                            ? { duration: 0 }
                            : { duration: 0.16, ease: CUBIC_BEZIER }
                        }
                        className="bg-accent-blue absolute bottom-0 left-0 h-[2px] w-full"
                      />
                    )}
                  </button>
                ))}
              </motion.div>

              <motion.div
                key={tab}
                initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: reducedMotion ? 0 : 0.15,
                  ease: CUBIC_BEZIER,
                }}
                className="space-y-5"
              >
                {tab === "overview" && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="border-border bg-card rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)">
                        <p className="text-muted-foreground mb-2 text-xs font-medium">
                          Status
                        </p>
                        <div className="border-border bg-muted inline-flex items-center gap-2 rounded-full border px-2.5 py-1">
                          <div
                            className={cn(
                              "h-1.5 w-1.5 rounded-full",
                              STATUS_DOT[selectedClient.displayStatus],
                            )}
                          />
                          <span className="text-foreground text-xs font-medium capitalize">
                            {statusLabel(selectedClient.displayStatus)}
                          </span>
                        </div>
                      </div>
                      <div className="border-border bg-card rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)">
                        <p className="text-muted-foreground mb-1.5 text-xs font-medium">
                          Total revenue
                        </p>
                        <p className="text-foreground text-xl font-semibold wrap-anywhere tabular-nums">
                          {formatCurrencyTotals(
                            selectedClient.revenueByCurrency,
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="border-border bg-card rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)">
                      <h4 className="text-muted-foreground mb-3 text-xs font-medium">
                        Quick actions
                      </h4>
                      <div className="grid gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            selectedClient &&
                            archiveMutation.mutate({
                              clientId: selectedClient.id,
                            })
                          }
                          disabled={archiveMutation.isPending}
                          className="border-border bg-muted/40 hover:bg-muted hover:border-border-strong transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-popover flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border py-3.5 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 motion-safe:active:scale-[0.985] pointer-coarse:min-h-11"
                        >
                          <div className="bg-background border-border flex h-8 w-8 items-center justify-center rounded-full border">
                            {archiveMutation.isPending ? (
                              <Loader2
                                className="h-4 w-4 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <List className="h-4 w-4" aria-hidden="true" />
                            )}
                          </div>
                          <span className="text-foreground text-xs font-medium">
                            Archive
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Recent Activity limited view */}
                    <div>
                      <div className="mb-3 flex items-center justify-between">
                        <h4 className="text-muted-foreground text-xs font-medium">
                          Recent activity
                        </h4>
                        <button
                          type="button"
                          onClick={() => setTab("activity")}
                          className="text-link hover:text-link/80 transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-popover cursor-pointer rounded-md px-1.5 py-0.5 text-xs font-medium hover:underline focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:min-h-11"
                        >
                          View all
                        </button>
                      </div>
                      <div className="space-y-2">
                        {activityQuery.isLoading ? (
                          <div className="border-border flex h-16 items-center justify-center rounded-(--radius-panel) border">
                            <Loader2
                              className="text-muted-foreground h-4 w-4 animate-spin"
                              aria-hidden="true"
                            />
                          </div>
                        ) : (
                          (activityQuery.data ?? []).slice(0, 3).map((act) => (
                            <div
                              key={act.id}
                              className="border-border bg-card hover:bg-muted/40 transition-control flex items-center justify-between rounded-lg border px-4 py-3"
                            >
                              <span className="text-foreground text-sm font-medium capitalize">
                                {act.eventType.replace(/_/g, " ")}
                              </span>
                              <span className="text-muted-foreground text-xs tabular-nums">
                                {formatRelative(act.createdAt.toISOString())}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {tab === "projects" && (
                  <div className="space-y-3">
                    {projectsQuery.isLoading ? (
                      <div className="border-border flex h-32 items-center justify-center rounded-(--radius-panel) border">
                        <Loader2
                          className="text-accent-blue h-5 w-5 animate-spin"
                          aria-hidden="true"
                        />
                      </div>
                    ) : (projectsQuery.data ?? []).length === 0 ? (
                      <div className="border-border rounded-(--radius-panel) border border-dashed p-8 text-center">
                        <p className="text-muted-foreground text-xs font-medium">
                          No projects found
                        </p>
                      </div>
                    ) : (
                      (projectsQuery.data ?? []).map((project) => (
                        <div
                          key={project.id}
                          className="border-border bg-card hover:border-border-strong transition-control flex items-center justify-between gap-2 rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)"
                        >
                          <p className="text-foreground min-w-0 truncate text-sm font-semibold">
                            {project.name}
                          </p>
                          <Badge variant="outline" className="capitalize">
                            {project.status.replace(/_/g, " ")}
                          </Badge>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {tab === "invoices" && (
                  <div className="space-y-3">
                    {invoicesQuery.isLoading ? (
                      <div className="border-border flex h-32 items-center justify-center rounded-(--radius-panel) border">
                        <Loader2
                          className="text-accent-blue h-5 w-5 animate-spin"
                          aria-hidden="true"
                        />
                      </div>
                    ) : (invoicesQuery.data ?? []).length === 0 ? (
                      <div className="border-border rounded-(--radius-panel) border border-dashed p-8 text-center">
                        <p className="text-muted-foreground text-xs font-medium">
                          No invoices found
                        </p>
                      </div>
                    ) : (
                      (invoicesQuery.data ?? []).map((invoice) => (
                        <div
                          key={invoice.id}
                          className="border-border bg-card hover:border-border-strong transition-control flex items-center justify-between gap-2 rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)"
                        >
                          <div>
                            <p className="text-foreground font-mono text-xs font-medium tabular-nums">
                              INV-{invoice.number}
                            </p>
                            <p className="text-accent-blue mt-1 text-base font-semibold tabular-nums">
                              {formatCurrencyAmount(
                                invoice.amountCents,
                                invoice.currency,
                              )}
                            </p>
                          </div>
                          <Badge variant="outline" className="capitalize">
                            {invoice.status}
                          </Badge>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {tab === "activity" && (
                  <div className="border-border relative ml-4 space-y-4 border-l pl-4">
                    {activityQuery.isLoading ? (
                      <div className="flex h-32 items-center justify-center">
                        <Loader2
                          className="text-muted-foreground h-5 w-5 animate-spin"
                          aria-hidden="true"
                        />
                      </div>
                    ) : (activityQuery.data ?? []).length === 0 ? (
                      <p className="text-muted-foreground text-xs">
                        No timeline events recorded.
                      </p>
                    ) : (
                      (activityQuery.data ?? []).map((act) => (
                        <div key={act.id} className="relative">
                          <div className="border-accent-blue bg-popover absolute top-1.5 -left-[21px] h-2 w-2 rounded-full border-2" />
                          <p className="text-foreground text-sm font-medium capitalize">
                            {act.eventType.replace(/_/g, " ")}
                          </p>
                          <p className="text-muted-foreground mt-0.5 text-xs tabular-nums">
                            {new Date(act.createdAt).toLocaleString(undefined, {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </motion.div>
            </motion.div>
          ) : (
            <div className="flex h-full items-center justify-center p-8">
              <p className="text-muted-foreground text-xs font-medium">
                No client selected
              </p>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
