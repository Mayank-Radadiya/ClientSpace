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
  "del",
  "strike",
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

export type ContractTextRun = { text: string; struck: boolean };

function parseContractBody(html: string): HTMLElement {
  return DOMPurify.sanitize(html, {
    ...sanitizeOptions,
    RETURN_DOM: true,
  }) as HTMLElement;
}

function readTextRuns(
  body: HTMLElement,
  resolvePlaceholder?: (text: string) => string,
): ContractTextRun[] {
  const runs: ContractTextRun[] = [];

  function append(text: string, struck: boolean) {
    if (!text) return;
    const last = runs.at(-1);
    if (last?.struck === struck) last.text += text;
    else runs.push({ text, struck });
  }

  function visit(node: Node, struck: boolean) {
    if (node.nodeType === 3) {
      const text = node.nodeValue ?? "";
      const resolved = resolvePlaceholder ? resolvePlaceholder(text) : text;
      if (resolved !== text) node.nodeValue = resolved;
      append(resolved, struck);
      return;
    }

    if (node.nodeName === "BR" || node.nodeName === "HR") {
      append(
        node.nodeName === "BR" ? "\n" : "\n─────────────────────\n",
        false,
      );
      return;
    }
    const removed = struck || /^(S|DEL|STRIKE)$/.test(node.nodeName);
    for (const child of node.childNodes) visit(child, removed);
    if (/^(P|H[1-6]|LI|BLOCKQUOTE|PRE)$/.test(node.nodeName))
      append("\n", false);
  }

  visit(body, false);
  return runs;
}

/** Preserve struck amendments when projecting a frozen HTML document to PDF. */
export function contractPdfTextRuns(html: string): ContractTextRun[] {
  return readTextRuns(parseContractBody(html));
}

/** Freeze the sanitized document and derive the PDF text from the same DOM. */
export function canonicalSigningSnapshot(contract: ContractDocument): string {
  const existing = contract.documentSnapshot
    ? readDocumentSnapshot(contract.documentSnapshot)
    : null;
  if (existing?.canonical && contract.documentSnapshot)
    return contract.documentSnapshot;

  const body = parseContractBody(existing?.bodyHtml ?? contract.bodyHtml);
  const values: Record<string, string | null | undefined> = {
    client_name:
      contract.client?.companyName ??
      contract.client?.contactName ??
      contract.client?.email,
    project_name: contract.project?.name,
    start_date: contract.project?.startDate,
    agency_name: contract.organization?.name,
  };

  const bodyPlainText = readTextRuns(body, (text) =>
    text.replace(/\{\{([a-z_]+)\}\}/g, (original, key: string) =>
      Object.hasOwn(values, key) ? (values[key] ?? original) : original,
    ),
  )
    .map(({ text, struck }) =>
      struck && text.trim() ? `[removed: ${text}]` : text,
    )
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return createDocumentSnapshot({
    title: existing?.title ?? contract.title,
    bodyHtml: body.innerHTML,
    bodyPlainText,
    canonical: true,
  });
}
