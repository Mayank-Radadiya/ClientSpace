import { memo } from "react";
import type { ProjectCardData } from "./ProjectCard.constants";
import { getProjectCardViewModel } from "./ProjectCard.logic";
import { ProjectCardUI } from "./ProjectCard.ui";

type ProjectCardProps = {
  project: ProjectCardData;
  viewMode?: "grid" | "list";
  canManage?: boolean;
  canInvoice?: boolean;
};

export const ProjectCard = memo(function ProjectCard({
  project,
  viewMode = "grid",
  canManage = true,
  canInvoice = false,
}: ProjectCardProps) {
  return (
    <ProjectCardUI
      vm={getProjectCardViewModel(project)}
      viewMode={viewMode}
      canManage={canManage}
      canInvoice={canInvoice}
    />
  );
});
