import { differenceInDays, format, isToday } from "date-fns";
import {
  DEADLINE_ICONS,
  PRIORITY_CONFIG,
  STATUS_CONFIG,
  type ProjectCardData,
  type ProjectPriority,
  type ProjectStatus,
} from "./ProjectCard.constants";
import { PROJECT_CARD_COPY, PROJECT_CARD_FORMATS } from "./ProjectCard.content";
import { formatCurrency } from "../../utils/formatters";
import { PRIORITY_LABELS, STATUS_LABELS } from "../../schemas";

type DeadlineInfo = {
  text: string;
  className: string;
  bgClassName: string;
  icon: (typeof DEADLINE_ICONS)[keyof typeof DEADLINE_ICONS];
};

function getDeadlineInfo(
  deadline: Date | null,
  isOverdue: boolean,
): DeadlineInfo | null {
  if (!deadline) return null;

  if (isOverdue) {
    const daysOverdue = Math.abs(differenceInDays(new Date(), deadline));
    return {
      text: `${daysOverdue}d overdue`,
      className: "text-danger font-semibold",
      bgClassName: "bg-danger-soft border border-danger/20",
      icon: DEADLINE_ICONS.overdue,
    };
  }

  if (isToday(deadline)) {
    return {
      text: PROJECT_CARD_COPY.dueToday,
      className: "text-warning font-semibold",
      bgClassName: "bg-warning-soft border border-warning/20",
      icon: DEADLINE_ICONS.overdue,
    };
  }

  const daysUntil = differenceInDays(deadline, new Date());
  if (daysUntil <= 7 && daysUntil > 0) {
    return {
      text: `${daysUntil}d left`,
      className: "text-warning",
      bgClassName: "bg-warning-soft border border-warning/20",
      icon: DEADLINE_ICONS.soon,
    };
  }

  return {
    text: format(deadline, PROJECT_CARD_FORMATS.longDate),
    className: "text-muted-foreground",
    bgClassName: "",
    icon: DEADLINE_ICONS.date,
  };
}

/**
 * Parse a raw name string that may contain comma-separated junk (e.g. "Jon,,,,,").
 * Returns the display name.
 */
function cleanName(raw: string) {
  return raw
    .split(",")
    .map((s) => s.trim())
    .find((s) => s.length > 0);
}

function getClientInitials(name: string) {
  if (name === "Unassigned" || !name) return "--";

  const words = name.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (
      (words[0]?.charAt(0) ?? "") + (words[words.length - 1]?.charAt(0) ?? "")
    ).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export function getFormattedClientName(
  project: Pick<
    ProjectCardData,
    "client" | "clientCompanyName" | "clientEmail"
  >,
): string {
  return (
    [
      project.client?.companyName,
      project.client?.contactName,
      project.client?.email,
      project.clientCompanyName,
      project.clientEmail,
    ]
      .map((name) => name && cleanName(name))
      .find(Boolean) || "Unassigned"
  );
}

function getClientAvatarColor(name: string) {
  if (name === "Unassigned") return "bg-muted text-muted-foreground";
  const colors = [
    "bg-muted text-foreground",
    "bg-accent-blue-soft text-accent-blue",
    "bg-success-soft text-success",
    "bg-warning-soft text-warning",
    "bg-danger-soft text-danger",
    "bg-muted text-info",
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
}

function getStatusLabel(status: ProjectStatus) {
  return STATUS_LABELS[status]?.toUpperCase() ?? status.toUpperCase();
}

function getPriorityLabel(priority: ProjectPriority) {
  return PRIORITY_LABELS[priority] ?? priority;
}

function getTimelineLabel(startDate: Date | null, deadlineDate: Date | null) {
  if (!startDate && !deadlineDate) {
    return PROJECT_CARD_COPY.noTimeline;
  }

  if (startDate && deadlineDate) {
    return `${format(startDate, PROJECT_CARD_FORMATS.shortDate)}${PROJECT_CARD_COPY.timelineSeparator}${format(deadlineDate, PROJECT_CARD_FORMATS.shortDate)}`;
  }

  if (startDate) {
    return format(startDate, PROJECT_CARD_FORMATS.shortDate);
  }

  return deadlineDate
    ? format(deadlineDate, PROJECT_CARD_FORMATS.shortDate)
    : PROJECT_CARD_COPY.noTimeline;
}

export function getProjectCardViewModel(project: ProjectCardData) {
  const deadlineDate = project.deadline ? new Date(project.deadline) : null;
  const startDate = project.startDate ? new Date(project.startDate) : null;
  const statusCfg = STATUS_CONFIG[project.status];
  const priorityCfg = PRIORITY_CONFIG[project.priority];

  const clientName = getFormattedClientName(project);

  return {
    project,
    statusCfg,
    priorityCfg,
    statusLabel: getStatusLabel(project.status),
    priorityLabel: getPriorityLabel(project.priority),
    deadlineDate,
    startDate,
    progressValue:
      project.milestoneProgress ??
      (project.status === "completed" ? 100 : null),
    deadlineInfo: getDeadlineInfo(deadlineDate, project.isOverdue),
    timelineLabel: getTimelineLabel(startDate, deadlineDate),
    createdAtLabel: format(
      new Date(project.createdAt),
      PROJECT_CARD_FORMATS.shortDate,
    ),
    clientInitials: getClientInitials(clientName),
    clientAvatarColor: getClientAvatarColor(clientName),
    budgetFormatted:
      project.budget === null ? null : formatCurrency(project.budget),
    clientName: clientName,
  };
}
