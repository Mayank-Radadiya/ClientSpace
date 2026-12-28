export function isActiveProject(status: string) {
  return ["not_started", "in_progress", "review", "on_hold"].includes(status);
}
