import DOMPurify from "isomorphic-dompurify";
import { sanitizeContractHtml } from "@/lib/contracts/contract-document";
import { variableKeys, type VariableKey } from "./variables";

const keys: ReadonlySet<string> = new Set(variableKeys);
const tokens = /\{\{([^{}]*)\}\}/g;
const legacyTokens =
  /\{(?=\{(?:client_name|project_name|start_date|agency_name)\}\})/g;

export type MergeValues = Partial<Record<VariableKey, string | null>>;
type Warning = {
  key: string;
  reason: "missing" | "unknown" | "attribute" | "split";
};

function isVariableKey(key: string): key is VariableKey {
  return keys.has(key);
}

function parseLibraryHtml(html: string) {
  // Start with the same allowlist used by contract detail, signing and PDF.
  return DOMPurify.sanitize(sanitizeContractHtml(html), {
    FORCE_BODY: true,
    RETURN_DOM: true,
  }) as HTMLElement;
}

function textNodes(body: HTMLElement) {
  const walker = body.ownerDocument.createTreeWalker(body, 4); // SHOW_TEXT
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
}

function splitTokenKeys(body: HTMLElement) {
  const breaks =
    "p, h1, h2, h3, h4, h5, h6, ul, ol, li, blockquote, pre, br, hr";
  const walker = body.ownerDocument.createTreeWalker(body, 5); // SHOW_ELEMENT | SHOW_TEXT
  const split = new Set<string>();
  let parts: string[] = [];
  let block: Element | null | undefined;

  function scanRun() {
    if (parts.length > 1) {
      let partIndex = 0;
      let partEnd = parts[partIndex]?.length ?? 0;
      for (const match of parts.join("").matchAll(tokens)) {
        while (match.index >= partEnd) {
          partIndex++;
          partEnd += parts[partIndex]?.length ?? 0;
        }
        if (match.index + match[0].length > partEnd) {
          split.add(match[1]?.trim() ?? "");
        }
      }
    }
    parts = [];
  }

  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.nodeType === 1) {
      if ((node as Element).matches(breaks)) scanRun();
    } else {
      const parentBlock = node.parentElement?.closest(breaks);
      if (block !== parentBlock) scanRun();
      block = parentBlock;
      parts.push((node as Text).data);
    }
  }
  scanRun();
  return split;
}

/** Sanitize library source while retaining unresolved text for future uses. */
export function prepareLibraryHtml(source: string) {
  const body = parseLibraryHtml(source);
  const variables = new Set<VariableKey>();
  for (const node of textNodes(body)) {
    for (const [, name] of node.data.matchAll(tokens)) {
      const key = name?.trim() ?? "";
      if (isVariableKey(key)) variables.add(key);
    }
  }
  return { html: body.innerHTML, variables: [...variables] };
}

function appendLiteral(node: HTMLElement | DocumentFragment, text: string) {
  // The signer resolves legacy placeholders one text node at a time.
  // Keep literal legacy-looking text visible without handing it to that pass.
  const parts = text.split(legacyTokens);
  node.append(parts[0] ?? "");
  for (const part of parts.slice(1)) {
    const span = node.ownerDocument.createElement("span");
    span.textContent = part;
    node.append("{", span);
  }
}

/** Render only text placeholders. DOM serialization HTML-escapes all values. */
export function renderTemplate(source: string, values: MergeValues) {
  const body = parseLibraryHtml(source);
  const variables = new Set<VariableKey>();
  const warnings = new Map<string, Warning>();
  function warn(key: string, reason: Warning["reason"]) {
    warnings.set(`${reason}:${key}`, { key, reason });
  }

  for (const key of splitTokenKeys(body)) warn(key, "split");

  for (const element of body.querySelectorAll("[href], [start]")) {
    for (const { name, value } of [...element.attributes]) {
      const matches = [...value.matchAll(tokens)];
      if (!matches.length) continue;
      element.removeAttribute(name);
      for (const [, key] of matches) warn(key?.trim() ?? "", "attribute");
    }
  }

  for (const node of textNodes(body)) {
    const matches = [...node.data.matchAll(tokens)];
    if (!matches.length) continue;
    const replacement = node.ownerDocument.createDocumentFragment();
    let offset = 0;

    for (const match of matches) {
      const [original, name = ""] = match;
      const key = name.trim();
      const index = match.index;
      appendLiteral(replacement, node.data.slice(offset, index));
      offset = index + original.length;
      const known = isVariableKey(key);
      if (known) variables.add(key);
      const value = known && Object.hasOwn(values, key) ? values[key] : null;
      if (value?.trim()) {
        if (/[{}]/.test(value)) {
          const literal = node.ownerDocument.createElement("span");
          appendLiteral(literal, value);
          replacement.append(literal);
        } else {
          replacement.append(value);
        }
      } else {
        warn(key, known ? "missing" : "unknown");
        const highlighted = node.ownerDocument.createElement("strong");
        appendLiteral(highlighted, original);
        replacement.append(highlighted);
      }
    }

    appendLiteral(replacement, node.data.slice(offset));
    node.replaceWith(replacement);
  }

  return {
    html: body.innerHTML,
    variables: [...variables],
    warnings: [...warnings.values()],
  };
}
