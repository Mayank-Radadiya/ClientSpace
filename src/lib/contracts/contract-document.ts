import DOMPurify from "isomorphic-dompurify";
import { createDocumentSnapshot, readDocumentSnapshot } from "./signing-hash";

const allowedTags = [
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "s",
  "u",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "hr",
  "blockquote",
  "span",
  "a",
  "pre",
  "code",
];
const sanitizeOptions = {
  ALLOWED_TAGS: allowedTags,
  ALLOWED_ATTR: ["href", "start"],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
  FORCE_BODY: true,
};

export function sanitizeContractHtml(html: string): string {
  return DOMPurify.sanitize(html, sanitizeOptions);
}

type ContractDocument = {
  title: string;
  bodyHtml: string;
  documentSnapshot?: string | null;
  client?: {
    companyName: string | null;
    contactName: string | null;
    email: string | null;
  } | null;
  project?: { name: string; startDate: string | null } | null;
  organization?: { name: string } | null;
};

export const signingDocumentRelations = {
  client: { columns: { companyName: true, contactName: true, email: true } },
  project: { columns: { name: true, startDate: true } },
  organization: { columns: { name: true, logoUrl: true } },
} as const;

/** Freeze the sanitized document and derive the PDF text from the same DOM. */
export function canonicalSigningSnapshot(contract: ContractDocument): string {
  const existing = contract.documentSnapshot
    ? readDocumentSnapshot(contract.documentSnapshot)
    : null;
  if (existing?.canonical && contract.documentSnapshot)
    return contract.documentSnapshot;

  const body = DOMPurify.sanitize(existing?.bodyHtml ?? contract.bodyHtml, {
    ...sanitizeOptions,
    RETURN_DOM: true,
  }) as HTMLElement;
  const values: Record<string, string | null | undefined> = {
    client_name:
      contract.client?.companyName ??
      contract.client?.contactName ??
      contract.client?.email,
    project_name: contract.project?.name,
    start_date: contract.project?.startDate,
    agency_name: contract.organization?.name,
  };

  function resolveText(node: Node): string {
    if (node.nodeType === 3) {
      const text = (node.nodeValue ?? "").replace(
        /\{\{([a-z_]+)\}\}/g,
        (original, key: string) =>
          Object.hasOwn(values, key) ? (values[key] ?? original) : original,
      );
      node.nodeValue = text;
      return text;
    }

    if (node.nodeName === "BR") return "\n";
    if (node.nodeName === "HR") return "\n─────────────────────\n";
    const content = Array.from(node.childNodes, resolveText).join("");
    return /^(P|H[1-6]|LI|BLOCKQUOTE|PRE)$/.test(node.nodeName)
      ? `${content}\n`
      : content;
  }

  const bodyPlainText = resolveText(body)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return createDocumentSnapshot({
    title: existing?.title ?? contract.title,
    bodyHtml: body.innerHTML,
    bodyPlainText,
    canonical: true,
  });
}
