import { a } from "./fixtures";

export const invoiceInput = {
  clientId: a.client,
  projectId: a.project,
  currency: "USD" as const,
  taxRateBasisPoints: 0,
  items: [{ description: "Work", quantity: 1, unitPriceCents: 1200 }],
};

export const projectInput = {
  clientId: a.client,
  name: "Fixture project",
  description: "Fixture project description",
  startDate: null,
  deadline: new Date("2030-01-01"),
};

export const uploadInput = {
  projectId: a.project,
  fileName: "new.pdf",
  fileType: "application/pdf",
  fileSize: 500,
};

export const brandingInput = {
  brandName: "Updated brand",
  accentColor: null,
  accentColorDark: null,
  poweredByHidden: false,
  customEmailFromName: null,
};

export const contactInput = {
  name: "Fixture contact",
  email: "contact@example.invalid",
  clientId: a.client,
  category: "lead" as const,
};
