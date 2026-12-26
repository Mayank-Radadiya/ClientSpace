export const variableKeys = [
  "client.company",
  "client.contact",
  "client.email",
  "project.name",
  "project.deadline",
  "total",
  "currency",
  "today",
] as const;

export type VariableKey = (typeof variableKeys)[number];

export const maxLibraryHtmlLength = 32_000;
