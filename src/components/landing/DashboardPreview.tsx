import {
  ArrowUpRight,
  Bell,
  ChevronRight,
  FileCheck2,
  FileText,
  FolderKanban,
  LayoutGrid,
  MessagesSquare,
  PanelLeft,
  ReceiptText,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LifecycleRail } from "@/components/ui/lifecycle-rail";

const navigation = [
  { label: "Overview", icon: LayoutGrid },
  { label: "Projects", icon: FolderKanban },
  { label: "Files", icon: FileText },
  { label: "Messages", icon: MessagesSquare },
  { label: "Invoices", icon: ReceiptText },
];

const summary = [
  { label: "Active projects", count: 1, icon: FolderKanban },
  { label: "Pending reviews", count: 1, icon: FileCheck2 },
  { label: "Open invoices", count: 1, icon: ReceiptText },
];

export function DashboardPreview() {
  return (
    <div
      role="group"
      aria-labelledby="dashboard-preview-label"
      className="bg-sidebar mt-10 min-w-0 rounded-2xl border p-1.5 sm:mt-14 sm:p-2.5"
    >
      <div className="bg-background overflow-hidden rounded-xl border">
        <div className="bg-card flex h-10 items-center justify-between border-b px-3 sm:px-4">
          <div aria-hidden="true" className="flex items-center gap-1.5">
            <span className="bg-muted-foreground/50 size-1.5 rounded-full" />
            <span className="bg-muted-foreground/50 size-1.5 rounded-full" />
            <span className="bg-muted-foreground/50 size-1.5 rounded-full" />
          </div>
          <p
            id="dashboard-preview-label"
            className="text-muted-foreground text-xs font-medium"
          >
            Example preview
          </p>
          <PanelLeft
            aria-hidden="true"
            className="text-muted-foreground size-3.5"
          />
        </div>
        <div className="grid md:grid-cols-[10rem_minmax(0,1fr)] lg:grid-cols-[12rem_minmax(0,1fr)]">
          <aside
            aria-label="Example sidebar"
            className="bg-sidebar hidden flex-col border-r p-3 md:flex"
          >
            <p className="mb-4 px-2 pt-2 text-sm font-semibold">ClientSpace</p>
            <ul className="space-y-1">
              {navigation.map(({ label, icon: Icon }, index) => (
                <li
                  key={label}
                  className={
                    index === 0
                      ? "bg-muted flex items-center gap-2 rounded-md px-2 py-2 text-xs font-medium"
                      : "text-muted-foreground flex items-center gap-2 px-2 py-2 text-xs"
                  }
                >
                  <Icon aria-hidden="true" className="size-3.5" />
                  {label}
                </li>
              ))}
            </ul>
          </aside>
          <div className="min-w-0">
            <div className="text-muted-foreground flex items-center gap-2 border-b px-3 py-2.5 text-xs sm:px-5">
              <span>Workspace</span>
              <ChevronRight aria-hidden="true" className="size-3" />
              <span className="text-foreground font-medium">Overview</span>
              <Bell aria-hidden="true" className="ml-auto size-3.5" />
            </div>
            <div className="space-y-3 p-3 sm:space-y-4 sm:p-5 lg:space-y-5 lg:p-6">
              <div>
                <p className="text-base font-semibold tracking-tight sm:text-xl">
                  Project overview
                </p>
                <p className="text-muted-foreground mt-0.5 text-xs">
                  Website refresh
                </p>
              </div>
              <dl className="grid grid-cols-3 gap-1.5 sm:gap-3">
                {summary.map(({ label, count, icon: Icon }) => (
                  <div
                    key={label}
                    className="bg-card flex min-w-0 flex-col justify-between gap-2 rounded-xl border px-2.5 py-2 sm:p-3 lg:p-4"
                  >
                    <dt className="text-muted-foreground flex justify-between gap-2 text-xs leading-tight">
                      {label}{" "}
                      <Icon
                        aria-hidden="true"
                        className="hidden size-3.5 shrink-0 sm:block"
                      />
                    </dt>
                    <dd className="text-lg leading-none font-semibold tabular-nums sm:text-2xl">
                      {count}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="grid gap-3 lg:grid-cols-[1.25fr_1fr]">
                <div className="bg-card rounded-xl border">
                  <p className="border-b px-3 py-2.5 text-xs font-semibold lg:px-4 lg:py-3">
                    Needs attention
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5 px-3 py-3 lg:px-4 lg:py-5">
                    <div className="bg-muted flex size-8 items-center justify-center rounded-md">
                      <FileCheck2 aria-hidden="true" className="size-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium wrap-anywhere">
                        Homepage proof
                      </p>
                      <p className="text-muted-foreground text-xs">
                        File review
                      </p>
                    </div>
                    <Badge variant="warning" dot>
                      Pending
                    </Badge>
                  </div>
                  <LifecycleRail
                    kind="file"
                    status="pending_review"
                    className="border-t px-3 py-2.5 lg:px-4 lg:py-3"
                  />
                </div>
                <div className="bg-card self-start rounded-xl border">
                  <p className="border-b px-3 py-2.5 text-xs font-semibold lg:px-4 lg:py-3">
                    Open invoices
                  </p>
                  <div className="flex items-center gap-2.5 px-3 py-3 lg:px-4 lg:py-5">
                    <ReceiptText
                      aria-hidden="true"
                      className="text-muted-foreground size-4 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-xs font-medium tabular-nums">
                        INV-001
                      </p>
                      <p className="text-muted-foreground text-xs">
                        Website refresh
                      </p>
                    </div>
                    <Badge variant="warning" dot>
                      Sent
                    </Badge>
                    <ArrowUpRight
                      aria-hidden="true"
                      className="text-muted-foreground size-3.5 shrink-0"
                    />
                  </div>
                  <LifecycleRail
                    kind="invoice"
                    status="sent"
                    className="border-t px-3 py-2.5 lg:px-4 lg:py-3"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
