import { updateProject } from "@/features/projects/server/mutations";
import { sendSurveyForProject } from "@/features/csat/server/send-survey";

/** Update a project and attempt survey delivery after a completion transition commits. */
export async function updateProjectWithSurvey(
  ...args: Parameters<typeof updateProject>
): ReturnType<typeof updateProject> {
  const result = await updateProject(...args);
  if (result.completed) {
    const [actor, projectId] = args;
    try {
      await sendSurveyForProject(actor, projectId, "completion");
    } catch {
      console.warn("[csat] Completion survey could not be sent.");
    }
  }
  return result;
}
