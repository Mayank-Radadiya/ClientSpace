import {
  ArrowUpRight,
  Check,
  Circle,
  FileCheck2,
  FileSignature,
  FolderKanban,
  ReceiptText,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LifecycleRail } from "@/components/ui/lifecycle-rail";

const features = [
  {
    title: "File proofing & annotations",
    icon: FileCheck2,
    label: "File review",
    bullets: [
      "Share a new version and keep feedback attached to the file.",
      "Annotate the work, reply to comments and resolve them.",
      "Let clients approve a version or request changes.",
    ],
    preview: <FilePreview />,
  },
  {
    title: "Project milestones & onboarding",
    icon: FolderKanban,
    label: "Project timeline",
    bullets: [
      "Give your client a timeline of milestones and deadlines.",
      "Add required onboarding steps to the client checklist.",
      "Share project updates through status digests.",
    ],
    preview: <ProjectPreview />,
  },
  {
    title: "Contracts & signing",
    icon: FileSignature,
    label: "Contract details",
    bullets: [
      "Draft an agreement from reusable templates and clauses.",
      "Send a signing link so your client can review, sign or decline.",
      "See where each contract stands.",
    ],
    preview: (
      <div className="bg-card rounded-xl border p-4">
        <p className="font-medium">Project agreement</p>
        <p className="text-muted-foreground mt-1 text-xs">
          Scope of work and deliverables
        </p>
        <LifecycleRail
          kind="contract"
          status="sent"
          className="mt-4 border-t pt-3 sm:max-lg:flex-col sm:max-lg:items-start sm:max-lg:[&>li]:ps-0 sm:max-lg:[&>li]:before:hidden"
        />
      </div>
    ),
  },
  {
    title: "Invoices & scheduled billing",
    icon: ReceiptText,
    label: "Invoice details",
    bullets: [
      "Create invoices from line items or selected time entries.",
      "Schedule recurring invoices and send payment reminders.",
      "Let clients download PDFs or pay eligible invoices with Stripe connected.",
    ],
    preview: (
      <div className="bg-card rounded-xl border">
        <div className="flex items-center gap-3 px-4 py-3">
          <ReceiptText
            aria-hidden="true"
            className="text-muted-foreground size-4"
          />
          <p className="flex-1 font-mono tabular-nums">INV-001</p>
          <Badge dot variant="warning">
            Sent
          </Badge>
          <ArrowUpRight
            aria-hidden="true"
            className="text-muted-foreground size-4"
          />
        </div>
        <LifecycleRail
          kind="invoice"
          status="sent"
          className="border-t px-4 py-3"
        />
      </div>
    ),
  },
];

function FilePreview() {
  return (
    <div className="bg-card grid gap-3 rounded-xl border p-3 sm:grid-cols-[1fr_9rem] lg:grid-cols-[1fr_11rem]">
      <div className="bg-sidebar rounded-lg border p-3" aria-hidden="true">
        <div className="bg-card grid h-full min-h-20 grid-cols-3 gap-1.5 rounded-md border p-2">
          <span className="bg-muted col-span-3 rounded-sm" />
          <span className="bg-muted col-span-2 rounded-sm" />
          <span className="bg-muted relative rounded-sm">
            <span className="bg-primary text-primary-foreground absolute -top-1 -right-1 grid size-4 place-items-center rounded-full text-[10px]">
              1
            </span>
          </span>
        </div>
      </div>
      <div className="flex flex-wrap content-start items-start gap-2 py-1">
        <p className="w-full font-medium">Homepage proof</p>
        <Badge dot variant="warning">
          Pending review
        </Badge>
        <p className="text-muted-foreground w-full border-t pt-2 text-xs">
          1 annotation
        </p>
      </div>
    </div>
  );
}

function ProjectPreview() {
  return (
    <ul className="bg-card divide-y rounded-xl border px-3 sm:px-4">
      <li className="flex items-center gap-2 py-3">
        <Check
          aria-hidden="true"
          className="text-muted-foreground size-4 shrink-0"
        />
        <span className="flex-1">Share project brief</span>
        <Badge dot variant="success">
          Completed
        </Badge>
      </li>
      <li className="flex items-center gap-2 py-3">
        <Circle
          aria-hidden="true"
          className="text-muted-foreground size-3.5 shrink-0"
        />
        <span className="flex-1">Review first draft</span>
        <Badge dot variant="warning">
          Pending
        </Badge>
      </li>
    </ul>
  );
}

export function FeatureShowcase() {
  return (
    <section
      id="features"
      aria-labelledby="features-heading"
      className="bg-sidebar scroll-mt-16 border-y"
    >
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20">
        <h2
          id="features-heading"
          className="text-center text-3xl font-semibold tracking-tight sm:text-4xl"
        >
          From project setup to payment
        </h2>
        <div className="mt-8 divide-y md:mt-10">
          {features.map(
            ({ title, bullets, icon: Icon, label, preview }, index) => (
              <article
                key={title}
                className="grid items-center gap-6 py-8 last:pb-0 md:grid-cols-2 md:gap-12 md:py-10 lg:gap-20"
              >
                <div className={index % 2 === 0 ? "md:order-2" : undefined}>
                  <h3 className="text-2xl font-semibold tracking-tight">
                    {title}
                  </h3>
                  <ul className="text-muted-foreground mt-4 space-y-2.5 text-sm leading-relaxed">
                    {bullets.map((bullet) => (
                      <li key={bullet} className="flex items-start gap-2.5">
                        <Check
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0"
                        />
                        {bullet}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="bg-background min-w-0 rounded-xl border text-sm">
                  <div className="text-muted-foreground flex items-center gap-2 border-b px-3 py-2.5 text-xs sm:px-4">
                    <Icon aria-hidden="true" className="size-3.5" />
                    <span className="font-medium">{label}</span>
                    <span className="ml-auto">Example preview</span>
                  </div>
                  <div className="p-3 sm:p-4">{preview}</div>
                </div>
              </article>
            ),
          )}
        </div>
      </div>
    </section>
  );
}
