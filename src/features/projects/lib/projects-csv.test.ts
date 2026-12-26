import { expect, it } from "vitest";
import { getProjectCardViewModel } from "../components/project-card/ProjectCard.logic";
import type { ProjectCardData } from "../components/project-card/ProjectCard.constants";
import { formatProjectsCsv } from "./projects-csv";

const project: ProjectCardData = {
  id: "project",
  name: '=SUM(1,2) "launch"',
  deadline: "2026-12-25",
  startDate: null,
  createdAt: "2026-12-01T00:00:00Z",
  description: null,
  tags: null,
  budget: null,
  status: "in_progress",
  priority: "high",
  isOverdue: false,
  milestoneProgress: 33,
  client: {
    companyName: "Acme",
    contactName: "Alicia",
    email: "alicia@example.com",
  },
};

it("reads the nested client and persisted milestone progress", () => {
  const view = getProjectCardViewModel(project);
  expect(view.clientName).toBe("Acme");
  expect(view.progressValue).toBe(33);
  expect(
    getProjectCardViewModel({ ...project, milestoneProgress: null })
      .progressValue,
  ).toBeNull();
});

it("exports formula-safe fields, escaped quotes and CRLF", () => {
  expect(formatProjectsCsv([project])).toBe(
    '"Project","Client","Status","Priority","Deadline"\r\n' +
      '"\'=SUM(1,2) ""launch""","Acme","in_progress","high","2026-12-25"',
  );
});

it.each(["   ", ", , ,"])(
  "falls back from an empty company name %j",
  (companyName) => {
    const client = {
      companyName,
      contactName: "Alicia",
      email: "alicia@example.com",
    };
    expect(getProjectCardViewModel({ ...project, client }).clientName).toBe(
      "Alicia",
    );
    expect(
      getProjectCardViewModel({
        ...project,
        client: { ...client, contactName: " , " },
      }).clientName,
    ).toBe("alicia@example.com");
  },
);
