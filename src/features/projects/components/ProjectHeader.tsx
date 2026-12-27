"use client";
// src/features/projects/components/ProjectHeader.tsx
// Top section: project name, breadcrumb, status badge, HealthScoreRing,
// command palette trigger, and report builder button.

import { useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { ChevronRight, FileDown } from "lucide-react";
import { HealthScoreRing } from "./HealthScoreRing";
import { ProjectCommandPalette } from "./ProjectCommandPalette";
import { ReportBuilderPanel } from "./ReportBuilderPanel";
import type { Project, Milestone, Invoice, OrgRole } from "./types";
import { cn } from "@/lib/utils";

const STATUS_STYLES = {
  not_started: {
    label: "Not started",
    bg: "bg-muted",
    text: "text-muted-foreground",
  },
  in_progress: {
    label: "In progress",
    bg: "bg-accent-blue-soft",
    text: "text-accent-blue",
  },
  review: {
    label: "In review",
    bg: "bg-warning-soft",
    text: "text-warning",
  },
  completed: {
    label: "Completed",
    bg: "bg-success-soft",
    text: "text-success",
  },
  on_hold: {
    label: "On hold",
    bg: "bg-muted",
    text: "text-info",
  },
  archived: {
    label: "Archived",
    bg: "bg-muted",
    text: "text-muted-foreground",
  },
} as const;

interface ProjectHeaderProps {
  project: Project;
  healthScore: number;
  milestones: Milestone[];
  invoices: Invoice[];
  role: OrgRole;
  onNavigate: (tab: string) => void;
}

export function ProjectHeader({
  project,
  healthScore,
  milestones,
  invoices,
  role,
  onNavigate,
}: ProjectHeaderProps) {
  const [reportOpen, setReportOpen] = useState(false);
  const st = STATUS_STYLES[project.status];
  const clientEmail = project.client?.email ?? "";

  return (
    <>
      <div className="flex flex-col gap-3 px-8 pt-6 pb-4">
        {/* Breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="text-muted-foreground flex items-center gap-1 text-xs"
        >
          <Link
            href="/projects"
            className="hover:text-foreground focus-visible:ring-ring rounded transition-colors focus-visible:ring-1 focus-visible:outline-none"
          >
            Projects
          </Link>
          <ChevronRight size={12} />
          {project.client?.companyName && (
            <>
              <span>{project.client.companyName}</span>
              <ChevronRight size={12} />
            </>
          )}
          <span className="text-foreground font-medium" aria-current="page">
            {project.name}
          </span>
        </nav>

        {/* Title row */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-3">
              <h1 className="text-foreground text-2xl font-semibold tracking-tight">
                {project.name}
              </h1>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs leading-none font-medium",
                  st.bg,
                  st.text,
                )}
              >
                <span
                  aria-hidden="true"
                  className="size-1.5 rounded-full bg-current"
                />
                {st.label}
              </span>
            </div>
            {project.description && (
              <p className="text-muted-foreground max-w-prose text-sm">
                {project.description}
              </p>
            )}
          </div>

          {/* Right-side controls */}
          <div className="flex flex-shrink-0 items-center gap-3">
            {/* Command palette */}
            {role !== "client" && (
              <ProjectCommandPalette
                projectId={project.id}
                onNavigate={onNavigate}
              />
            )}

            {/* Health ring */}
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.2, duration: 0.4, type: "spring" }}
            >
              <HealthScoreRing score={healthScore} size={80} />
            </motion.div>

            {/* Report builder (admins/owners only) */}
            {(role === "owner" || role === "admin") && (
              <button
                type="button"
                id="open-report-builder-btn"
                onClick={() => setReportOpen(true)}
                className="border-border bg-card text-foreground hover:bg-muted transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium shadow-(--shadow-control) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                aria-label="Open report builder"
                aria-haspopup="dialog"
              >
                <FileDown size={14} />
                Report
              </button>
            )}
          </div>
        </div>

        {/* Tags */}
        {project.tags && project.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {project.tags.map((tag) => (
              <span
                key={tag}
                className="bg-muted text-muted-foreground rounded-full px-2.5 py-0.5 text-xs font-medium"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Report builder panel */}
      <ReportBuilderPanel
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        project={project}
        milestones={milestones}
        invoices={invoices}
        clientEmail={clientEmail}
      />
    </>
  );
}
