import { formatCsv } from "@/features/reports/lib/report-format";
import type { ProjectCardData } from "../components/project-card/ProjectCard.constants";
import { getFormattedClientName } from "../components/project-card/ProjectCard.logic";

type CsvProject = Pick<
  ProjectCardData,
  | "name"
  | "status"
  | "priority"
  | "deadline"
  | "client"
  | "clientCompanyName"
  | "clientEmail"
>;

export function formatProjectsCsv(projects: readonly CsvProject[]) {
  return formatCsv([
    ["Project", "Client", "Status", "Priority", "Deadline"],
    ...projects.map((project) => [
      project.name,
      getFormattedClientName(project),
      project.status,
      project.priority,
      project.deadline ?? "",
    ]),
  ]);
}
